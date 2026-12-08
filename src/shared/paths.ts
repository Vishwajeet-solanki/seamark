/**
 * Library paths are POSIX-style and relative to the library root
 * ("Courses/03-caching/02-cache-aside.md"). Pure helpers, no file system.
 */

export const DOC_EXTENSIONS = ['md', 'markdown', 'mdown', 'mkd', 'mkdn', 'mdx', 'txt'] as const;
const DOC_EXT = /\.(md|markdown|mdown|mkd|mkdn|mdx|txt)$/i;
const MARKDOWN_EXT = /\.(md|markdown|mdown|mkd|mkdn|mdx)$/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)$/i;

export function isDocName(name: string): boolean {
  return DOC_EXT.test(name);
}

export function isMarkdownName(name: string): boolean {
  return MARKDOWN_EXT.test(name);
}

export function isImageName(name: string): boolean {
  return IMAGE_EXT.test(name);
}

export function isHiddenName(name: string): boolean {
  return name.startsWith('.') || name === '__MACOSX';
}

export function basename(path: string): string {
  const clean = path.replace(/\/+$/, '');
  const i = clean.lastIndexOf('/');
  return i < 0 ? clean : clean.slice(i + 1);
}

export function dirname(path: string): string {
  const clean = path.replace(/\/+$/, '');
  const i = clean.lastIndexOf('/');
  return i < 0 ? '' : clean.slice(0, i);
}

export function stripExtension(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(0, i) : name;
}

export function extensionOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toLowerCase() : '';
}

/** The first folder of a library path ("" for files at the library root). */
export function topFolder(path: string): string {
  const i = path.indexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

export function joinPath(...parts: string[]): string {
  return normalizePath(parts.filter(Boolean).join('/')) ?? '';
}

/**
 * Resolves "." and ".." and repeated slashes. Returns null when the path
 * climbs above the root — which a library (or a zip entry) must never do.
 */
export function normalizePath(path: string): string | null {
  const out: string[] = [];
  for (const seg of path.replace(/\\/g, '/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (!out.length) return null;
      out.pop();
      continue;
    }
    out.push(seg);
  }
  return out.join('/');
}

/**
 * A zip entry (or any untrusted relative path) made safe to write under the
 * library: no absolute paths, drive letters, "..", NUL bytes, hidden files or
 * macOS resource forks. Null means skip the entry.
 */
export function safeRelativePath(entry: string): string | null {
  if (!entry || entry.includes('\0')) return null;
  const unixy = entry.replace(/\\/g, '/');
  if (unixy.startsWith('/') || /^[a-zA-Z]:/.test(unixy)) return null;
  const segments = unixy.split('/').filter((s) => s && s !== '.');
  if (!segments.length) return null;
  for (const seg of segments) {
    if (seg === '..' || isHiddenName(seg)) return null;
  }
  return segments.join('/');
}

/** The single folder every path sits in (a zip's wrapper folder), or null. */
export function commonTopFolder(paths: string[]): string | null {
  let top: string | null = null;
  for (const p of paths) {
    const t = topFolder(p);
    if (!t) return null;
    if (top === null) top = t;
    else if (t !== top) return null;
  }
  return top;
}

/** A file or folder name that is safe on iOS, Android and in a URL path segment. */
export function safeFileName(name: string, fallback = 'Untitled'): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 120)
    .trim();
  return cleaned || fallback;
}

/** "Name.md" → "Name 2.md" → "Name 3.md": the first name `taken` does not report as used. */
export function uniqueName(name: string, taken: (candidate: string) => boolean): string {
  if (!taken(name)) return name;
  const ext = extensionOf(name);
  const stem = ext ? name.slice(0, -(ext.length + 1)) : name;
  for (let i = 2; i < 10_000; i++) {
    const candidate = ext ? `${stem} ${i}.${ext}` : `${stem} ${i}`;
    if (!taken(candidate)) return candidate;
  }
  return `${stem} ${Date.now()}${ext ? `.${ext}` : ''}`;
}
