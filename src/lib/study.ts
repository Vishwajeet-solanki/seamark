import { highlightCard, isHighlightCard, passages, PROMPTS } from '@/shared/cards';
import { dayNumber, type Grade } from '@/shared/fsrs';
import { bookSequence } from '@/shared/order';
import { topFolder } from '@/shared/paths';
import {
  answerCard,
  buildQueue,
  countDeck,
  forecast,
  readyCount,
  streak,
  type DeckCard,
  type DeckCounts,
  type Review,
  type SessionStep,
} from '@/shared/study';
import { useSettings } from '@/stores/settings';

import { loadImageAssets } from './assets';
import {
  countStudied,
  deleteReview,
  docTitles,
  getHighlight,
  getQuestionCard,
  highlightCards,
  putReview,
  questionCards,
  reviewsUnder,
  studyDays,
} from './db';
import { folderTitle } from './library';
import { fileAt } from './storage';

/**
 * Studying, on the library's side: which cards there are (questions answered
 * in documents, and highlights), what is due, and writing answers down. The
 * rules themselves are pure and live in shared/study.ts and shared/fsrs.ts.
 *
 * A `scope` is a folder, one document, or "" for the whole library.
 */

export const studyDay = () => dayNumber(Date.now());

/** Every card in a scope, documents in book order and each one's cards in reading order. */
export function deckCards(scope: string, withHighlights: boolean): DeckCard[] {
  const rows = withHighlights ? [...questionCards(scope), ...highlightCards(scope)] : questionCards(scope);
  if (!rows.length) return [];
  const titles = docTitles();
  const reviews = new Map(reviewsUnder(scope).map((r) => [`${r.path}\n${r.card}`, r]));
  const byDocument = new Map<string, DeckCard[]>();
  for (const row of rows) {
    // Highlights outlive a document that is gone for the moment (a folder being synced): not to study.
    if (!titles.has(row.path)) continue;
    const card = { ...row, review: reviews.get(`${row.path}\n${row.id}`) ?? null };
    const list = byDocument.get(row.path);
    if (list) list.push(card);
    else byDocument.set(row.path, [card]);
  }
  return bookSequence([...byDocument.keys()]).flatMap((path) => byDocument.get(path)!);
}

/** How many cards there are to study in a scope. */
export function countCards(scope: string, withHighlights: boolean): number {
  return deckCards(scope, withHighlights).reduce((n, c) => (c.review?.suspended ? n : n + 1), 0);
}

export interface Deck {
  /** A top-level folder, or a document at the top of the library. */
  scope: string;
  title: string;
  counts: DeckCounts;
  /** Cards a sitting would show today. */
  ready: number;
}

export interface StudyOverview {
  counts: DeckCounts;
  ready: number;
  decks: Deck[];
  /** Days in a row, up to today. */
  streak: number;
  /** Cards answered today. */
  answered: number;
  /** Share of the last 30 days' answers that were remembered, 0–1. Null before there are enough to say. */
  recall: number | null;
  /** Cards due today and on the six days after. */
  week: number[];
}

/** New cards still allowed today. */
function newLeft(today: number, perDay: number): number {
  return Math.max(0, perDay - (studyDays().find((d) => d.day === today)?.introduced ?? 0));
}

/** Everything the Study tab shows. */
export function studyOverview(today: number, withHighlights: boolean, newPerDay: number): StudyOverview {
  const cards = deckCards('', withHighlights);
  const days = studyDays();
  const left = newLeft(today, newPerDay);
  const groups = new Map<string, DeckCard[]>();
  for (const card of cards) {
    const scope = topFolder(card.path) || card.path;
    const list = groups.get(scope);
    if (list) list.push(card);
    else groups.set(scope, [card]);
  }
  const titles = docTitles();
  const decks = [...groups].map(([scope, list]): Deck => {
    const counts = countDeck(list, today);
    return { scope, title: titles.get(scope) ?? folderTitle(scope), counts, ready: readyCount(counts, left) };
  });
  const recent = days.filter((d) => d.day > today - 30);
  const answered = recent.reduce((n, d) => n + d.answered, 0);
  const counts = countDeck(cards, today);
  return {
    counts,
    ready: readyCount(counts, left),
    decks: decks.sort((a, b) => Number(b.ready > 0) - Number(a.ready > 0)),
    streak: streak(days, today),
    answered: days.find((d) => d.day === today)?.answered ?? 0,
    recall: answered >= 20 ? recent.reduce((n, d) => n + d.recalled, 0) / answered : null,
    week: forecast(cards, today),
  };
}

/**
 * The cards for a sitting: what is due with the day's new ones among them.
 * `extra` new cards instead, once those are done and the reader wants more.
 */
export function sittingCards(scope: string, today: number, extra = 0): DeckCard[] {
  const { studyHighlights, newPerDay } = useSettings.getState();
  return buildQueue(deckCards(scope, studyHighlights), today, extra || newLeft(today, newPerDay));
}

/** How many new cards "Learn more" brings in at a time. */
export const MORE_CARDS = 10;

/** Cards in a scope that have never been studied. */
export function newCardsLeft(scope: string): number {
  return countDeck(deckCards(scope, useSettings.getState().studyHighlights), 0).fresh;
}

// ── one card ────────────────────────────────────────────────────────────

export interface CardText {
  prompt: string;
  /** Markdown. */
  front: string;
  back: string;
  assets: Record<string, string>;
  title: string;
  section: string | null;
  /** The highlight it was made from, to open the document at. */
  highlight: string | null;
}

/** A card's text, or null when what it was made from is gone (edited or deleted since). */
export async function loadCard(card: Pick<DeckCard, 'path' | 'id'>): Promise<CardText | null> {
  const title = docTitles().get(card.path) ?? '';
  if (!isHighlightCard(card.id)) {
    const question = getQuestionCard(card.path, card.id);
    if (!question) return null;
    const { front, back, section } = question;
    const assets = await loadImageAssets(`${front}\n\n${back}`, card.path);
    return { prompt: PROMPTS.question, front, back, assets, title, section, highlight: null };
  }
  const id = card.id.slice(card.id.indexOf(':') + 1);
  const highlight = getHighlight(id);
  if (!highlight) return null;
  const file = fileAt(card.path);
  const text = file.exists ? await file.text().catch(() => null) : null;
  const { prompt, front, back } = highlightCard(highlight, text === null ? null : passages(text));
  return { prompt: PROMPTS[prompt], front, back, assets: {}, title, section: null, highlight: id };
}

// ── answers ─────────────────────────────────────────────────────────────

const isFirst = (card: DeckCard) => !card.review || card.review.reps === 0;

/** Writes an answer down and returns the card's new review. */
export function recordAnswer(card: DeckCard, grade: Grade, today: number): Review {
  const review = answerCard(card, grade, today, Date.now());
  putReview(review);
  countStudied(today, { answered: 1, recalled: grade === 'again' ? 0 : 1, introduced: isFirst(card) ? 1 : 0 });
  return review;
}

/** Takes a card out of studying until it is put back. */
export function takeOut(card: DeckCard) {
  const never = { due: 0, stability: 0, difficulty: 0, reps: 0, lapses: 0, last: 0, introduced: 0 };
  putReview({ ...(card.review ?? never), path: card.path, card: card.id, suspended: true, updatedAt: Date.now() });
}

/** Undoes the last answer (or taking a card out). */
export function takeBack({ card, grade, first }: SessionStep, today: number) {
  if (card.review) putReview(card.review);
  else deleteReview(card.path, card.id);
  if (grade) countStudied(today, { answered: -1, recalled: grade === 'again' ? 0 : -1, introduced: first ? -1 : 0 });
}

/** Puts back every card taken out in a scope, and says how many there were. */
export function putBackAll(scope: string): number {
  const out = reviewsUnder(scope).filter((r) => r.suspended);
  for (const review of out) {
    if (review.reps > 0) putReview({ ...review, suspended: false, updatedAt: Date.now() });
    else deleteReview(review.path, review.card);
  }
  return out.length;
}
