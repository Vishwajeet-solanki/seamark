import { basename, dirname, extensionOf, isDocName, isImageName, normalizePath, stripExtension, topFolder } from './paths';

/**
 * Links between documents: Obsidian-style `[[wiki links]]`, and the index of
 * who links to whom that "Linked from" lists are built on. Pure.
 *
 *   [[Note]]                 the document whose file name (or title) is "Note"
 *   [[folder/Note]]          …the one in a folder called "folder"
 *   [[Note#Heading]]         …at that heading
 *   [[Note|shown text]]      …shown as "shown text"
 *   ![[diagram.png]]         an image, found beside the document or in its book
 *   ![[Note]]                that note's content, shown in place (see shared/embeds)
 *
 * In the page a wiki link becomes `wiki:<target>#<heading-id>`; the app
 * resolves it against the library when it is tapped.
 */

export interface WikiLink {
  target: string;
  heading: string | null;
  /** `[[Note#^block-id]]`: one paragraph of the document. */
  block: string | null;
  alias: string | null;
}

/** `[[…]]` and `![[…]]`. The inner text has no brackets or line breaks. */
export const WIKI_LINK_PATTERN = /(!?)\[\[([^[\]\n]+?)\]\]/g;

export function parseWikiInner(inner: string): WikiLink {
  const pipe = inner.indexOf('|');
  const alias = pipe >= 0 ? inner.slice(pipe + 1).trim() || null : null;
  const rest = pipe >= 0 ? inner.slice(0, pipe) : inner;
  const hash = rest.indexOf('#');
  const target = (hash >= 0 ? rest.slice(0, hash) : rest).trim();
  const part = hash >= 0 ? rest.slice(hash + 1).trim() : '';
  // A link to a block opens the document; only an embed shows just that block.
  if (part.startsWith('^')) return { target, heading: null, block: part.slice(1).trim() || null, alias };
  // [[Note#Chapter#Section]] names the way down to a heading; the last one is where it goes.
  return { target, heading: part.split('#').pop()!.trim() || null, block: null, alias };
}

export function wikiHref(target: string, anchor: string | null): string {
  return `wiki:${encodeURIComponent(target)}${anchor ? `#${encodeURIComponent(anchor)}` : ''}`;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseWikiHref(href: string): { target: string; anchor: string | null } | null {
  if (!href.startsWith('wiki:')) return null;
  const rest = href.slice('wiki:'.length);
  const hash = rest.indexOf('#');
  const target = decode(hash >= 0 ? rest.slice(0, hash) : rest);
  const anchor = hash >= 0 ? decode(rest.slice(hash + 1)) || null : null;
  return { target, anchor };
}

/** A wiki target reduced to how it is compared: case, extension, slashes and spacing don't matter. */
export function wikiKey(target: string): string {
  const unixy = target.replace(/\\/g, '/').trim().replace(/^(\.\/)+/, '').replace(/^\/+/, '');
  const noExt = isDocName(unixy) ? stripExtension(unixy) : unixy;
  return noExt.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Whether a wiki target names an image (or other attachment) rather than a document. */
export function isAttachmentTarget(target: string): boolean {
  const name = basename(target);
  if (isImageName(name)) return true;
  const ext = extensionOf(name);
  return !isDocName(name) && /^[a-z][a-z0-9]{1,4}$/.test(ext);
}

export interface WikiDoc {
  path: string;
  title: string;
}

/**
 * The document a `[[target]]` means, read from `fromPath`: by file name
 * (with or without the folders above it), then by title. Ties go to the
 * document nearest the one linking: same folder, then same book, then the
 * shortest path.
 */
export function resolveWikiTarget(target: string, fromPath: string, docs: Iterable<WikiDoc>): string | null {
  const key = wikiKey(target);
  if (!key) return null;
  const here = dirname(fromPath);
  const book = topFolder(fromPath);

  const byName: string[] = [];
  const byTitle: string[] = [];
  for (const doc of docs) {
    const stem = stripExtension(doc.path).normalize('NFC').toLowerCase();
    if (stem === key || stem.endsWith(`/${key}`)) byName.push(doc.path);
    else if (doc.title && doc.title.toLowerCase().replace(/\s+/g, ' ').trim() === key) byTitle.push(doc.path);
  }
  const pool = byName.length ? byName : byTitle;
  if (!pool.length) return null;
  const rank = (path: string) => (dirname(path) === here ? 0 : book && topFolder(path) === book ? 1 : 2);
  return [...pool].sort((a, b) => rank(a) - rank(b) || a.length - b.length || a.localeCompare(b))[0]!;
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const MD_LINK = /\[[^\]\n]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g;

/**
 * Who this document links to, as index keys: `wiki:<key>` for wiki links and
 * `path:<library path>` for relative Markdown links to other documents.
 * Code (fenced and inline) is skipped.
 */
export function extractLinkTargets(markdown: string, fromPath: string): string[] {
  const keys = new Set<string>();
  let fence: string | null = null;
  const folder = dirname(fromPath);
  for (const rawLine of markdown.split(/\r?\n/)) {
    const open = FENCE.exec(rawLine);
    if (fence) {
      if (open && open[1]![0] === fence[0] && open[1]!.length >= fence.length) fence = null;
      continue;
    }
    if (open) {
      fence = open[1]!;
      continue;
    }
    const line = rawLine.replace(/`+[^`]*`+/g, '');

    for (const match of line.matchAll(WIKI_LINK_PATTERN)) {
      const { target } = parseWikiInner(match[2]!);
      if (!target || (match[1] && isAttachmentTarget(target))) continue;
      keys.add(`wiki:${wikiKey(target)}`);
    }

    for (const match of line.matchAll(MD_LINK)) {
      if (match.index !== undefined && match.index > 0 && line[match.index - 1] === '!') continue; // an image
      let href = match[1]!;
      if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('#') || href.startsWith('/')) continue;
      href = decode(href.replace(/[?#].*$/, ''));
      if (!href) continue;
      const resolved = normalizePath(folder ? `${folder}/${href}` : href);
      if (!resolved) continue;
      if (isDocName(resolved)) keys.add(`path:${resolved}`);
      else if (!extensionOf(basename(resolved))) keys.add(`path:${resolved}.md`);
    }
  }
  return [...keys];
}

/** The keys other documents' links to `path` would have been indexed under. */
export function backlinkKeys(path: string, title: string | null): string[] {
  const keys = new Set<string>([`path:${path}`]);
  const parts = stripExtension(path).split('/');
  for (let i = 0; i < parts.length; i++) keys.add(`wiki:${wikiKey(parts.slice(i).join('/'))}`);
  if (title?.trim()) keys.add(`wiki:${wikiKey(title)}`);
  return [...keys];
}
