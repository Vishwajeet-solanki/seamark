import { compareBookOrder, isOverviewName, leadingNumber } from './order';
import { basename, dirname, isDocName, normalizePath, stripExtension, topFolder } from './paths';

/**
 * Where a link in a document goes.
 *
 *   #section                     → a heading in the same document
 *   https:, mailto:, tel: …      → outside the app
 *   ./other.md, ../a/b.md#x      → another document, relative to this one
 *   /docs/guide                  → another document, relative to this book's root
 *
 * When the path itself does not exist, the link is matched like a published
 * site's URL would be: its last segment against each document's frontmatter
 * slug or its filename without the chapter number ("03-caching.md" ↔ /…/caching),
 * or against a folder name (opening that folder's overview). That makes the
 * links of documents written for a website work offline in the library.
 */

export type LinkTarget =
  | { kind: 'anchor'; id: string }
  | { kind: 'external'; url: string }
  | { kind: 'doc'; path: string; anchor: string | null }
  | { kind: 'unresolved'; href: string };

export interface LinkDoc {
  path: string;
  slug: string | null;
}

export interface LinkContext {
  exists(path: string): boolean;
  docs(): Iterable<LinkDoc>;
}

const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/** A filename or URL segment reduced to what a site's slug would be. */
export function slugKey(segment: string): string {
  const stem = stripExtension(segment.normalize('NFC').toLowerCase());
  const num = leadingNumber(stem);
  const bare = num === null ? stem : stem.replace(/^\d+[\s._)\]-]*/, '');
  return bare
    .replace(/[^a-z0-9À-￿]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function candidates(path: string): string[] {
  if (!path) return [];
  if (path.endsWith('/')) {
    const dir = path.replace(/\/+$/, '');
    return [`${dir}/README.md`, `${dir}/readme.md`, `${dir}/index.md`];
  }
  if (isDocName(path)) return [path];
  return [`${path}.md`, `${path}.markdown`, `${path}.mdx`, `${path}/README.md`, `${path}/readme.md`, `${path}/index.md`];
}

export function resolveLink(href: string, fromPath: string, ctx: LinkContext): LinkTarget {
  const raw = href.trim();
  if (!raw) return { kind: 'unresolved', href };
  if (raw.startsWith('#')) return { kind: 'anchor', id: raw.slice(1) };
  if (raw.startsWith('//')) return { kind: 'external', url: `https:${raw}` };
  const scheme = SCHEME.exec(raw)?.[1]?.toLowerCase();
  if (scheme) return scheme === 'file' ? { kind: 'unresolved', href } : { kind: 'external', url: raw };

  const hashAt = raw.indexOf('#');
  const anchor = hashAt >= 0 ? raw.slice(hashAt + 1) || null : null;
  let pathPart = (hashAt >= 0 ? raw.slice(0, hashAt) : raw).replace(/\?.*$/, '');
  try {
    pathPart = decodeURIComponent(pathPart);
  } catch {
    // keep it as written
  }
  if (!pathPart) return anchor ? { kind: 'anchor', id: anchor } : { kind: 'unresolved', href };

  const book = topFolder(fromPath);
  const trailingSlash = pathPart.endsWith('/');
  const bases = pathPart.startsWith('/')
    ? [book ? `${book}${pathPart}` : pathPart.slice(1), pathPart.slice(1)]
    : [`${dirname(fromPath)}/${pathPart}`];

  for (const base of bases) {
    const normalised = normalizePath(base);
    if (normalised === null) continue;
    for (const candidate of candidates(trailingSlash ? `${normalised}/` : normalised)) {
      // Accents may be written one way in the link and the other in the file's name.
      const found = [candidate, candidate.normalize('NFC'), candidate.normalize('NFD')].find((c) => ctx.exists(c));
      if (found) return { kind: 'doc', path: found, anchor };
    }
  }

  const match = matchBySlug(pathPart, fromPath, ctx) ?? matchMoved(pathPart, ctx);
  return match ? { kind: 'doc', path: match, anchor } : { kind: 'unresolved', href };
}

// A link names a file that is no longer there: if just one document in the
// whole library has that file name, that is where it was moved to. Names many
// folders have (README, index…) say nothing about which.
function matchMoved(pathPart: string, ctx: LinkContext): string | null {
  const name = (last: string) => last.normalize('NFC').toLowerCase();
  const wanted = name(basename(pathPart));
  if (!isDocName(wanted) || /^(readme|_?index|home|overview|summary)\./.test(wanted)) return null;
  const found = [...ctx.docs()].filter((d) => name(basename(d.path)) === wanted);
  return found.length === 1 ? found[0]!.path : null;
}

function matchBySlug(pathPart: string, fromPath: string, ctx: LinkContext): string | null {
  const segments = pathPart.split('/').filter((s) => s && s !== '.' && s !== '..');
  const last = segments[segments.length - 1];
  if (!last) return null;
  const key = slugKey(last);
  if (!key) return null;
  const context = new Set(segments.slice(0, -1).map(slugKey));
  const book = topFolder(fromPath);

  let best: { path: string; score: number } | null = null;
  const consider = (path: string, score: number) => {
    if (!best || score > best.score || (score === best.score && path.length < best.path.length)) best = { path, score };
  };

  const overviews = new Map<string, LinkDoc[]>();
  for (const doc of ctx.docs()) {
    if (book && topFolder(doc.path) !== book) continue;
    const parts = doc.path.split('/');
    const contextHits = parts.slice(0, -1).filter((p) => context.has(slugKey(p))).length;

    if ((doc.slug && slugKey(doc.slug) === key) || slugKey(basename(doc.path)) === key) {
      consider(doc.path, 10 + contextHits);
    }
    // A link to a folder opens that folder's overview document.
    const folder = parts[parts.length - 2];
    if (folder && slugKey(folder) === key && isOverviewName(basename(doc.path))) {
      const list = overviews.get(dirname(doc.path)) ?? [];
      list.push(doc);
      overviews.set(dirname(doc.path), list);
    }
  }
  for (const [dir, docs] of overviews) {
    const first = [...docs].sort((a, b) =>
      compareBookOrder({ name: basename(a.path), isDirectory: false }, { name: basename(b.path), isDirectory: false }),
    )[0]!;
    const contextHits = dir.split('/').filter((p) => context.has(slugKey(p))).length;
    consider(first.path, 5 + contextHits);
  }
  return (best as { path: string } | null)?.path ?? null;
}
