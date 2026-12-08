import { basename, dirname, stripExtension } from './paths';

/**
 * "Book order": how a folder of documents reads front to back.
 *
 *   1. README / index files           (the cover)
 *   2. files without a number          (overviews: course.md, module.md, intro.md)
 *   3. numbered files AND folders      (chapters, by their number: 2 before 10)
 *   4. everything else, folders last
 *
 * Ties break with a natural, case-insensitive comparison. The same order
 * lists a folder in the library and gives the reader its previous / next.
 */

export interface OrderEntry {
  name: string;
  isDirectory: boolean;
}

const INDEX_FILE = /^(readme|index|_index|home)\.(md|markdown|mdx|txt)$/i;
const NUMBERED = /^(\d{1,6})(?=$|[\s._)\]-])/;

export function leadingNumber(name: string): number | null {
  const match = NUMBERED.exec(name);
  return match ? Number(match[1]) : null;
}

/** The number a chapter is written with ("03"), for a badge. */
export function numberBadge(name: string): string | null {
  return NUMBERED.exec(name)?.[1] ?? null;
}

function rank(entry: OrderEntry): number {
  if (!entry.isDirectory && INDEX_FILE.test(entry.name)) return 0;
  if (leadingNumber(entry.name) !== null) return 2;
  return entry.isDirectory ? 3 : 1;
}

/** Natural compare: "file2" < "file10", case-insensitive. No Intl needed (runs in Hermes as-is). */
export function naturalCompare(a: string, b: string): number {
  const ax = a.toLowerCase().match(/\d+|\D+/g) ?? [];
  const bx = b.toLowerCase().match(/\d+|\D+/g) ?? [];
  const n = Math.min(ax.length, bx.length);
  for (let i = 0; i < n; i++) {
    const x = ax[i]!;
    const y = bx[i]!;
    if (x === y) continue;
    const xd = /^\d/.test(x);
    const yd = /^\d/.test(y);
    if (xd && yd) {
      const d = Number(x) - Number(y);
      if (d) return d;
      if (x.length !== y.length) return x.length - y.length;
      continue;
    }
    return x < y ? -1 : 1;
  }
  return ax.length - bx.length || (a < b ? -1 : a > b ? 1 : 0);
}

export function compareBookOrder(a: OrderEntry, b: OrderEntry): number {
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (ra === 2) {
    const d = leadingNumber(a.name)! - leadingNumber(b.name)!;
    if (d) return d;
  }
  return naturalCompare(a.name, b.name);
}

export function sortBookOrder<T extends OrderEntry>(entries: T[]): T[] {
  return [...entries].sort(compareBookOrder);
}

/** "03-caches-logs-and-streams" → "Caches logs and streams"; "README.md" → "README". */
export function prettifyName(name: string, isDirectory: boolean): string {
  const stem = isDirectory ? name : stripExtension(name);
  const words = stem
    .replace(NUMBERED, '')
    .replace(/^[\s._)\]-]+/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!words) return stem;
  return words[0]!.toUpperCase() + words.slice(1);
}

/** Whether a file is a folder's cover or overview rather than a chapter. */
export function isOverviewName(name: string): boolean {
  return INDEX_FILE.test(name) || leadingNumber(name) === null;
}

/**
 * Every document of a book (one top-level folder) in reading order: a
 * depth-first walk of the folder tree, each folder sorted by book order.
 */
export function bookSequence(paths: string[]): string[] {
  interface Node {
    files: string[];
    dirs: Map<string, Node>;
  }
  const root: Node = { files: [], dirs: new Map() };
  for (const path of paths) {
    const parts = path.split('/');
    let node = root;
    for (const part of parts.slice(0, -1)) {
      let next = node.dirs.get(part);
      if (!next) {
        next = { files: [], dirs: new Map() };
        node.dirs.set(part, next);
      }
      node = next;
    }
    node.files.push(path);
  }
  const out: string[] = [];
  const walk = (node: Node) => {
    const entries: (OrderEntry & { path?: string; node?: Node })[] = [
      ...node.files.map((p) => ({ name: basename(p), isDirectory: false, path: p })),
      ...[...node.dirs].map(([name, child]) => ({ name, isDirectory: true, node: child })),
    ];
    for (const entry of sortBookOrder(entries)) {
      if (entry.path) out.push(entry.path);
      else if (entry.node) walk(entry.node);
    }
  };
  walk(root);
  return out;
}

/** The documents before and after `path` in its book, if any. */
export function neighbours(sequence: string[], path: string): { prev: string | null; next: string | null } {
  const i = sequence.indexOf(path);
  if (i < 0) return { prev: null, next: null };
  return { prev: sequence[i - 1] ?? null, next: sequence[i + 1] ?? null };
}

/** The folder of a path, for grouping. Re-exported for convenience. */
export { dirname };
