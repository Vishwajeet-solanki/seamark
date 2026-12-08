/**
 * Highlights and notes, and how they stay attached to a document whose text
 * changes. Pure: shared by the database, the renderer and the tests.
 *
 * A highlight remembers the words it covers (`exact`), a little text either
 * side (`prefix`, `suffix`) and roughly where it was (`start`, an offset in
 * the document's reading text). To put it back, the renderer finds every
 * place those words occur and keeps the one whose surroundings agree best,
 * nearest the old offset on a tie. Edits elsewhere in the document — or a
 * re-download from GitHub — therefore leave highlights where they belong; a
 * highlight whose words were deleted is kept, and listed as not found.
 */

export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink'] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

/** How each colour looks in lists and pickers (the page paints them translucent). */
export const HIGHLIGHT_SWATCHES: Record<HighlightColor, string> = {
  yellow: '#FACC15',
  green: '#4ADE80',
  blue: '#60A5FA',
  pink: '#F472B6',
};

export function isHighlightColor(value: unknown): value is HighlightColor {
  return typeof value === 'string' && (HIGHLIGHT_COLORS as readonly string[]).includes(value);
}

/** Where a highlight sits: its words, some context, and an approximate offset. */
export interface TextQuote {
  exact: string;
  prefix: string;
  suffix: string;
  start: number;
}

export interface Highlight extends TextQuote {
  id: string;
  path: string;
  color: HighlightColor;
  note: string;
  createdAt: number;
  updatedAt: number;
}

/** What the renderer paints: no paths or dates, just enough to anchor and colour. */
export interface HighlightMark extends TextQuote {
  id: string;
  color: HighlightColor;
  hasNote: boolean;
}

/** Characters of context kept either side of a highlight. */
export const QUOTE_CONTEXT = 32;
/** Longest highlight kept (a whole chapter selected by accident is trimmed to this). */
export const MAX_QUOTE = 4000;

export function toMark(h: Highlight): HighlightMark {
  return { id: h.id, exact: h.exact, prefix: h.prefix, suffix: h.suffix, start: h.start, color: h.color, hasNote: !!h.note.trim() };
}

/** The quote for `text[start, end)`, or null when there is nothing but space to keep. */
export function quoteAt(text: string, start: number, end: number): TextQuote | null {
  let s = Math.max(0, Math.min(start, end));
  let e = Math.min(text.length, Math.max(start, end));
  // Selections often start or end on the space next to a word.
  while (s < e && /\s/.test(text[s]!)) s++;
  while (e > s && /\s/.test(text[e - 1]!)) e--;
  if (e <= s) return null;
  e = Math.min(e, s + MAX_QUOTE);
  return {
    exact: text.slice(s, e),
    prefix: text.slice(Math.max(0, s - QUOTE_CONTEXT), s),
    suffix: text.slice(e, e + QUOTE_CONTEXT),
    start: s,
  };
}

/** How many characters `a` and `b` share at their ends (`a`'s end, `b`'s end). */
function sharedTail(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}

/** How many characters `a` and `b` share at their starts. */
function sharedHead(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

const MAX_CANDIDATES = 2000;

/** Where `quote` is in `text` now, or null when its words are gone. */
export function locateQuote(text: string, quote: TextQuote): { start: number; end: number } | null {
  const { exact, prefix, suffix, start } = quote;
  if (!exact) return null;
  const len = exact.length;

  let best: { at: number; score: number; distance: number } | null = null;
  let seen = 0;
  for (let at = text.indexOf(exact); at >= 0 && seen < MAX_CANDIDATES; at = text.indexOf(exact, at + 1)) {
    seen++;
    const before = text.slice(Math.max(0, at - prefix.length), at);
    const after = text.slice(at + len, at + len + suffix.length);
    const score = sharedTail(before, prefix) + sharedHead(after, suffix);
    const distance = Math.abs(at - start);
    if (!best || score > best.score || (score === best.score && distance < best.distance)) {
      best = { at, score, distance };
      // Unchanged surroundings where it used to be: no need to look further.
      if (score === prefix.length + suffix.length && distance === 0) break;
    }
  }
  return best ? { start: best.at, end: best.at + len } : null;
}

/** Highlights in reading order (by their position in the document). */
export function inReadingOrder<T extends TextQuote>(list: T[]): T[] {
  return [...list].sort((a, b) => a.start - b.start);
}

/** The highlights and notes of a document as Markdown, to share or keep elsewhere. */
export function notesAsMarkdown(title: string, highlights: Highlight[]): string {
  const lines = [`# Notes: ${title}`, ''];
  for (const h of inReadingOrder(highlights)) {
    const quote = h.exact.replace(/\s+/g, ' ').trim();
    lines.push(`> ${quote}`);
    if (h.note.trim()) {
      lines.push('');
      lines.push(...h.note.trim().split('\n'));
    }
    lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
