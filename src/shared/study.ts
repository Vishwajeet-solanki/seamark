import { nextIntervals, nextMemory, retrievability, type Grade } from './fsrs';

/**
 * Studying: which cards a session shows and in what order, and what each
 * answer does. Pure; the database side is src/lib/study.ts and the memory
 * model shared/fsrs.ts.
 */

/** What is known about a card from studying it. Days are numbered (see shared/fsrs `dayNumber`). */
export interface Review {
  path: string;
  card: string;
  /** The day the card is next due. */
  due: number;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  /** The day it was last answered, and the day it was first seen. */
  last: number;
  introduced: number;
  /** Taken out of study by the reader. */
  suspended: boolean;
  updatedAt: number;
}

/** A card in a deck: where it is, and how well it is known. */
export interface DeckCard {
  path: string;
  id: string;
  /** Place in its document, for showing new cards in reading order. */
  position: number;
  review: Review | null;
}

/** One day's studying. */
export interface StudyDay {
  day: number;
  answered: number;
  /** Answers other than "again". */
  recalled: number;
  /** Cards seen for the first time. */
  introduced: number;
}

export interface DeckCounts {
  total: number;
  /** Seen before and due again. */
  due: number;
  /** Never studied. */
  fresh: number;
  /** Known well enough to wait three weeks or more. */
  known: number;
  suspended: number;
}

const KNOWN_DAYS = 21;

const isNew = (c: DeckCard) => !c.review || c.review.reps === 0;
const isDue = (c: DeckCard, today: number) => !isNew(c) && !c.review!.suspended && c.review!.due <= today;

export function countDeck(cards: DeckCard[], today: number): DeckCounts {
  const counts: DeckCounts = { total: 0, due: 0, fresh: 0, known: 0, suspended: 0 };
  for (const card of cards) {
    if (card.review?.suspended) {
      counts.suspended++;
      continue;
    }
    counts.total++;
    if (isNew(card)) counts.fresh++;
    else {
      if (isDue(card, today)) counts.due++;
      if (card.review!.stability >= KNOWN_DAYS) counts.known++;
    }
  }
  return counts;
}

/** Cards a sitting would show: everything due, and new ones up to what is left of the day's allowance. */
export function readyCount(counts: DeckCounts, newLeft: number): number {
  return counts.due + Math.min(counts.fresh, Math.max(0, newLeft));
}

/**
 * The cards for a session: those due, the likeliest forgotten first, with new
 * ones (in the order given: reading order) spread evenly among them.
 */
export function buildQueue(cards: DeckCard[], today: number, newLeft: number): DeckCard[] {
  const remembered = (c: DeckCard) => retrievability(today - c.review!.last, c.review!.stability);
  const due = cards.filter((c) => isDue(c, today)).sort((a, b) => remembered(a) - remembered(b));
  const fresh = cards.filter((c) => isNew(c) && !c.review?.suspended).slice(0, Math.max(0, newLeft));
  if (!due.length || !fresh.length) return [...due, ...fresh];
  const queue: DeckCard[] = [];
  const total = due.length + fresh.length;
  let d = 0;
  let f = 0;
  for (let i = 0; i < total; i++) {
    // The next new card goes in once its share of the way through is reached.
    if (f < fresh.length && (d >= due.length || (f + 0.5) / fresh.length <= (i + 0.5) / total)) queue.push(fresh[f++]!);
    else queue.push(due[d++]!);
  }
  return queue;
}

/** How long each answer would put the card off, in days. */
export function answerIntervals(review: Review | null, today: number): Record<Grade, number> {
  return nextIntervals(memoryOf(review), daysSince(review, today));
}

const memoryOf = (review: Review | null) =>
  review && review.reps > 0 ? { stability: review.stability, difficulty: review.difficulty } : null;
const daysSince = (review: Review | null, today: number) => (review && review.reps > 0 ? Math.max(0, today - review.last) : 0);

/** A card's review after an answer. */
export function answerCard(card: Pick<DeckCard, 'path' | 'id' | 'review'>, grade: Grade, today: number, now: number): Review {
  const before = card.review;
  const seen = !!before && before.reps > 0;
  const days = daysSince(before, today);
  const memory = nextMemory(memoryOf(before), days, grade);
  return {
    path: card.path,
    card: card.id,
    due: today + nextIntervals(memoryOf(before), days)[grade],
    stability: memory.stability,
    difficulty: memory.difficulty,
    reps: (seen ? before.reps : 0) + 1,
    // Forgetting something once known is a lapse; missing it again while relearning is not another.
    lapses: (seen ? before.lapses : 0) + (seen && grade === 'again' && days > 0 ? 1 : 0),
    last: today,
    introduced: seen ? before.introduced : today,
    suspended: false,
    updatedAt: now,
  };
}

// ── a session ───────────────────────────────────────────────────────────

/** A card missed is shown again after this many others. */
const COMES_BACK_AFTER = 4;

export interface Session {
  /** The card showing is first. */
  queue: DeckCard[];
  /** Cards finished with today. */
  done: number;
  answered: number;
  recalled: number;
  /** Everything needed to take the last answers back, latest last. */
  history: SessionStep[];
}

export interface SessionStep {
  before: Pick<Session, 'queue' | 'done' | 'answered' | 'recalled'>;
  card: DeckCard;
  /** Null when the card was taken out of study rather than answered. */
  grade: Grade | null;
  first: boolean;
}

export function startSession(queue: DeckCard[]): Session {
  return { queue, done: 0, answered: 0, recalled: 0, history: [] };
}

export function answerInSession(session: Session, grade: Grade, review: Review): Session {
  const [card, ...rest] = session.queue;
  if (!card) return session;
  const again = grade === 'again';
  const queue = [...rest];
  if (again) queue.splice(Math.min(COMES_BACK_AFTER, queue.length), 0, { ...card, review });
  return {
    queue,
    done: session.done + (again ? 0 : 1),
    answered: session.answered + 1,
    recalled: session.recalled + (again ? 0 : 1),
    history: [...session.history, step(session, card, grade)],
  };
}

/** Takes the card showing out of the session. */
export function dropFromSession(session: Session): Session {
  const [card, ...rest] = session.queue;
  if (!card) return session;
  return { ...session, queue: rest, history: [...session.history, step(session, card, null)] };
}

function step(session: Session, card: DeckCard, grade: Grade | null): SessionStep {
  const { queue, done, answered, recalled } = session;
  return { before: { queue, done, answered, recalled }, card, grade, first: isNew(card) };
}

/** The session as it was before the last answer, and that answer. */
export function undoInSession(session: Session): { session: Session; undone: SessionStep } | null {
  const undone = session.history.at(-1);
  return undone ? { session: { ...undone.before, history: session.history.slice(0, -1) }, undone } : null;
}

// ── how it is going ─────────────────────────────────────────────────────

/** Days studied in a row, up to today (a day not yet studied doesn't break it). */
export function streak(days: StudyDay[], today: number): number {
  const studied = new Set(days.filter((d) => d.answered > 0).map((d) => d.day));
  let day = studied.has(today) ? today : today - 1;
  let n = 0;
  while (studied.has(day)) {
    n++;
    day--;
  }
  return n;
}

/** Cards due on each of the next `count` days; the first includes everything overdue. */
export function forecast(cards: DeckCard[], today: number, count = 7): number[] {
  const out = new Array<number>(count).fill(0);
  for (const card of cards) {
    if (isNew(card) || card.review!.suspended) continue;
    const at = Math.max(0, card.review!.due - today);
    if (at < count) out[at]!++;
  }
  return out;
}
