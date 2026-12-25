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

/** The end of a file name that says what it is (".md", ".png"), not just any last dot ("v1.2.3", "1. Intro"). */
const KIND = /\.[a-z][a-z0-9]{0,9}$/i;

function splitKind(name: string): [stem: string, kind: string] {
  const kind = KIND.exec(name)?.[0] ?? '';
  return kind && kind.length < name.length ? [name.slice(0, -kind.length), kind] : [name, ''];
}

export function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/**
 * `name` cut to a length a phone can store, keeping its extension and whole
 * characters. Android counts bytes (255 at most), of which Hindi, Chinese or
 * Korean take three a character.
 */
function fitName(name: string, chars: number, bytes: number): string {
  if (name.length <= chars && utf8Length(name) <= bytes) return name;
  const [stem, kind] = splitKind(name);
  let out = '';
  let room = bytes - kind.length;
  for (const char of stem) {
    room -= utf8Length(char);
    if (room < 0 || out.length + char.length > chars - kind.length) break;
    out += char;
  }
  return `${out.trim()}${kind}`;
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
 * macOS resource forks. Null means skip the entry. Accented letters come out as
 * one character ("é"), the way they are typed; Macs pack them as two.
 */
export function safeRelativePath(entry: string): string | null {
  if (!entry || entry.includes('\0')) return null;
  const unixy = entry.normalize('NFC').replace(/\\/g, '/');
  if (unixy.startsWith('/') || /^[a-zA-Z]:/.test(unixy)) return null;
  const segments = unixy.split('/').filter((s) => s && s !== '.');
  if (!segments.length) return null;
  for (const seg of segments) {
    if (seg === '..' || isHiddenName(seg)) return null;
  }
  return segments.map((s) => fitName(s, 240, 240)).join('/');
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
  return cleanFileName(name.normalize('NFC'), fallback);
}

/** The same, with accents left as they are written: for copies that go by the name the original has elsewhere. */
export function cleanFileName(name: string, fallback = 'Untitled'): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .trim();
  return fitName(cleaned, 120, 230) || fallback;
}

/** "Name.md" → "Name 2.md" → "Name 3.md": the first name `taken` does not report as used. */
export function uniqueName(name: string, taken: (candidate: string) => boolean): string {
  if (!taken(name)) return name;
  const [whole, kind] = splitKind(name);
  // Room for the number, for a name that is as long as names can be.
  const stem = fitName(whole, 225, 225);
  for (let i = 2; i < 10_000; i++) {
    const candidate = `${stem} ${i}${kind}`;
    if (!taken(candidate)) return candidate;
  }
  return `${stem} ${Date.now()}${kind}`;
}
