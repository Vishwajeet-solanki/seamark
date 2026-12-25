import { locateQuote, type Highlight } from './annotations';
import { hasCjk } from './cjk';
import { splitFrontmatter } from './frontmatter';
import { hashText } from './hash';
import { stripInline } from './md-meta';

/**
 * Flashcards from what is already in the library. Pure.
 *
 * Documents give a card for every question they answer:
 *
 *   > **Question:** What is a cache stampede?      in a quote or in plain text,
 *   >                                              also Q: / A:, numbered or not
 *   > **Answer:** Many requests rebuilding …
 *
 *   ### Q3: When does LRU do badly?                a heading asking a question
 *
 *   > [!question]- What does TTL stand for?        an Obsidian callout
 *   > Time to live.
 *
 *   <details><summary>Why 90%?</summary> … </details>
 *
 * Highlights give one each: a note becomes the prompt for the words it is
 * about; a short highlight becomes a gap to fill in its sentence; a long one
 * is recalled from its opening words.
 */

export interface StudyCard {
  /** The same for as long as the question's words are. */
  id: string;
  /** Markdown. */
  front: string;
  back: string;
  /** The heading the question sits under. */
  section: string | null;
}

const MAX_FRONT = 2000;
const MAX_BACK = 8000;
/** An answer in running text (no quote around it) stops at the paragraph that passes this. */
const LOOSE_BACK = 1500;
const MAX_CARDS = 1000;

const QUESTION = /^(?:q|question|pause and think|think|quiz|check yourself|exercise|try it|your turn|challenge)(?:\s*#?\d+)?$/i;
const ANSWER = /^(?:a|ans|answers?|solution)(?:\s*#?\d+)?$/i;

type Role = 'q' | 'a';

const roleOf = (label: string): Role | null => (QUESTION.test(label.trim()) ? 'q' : ANSWER.test(label.trim()) ? 'a' : null);

const BULLET = /^\s{0,3}(?:[-*+]\s+|\d{1,3}[.)]\s+)?/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const ALERT = /^\s*\[!([\w-]+)[^\]]*\]([+-]?)\s*(.*)$/;
const QUESTION_ALERT = /^(question|help|faq|quiz|flashcard|card|exercise)$/i;
const ANSWER_ALERT = /^(answer|solution)$/i;

interface Labelled {
  role: Role;
  /** What follows the label on its line. */
  rest: string;
}

/** Whether a line opens a question or an answer: `**Question:** …`, `**Q2: …**`, `A: …`. */
function labelOf(line: string): Labelled | null {
  const text = line.replace(BULLET, '');
  const bold = /^(\*\*|__)(.+?)\1\s*(.*)$/.exec(text);
  if (bold) {
    const inner = bold[2]!.trim();
    const after = bold[3]!;
    const role = roleOf(inner.replace(/[:：]$/, ''));
    if (role && (/[:：]$/.test(inner) || /^[:：]/.test(after) || !after)) return { role, rest: after.replace(/^[:：]\s*/, '') };
    // The whole question in bold: **Q: What is …?**, **Q1. What is …?**
    const whole = /^([a-z]+\s*#?\d*)\s*[:：]\s*(.+)$/i.exec(inner) ?? /^([a-z]+\s*#?\d+)[.)]\s+(.+)$/i.exec(inner);
    const wholeRole = whole ? roleOf(whole[1]!) : null;
    return whole && wholeRole ? { role: wholeRole, rest: `${whole[2]} ${after}`.trim() } : null;
  }
  // Without bold only at the start of a line: "- A: 42" is an option in a list, not an answer.
  const plain = /^\s{0,3}(q|question|a|ans|answer|solution)(\s*#?\d+)?\s*[:：]\s+(.*)$/i.exec(line);
  return plain ? { role: roleOf(plain[1]!)!, rest: plain[3]! } : null;
}

/** Headings carry labels without a colon too: `### Answer`, `### Q3. Why …?`. */
function headingLabel(text: string): Labelled | null {
  const label = labelOf(text);
  if (label) return label;
  const role = roleOf(text);
  if (role) return { role, rest: '' };
  const numbered = /^q(?:uestion)?\s*#?\d+\s*[.)–-]\s+(.+)$/i.exec(text);
  return numbered ? { role: 'q', rest: numbered[1]! } : null;
}

/** Drops blank lines around the text and the indent every line shares. */
function tidy(lines: string[]): string {
  let start = 0;
  let end = lines.length;
  while (start < end && !lines[start]!.trim()) start++;
  while (end > start && !lines[end - 1]!.trim()) end--;
  const kept = lines.slice(start, end);
  // The first line often follows a label, so the indent is measured on the rest.
  const indents = kept.slice(1).filter((l) => l.trim()).map((l) => /^ */.exec(l)![0].length);
  const indent = indents.length ? Math.min(...indents) : 0;
  return kept.map((l, i) => (i ? l.slice(indent) : l.trimStart())).join('\n').trimEnd();
}

/** The first paragraphs of an answer that has no clear end. */
function openingBlocks(lines: string[]): string[] {
  let size = 0;
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (FENCE.test(lines[i]!)) fence = !fence;
    size += lines[i]!.length + 1;
    if (!fence && !lines[i]!.trim() && size > LOOSE_BACK) return lines.slice(0, i);
  }
  return lines;
}

const plainText = (html: string) => stripInline(html.replace(/<[^>]+>/g, ' '));

class Collector {
  readonly cards: StudyCard[] = [];
  private seen = new Map<string, number>();

  add(front: string[], back: string[], section: string | null) {
    const f = tidy(front);
    const b = tidy(back);
    if (!f || !b || f.length > MAX_FRONT || b.length > MAX_BACK || this.cards.length >= MAX_CARDS) return;
    const words = stripInline(f).toLowerCase();
    if (!words) return;
    const key = hashText(words);
    // The same question twice in a document: told apart by their order.
    const n = this.seen.get(key) ?? 0;
    this.seen.set(key, n + 1);
    this.cards.push({ id: n ? `${key}~${n}` : key, front: f, back: b, section });
  }
}

/** Every question in the document that has its answer with it. */
export function extractCards(markdown: string): StudyCard[] {
  // Most documents have none; this is much cheaper than looking.
  if (!/[?？]|question|answer|\bQ\s*\d*\s*[:：.]/i.test(markdown)) return [];
  const { body } = splitFrontmatter(markdown);
  const out = new Collector();
  scan(body.split(/\r?\n/), null, false, out);
  return out.cards;
}

/** Reads one level of a document: its text, or the inside of a quote or <details> (`contained`). */
function scan(lines: string[], outerSection: string | null, contained: boolean, out: Collector) {
  let section = outerSection;
  let front: string[] | null = null;
  let back: string[] | null = null;
  /** The question is a heading, so what follows is its answer even without a label. */
  let asked = false;
  /** Everything since the last heading or rule: the question a bare "Show answer" belongs to. */
  let since: string[] = [];

  const finish = () => {
    if (front && !back && asked && front.length > 1) {
      back = front.slice(1);
      front = front.slice(0, 1);
    }
    if (front && back) out.add(front, contained ? back : openingBlocks(back), section);
    front = back = null;
    asked = false;
  };
  const append = (line: string) => {
    (back ?? front)?.push(line);
    since.push(line);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;

    const fence = FENCE.exec(line)?.[1];
    if (fence) {
      append(line);
      for (i++; i < lines.length; i++) {
        append(lines[i]!);
        const close = FENCE.exec(lines[i]!)?.[1];
        if (close && close[0] === fence[0] && close.length >= fence.length) break;
      }
      continue;
    }

    if (/^\s{0,3}>/.test(line)) {
      const start = i;
      while (i + 1 < lines.length && /^\s{0,3}>/.test(lines[i + 1]!)) i++;
      const raw = lines.slice(start, i + 1);
      const inner = raw.map((l) => l.replace(/^\s{0,3}> ?/, ''));
      const first = inner.findIndex((l) => l.trim());
      const alert = first < 0 ? null : ALERT.exec(inner[first]!);
      const label = first < 0 ? null : labelOf(inner[first]!);
      if (front && !back && ((alert && ANSWER_ALERT.test(alert[1]!)) || label?.role === 'a')) {
        // **Question:** … with its answer in a quote below.
        back = alert ? inner.slice(first + 1) : [label!.rest, ...inner.slice(first + 1)];
        finish();
      } else if ((alert && QUESTION_ALERT.test(alert[1]!)) || label?.role === 'q' || !back) {
        const before = out.cards.length;
        if (alert && QUESTION_ALERT.test(alert[1]!)) askedInCallout(alert, inner.slice(first + 1), section, out);
        else scan(inner, section, true, out);
        if (out.cards.length > before) finish();
        else for (const l of raw) append(l);
      } else for (const l of raw) append(l);
      continue;
    }

    if (/^\s{0,3}<details\b/i.test(line)) {
      const start = i;
      let depth = 0;
      for (; i < lines.length; i++) {
        depth += (lines[i]!.match(/<details\b/gi)?.length ?? 0) - (lines[i]!.match(/<\/details>/gi)?.length ?? 0);
        if (depth <= 0) break;
      }
      const raw = lines.slice(start, i + 1);
      const parts = /<summary[^>]*>([\s\S]*?)<\/summary>([\s\S]*)<\/details>/i.exec(raw.join('\n'));
      const summary = parts ? plainText(parts[1]!) : '';
      const hidden = parts ? parts[2]!.split('\n') : [];
      if (/[?？]$/.test(summary)) {
        finish();
        out.add([summary], hidden, section);
      } else if (/\b(answers?|solution)\b/i.test(summary) && summary.length < 60) {
        if (!front && since.some((l) => /[?？]/.test(l))) front = since;
        if (front && !back) back = hidden;
        finish();
        since = [];
      } else if (back) for (const l of raw) append(l);
      else scan(hidden, section, true, out);
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      const text = heading[2]!;
      const label = headingLabel(text);
      if (label?.role === 'a' && front && !back) {
        back = [label.rest];
        continue;
      }
      finish();
      // A heading that is itself the question doesn't say where the question is.
      if (!label) section = stripInline(text) || section;
      since = [text];
      if (label?.role === 'q') {
        front = [label.rest];
        asked = !!label.rest;
      }
      continue;
    }

    if (!contained && RULE.test(line)) {
      finish();
      since = [];
      continue;
    }

    const label = labelOf(line);
    if (label?.role === 'q') {
      finish();
      front = [label.rest];
      since.push(line);
    } else if (label?.role === 'a' && front && !back) {
      back = [label.rest];
      since.push(line);
    } else append(line);
  }
  finish();
}

/** `> [!question]- Title` and what is under it. */
function askedInCallout(alert: RegExpExecArray, inner: string[], section: string | null, out: Collector) {
  const title = alert[3]!.trim();
  // An answer marked inside the callout: everything above it is the question.
  for (let i = 0; i < inner.length; i++) {
    const label = labelOf(inner[i]!);
    if (label?.role === 'a') {
      out.add([title, '', ...inner.slice(0, i)], [label.rest, ...inner.slice(i + 1)], section);
      return;
    }
    const nested = ALERT.exec(inner[i]!.replace(/^\s{0,3}> ?/, ''));
    if (nested && /^\s{0,3}>/.test(inner[i]!) && (ANSWER_ALERT.test(nested[1]!) || /\b(answer|solution)\b/i.test(nested[3]!))) {
      out.add([title, '', ...inner.slice(0, i)], inner.slice(i + 1).map((l) => l.replace(/^\s{0,3}> ?/, '')), section);
      return;
    }
  }
  // Folded, or phrased as a question: the title asks and the body answers.
  if (title && (alert[2] === '-' || /[?？]$/.test(title))) out.add([title], inner, section);
  else scan(inner, section, true, out);
}

// ── highlights ──────────────────────────────────────────────────────────

/** The id a highlight's card is studied under. */
export const highlightCardId = (id: string) => `h:${id}`;
export const isHighlightCard = (id: string) => id.startsWith('h:');

export type CardPrompt = 'question' | 'note' | 'gap' | 'recall';

/** What the study screen asks above each kind of card. */
export const PROMPTS: Record<CardPrompt, string> = {
  question: 'Question',
  note: 'Your note',
  gap: 'Fill the gap',
  recall: 'How does it go on?',
};

const GAP = '\\_\\_\\_\\_\\_\\_';
/** Highlights up to this long become a gap in their sentence. */
const MAX_GAP = 80;

/** Plain text → Markdown that shows exactly that text. */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-!|<>~$&=]/g, '\\$&').replace(/^(\s*\d+)([.)])/gm, '$1\\$2');
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

const MAX_CONTEXT = 240;
// A full stop inside "3.5" or "e.g.," ends nothing: only one with a space after it does.
const SENTENCE_BREAK = /[.!?]["”’')\]]*\s+|[。！？]|\n/g;

function sentenceStart(text: string, cut: boolean): string {
  let from = -1;
  for (const match of text.matchAll(SENTENCE_BREAK)) from = match.index + match[0].length;
  if (from >= 0) return text.slice(from);
  return cut ? `… ${text.replace(/^\S*\s/, '')}` : text;
}

function sentenceEnd(text: string, cut: boolean): string {
  const end = /[.!?]["”’')\]]*(?=\s|$)|[。！？]|\n/.exec(text);
  if (end) return text.slice(0, end.index + end[0].trimEnd().length);
  return cut ? `${text.replace(/\s\S*$/, '')} …` : text;
}

/** The sentence around a highlight: from the document's text when it is found there, else from what was kept with it. */
function surroundings(h: Highlight, documentText: string | null): { before: string; after: string } {
  const at =
    documentText === null
      ? null
      : locateQuote(documentText, {
          exact: oneLine(h.exact),
          prefix: h.prefix.replace(/\s+/g, ' '),
          suffix: h.suffix.replace(/\s+/g, ' '),
          start: h.start,
        });
  if (at) {
    const text = documentText!;
    const before = sentenceStart(text.slice(Math.max(0, at.start - MAX_CONTEXT), at.start), at.start > MAX_CONTEXT);
    const after = sentenceEnd(text.slice(at.end, at.end + MAX_CONTEXT), at.end + MAX_CONTEXT < text.length);
    if (before.trim() || after.trim()) return { before, after };
  }
  // The kept context is cut mid-word at its outer ends.
  const spaced = !hasCjk(h.prefix + h.suffix);
  const before = h.prefix.replace(/\s+/g, ' ').replace(spaced && h.prefix.length >= 32 ? /^\S*\s/ : /^$/, '');
  const after = h.suffix.replace(/\s+/g, ' ').replace(spaced && h.suffix.length >= 32 ? /\s\S*$/ : /$^/, '');
  return { before: before ? `… ${before}` : '', after: after ? `${after} …` : '' };
}

/**
 * A document's prose with each paragraph, heading, list item and table row on
 * a line of its own, so a gap card's sentence never runs into the next block.
 */
export function passages(markdown: string): string {
  const out: string[] = [];
  let paragraph: string[] = [];
  const end = () => {
    const text = stripInline(paragraph.join(' '));
    if (text) out.push(text);
    paragraph = [];
  };
  for (const raw of splitFrontmatter(markdown).body.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:>\s?)+/, '');
    const heading = HEADING.exec(line);
    const starts = /^\s*(?:[-*+]|\d{1,9}[.)])\s+/.exec(line)?.[0];
    if (!line.trim() || FENCE.test(line) || RULE.test(line) || heading) end();
    if (heading) out.push(stripInline(heading[2]!));
    else if (line.trim().startsWith('|')) {
      end();
      paragraph.push(line.replace(/\|/g, ' '));
      end();
    } else if (starts) {
      end();
      paragraph.push(line.slice(starts.length).replace(/^\[[ xX]\]\s+/, ''));
    } else if (!FENCE.test(line) && !RULE.test(line)) paragraph.push(line);
  }
  end();
  return out.join('\n');
}

/** A highlight as a flashcard. `documentText` (its `passages`) gives a gap its whole sentence. */
export function highlightCard(h: Highlight, documentText: string | null = null): { prompt: CardPrompt; front: string; back: string } {
  const exact = oneLine(h.exact);
  const quote = `> ${escapeMarkdown(exact)}`;
  const note = h.note.trim();
  if (note) return { prompt: 'note', front: note, back: quote };

  if (exact.length <= MAX_GAP) {
    const { before, after } = surroundings(h, documentText);
    if ((before + after).replace(/[^\p{L}\p{N}]/gu, '').length >= 8) {
      const front = `${escapeMarkdown(before.trimStart())}${GAP}${escapeMarkdown(after.trimEnd())}`;
      const back = `${escapeMarkdown(before.trimStart())}**${escapeMarkdown(exact)}**${escapeMarkdown(after.trimEnd())}`;
      return { prompt: 'gap', front, back };
    }
  }
  const words = hasCjk(exact) ? [...exact].slice(0, 14).join('') : exact.split(' ').slice(0, 7).join(' ');
  const opening = words.length < exact.length ? words : exact.slice(0, Math.ceil(exact.length / 2));
  return { prompt: 'recall', front: `${escapeMarkdown(opening)} …`, back: quote };
}
