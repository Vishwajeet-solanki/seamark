import { inReadingOrder, notesAsMarkdown, type Highlight, type HighlightColor } from './annotations';
import { bookSequence, prettifyName } from './order';
import { basename, dirname, topFolder } from './paths';

/**
 * Every highlight and note in the library as one list: grouped by document in
 * book order, filtered by colour, folder and words, and written out as
 * Markdown. Pure.
 */

export interface NoteFilter {
  query?: string;
  /** Any of these colours; none means all. */
  colors?: readonly HighlightColor[];
  /** A folder, and everything inside it. */
  folder?: string;
  /** Only highlights with a note. */
  noted?: boolean;
  /** Whether words in the document's title count as a match for `query` (they do unless this is false). */
  titles?: boolean;
}

export interface NoteGroup {
  path: string;
  title: string;
  /** "Courses › Caching": the folders the document is in. */
  where: string;
  /** False when the document isn't in the library now (its notes are kept). */
  here: boolean;
  items: Highlight[];
}

/** Lower case, without accents: "Café" is found by "cafe". */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();

export function groupNotes(highlights: Highlight[], titles: ReadonlyMap<string, string>, filter: NoteFilter = {}): NoteGroup[] {
  const { colors = [], folder = '', noted = false, titles: inTitles = true } = filter;
  const words = fold(filter.query ?? '').split(/\s+/).filter(Boolean);
  const titleOf = (path: string) => titles.get(path) ?? prettifyName(basename(path), false);

  const byPath = new Map<string, Highlight[]>();
  for (const h of highlights) {
    if (colors.length && !colors.includes(h.color)) continue;
    if (folder && !h.path.startsWith(`${folder}/`)) continue;
    if (noted && !h.note.trim()) continue;
    if (words.length) {
      const text = fold(`${h.exact} ${h.note} ${inTitles ? titleOf(h.path) : ''}`);
      if (!words.every((w) => text.includes(w))) continue;
    }
    const list = byPath.get(h.path);
    if (list) list.push(h);
    else byPath.set(h.path, [h]);
  }
  return bookSequence([...byPath.keys()]).map((path) => ({
    path,
    title: titleOf(path),
    where: dirname(path)
      .split('/')
      .filter(Boolean)
      .map((part) => prettifyName(part, true))
      .join(' › '),
    here: titles.has(path),
    items: inReadingOrder(byPath.get(path)!),
  }));
}

/** The top-level folders with highlights in them, in book order, for filtering by. */
export function noteFolders(highlights: Highlight[]): string[] {
  const paths = [...new Set(highlights.map((h) => h.path))];
  return [...new Set(bookSequence(paths).map(topFolder))].filter(Boolean);
}

export const countNotes = (groups: NoteGroup[]) => groups.reduce((n, g) => n + g.items.length, 0);

/** The notes on the screen as one Markdown document, a section for each of theirs. */
export function groupsAsMarkdown(heading: string, groups: NoteGroup[]): string {
  const sections = groups.map((group) => {
    // One document's notes start with "# Notes: Title"; here that is a section of many.
    const [, ...body] = notesAsMarkdown(group.title, group.items).split('\n');
    return [`## ${group.title}`, ...(group.where ? ['', `*${group.where}*`] : []), ...body].join('\n').trimEnd();
  });
  return `# ${heading}\n\n${sections.join('\n\n')}\n`;
}
