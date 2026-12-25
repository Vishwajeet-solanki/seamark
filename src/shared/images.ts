import { dirname, isImageName, normalizePath, topFolder } from './paths';

/** Image references in Markdown that point at files rather than the web. Pure. */

const PATTERNS = [
  /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g, // ![alt](src "title")
  /<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi, // <img src="">
  /^\s{0,3}\[[^\]]+\]:\s*<?([^\s>]+)>?/gm, // [ref]: src
  /!\[\[([^[\]|#\n]+?)(?:[|#][^[\]\n]*)?\]\]/g, // ![[src|size]] (Obsidian embeds)
];

/** An Obsidian-style embed names a file, not a path ("shot.png"): it may be anywhere in the book. */
export function isBareName(src: string): boolean {
  return !src.includes('/');
}

function plainSrc(src: string): string {
  const path = src.replace(/[?#].*$/, '');
  try {
    return decodeURIComponent(path);
  } catch {
    return path; // as written
  }
}

/** The folders and name a reference spells out, wherever it starts from: "../images/a.png" → "images/a.png". */
export function writtenImagePath(src: string): string {
  return plainSrc(src)
    .split('/')
    .filter((part) => part && part !== '.' && part !== '..')
    .join('/');
}

/** Image sources in a document that are relative (to the document or its book). */
export function localImageRefs(markdown: string): string[] {
  const found = new Set<string>();
  for (const pattern of PATTERNS) {
    for (const match of markdown.matchAll(pattern)) {
      const src = match[1]!.trim();
      if (!src || /^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('//') || src.startsWith('#')) continue;
      if (isImageName(src.replace(/[?#].*$/, ''))) found.add(src);
    }
  }
  return [...found];
}

/** The library path an image reference points at, from the document at `docPath`. */
export function resolveImagePath(src: string, docPath: string): string | null {
  const path = plainSrc(src);
  if (path.startsWith('/')) {
    const book = topFolder(docPath);
    return normalizePath(book ? `${book}${path}` : path.slice(1));
  }
  return normalizePath(`${dirname(docPath)}/${path}`);
}

/** For a document read from the web: relative image paths → absolute addresses beside it. */
export function remoteImageAssets(markdown: string, baseUrl: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const src of localImageRefs(markdown)) {
    try {
      out[src] = new URL(src, baseUrl).href;
    } catch {
      // not a usable relative address
    }
  }
  return out;
}
