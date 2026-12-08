import { basename, dirname, isDocName } from './paths';

/**
 * How the library is organised. Pure rules, shared by the file operations,
 * the importers and the tests.
 *
 * Every document lives in a folder. Documents that arrive on their own (a
 * single file, a link, the clipboard, "Open in Seamark", a file dropped at
 * the top of the Files app folder) go into the Unclassified folder unless
 * they were added from inside a folder.
 */

export const UNCLASSIFIED = 'Unclassified';

export function childPath(parent: string, name: string): string {
  return parent ? `${parent}/${name}` : name;
}

/** Where a single document added to `into` belongs. */
export function homeForSingleDoc(into: string | null | undefined): string {
  return into ? into : UNCLASSIFIED;
}

export function isInside(path: string, folder: string): boolean {
  return path === folder || path.startsWith(`${folder}/`);
}

export type MoveCheck = { ok: true } | { ok: false; reason: string };

/**
 * Whether `path` (a document or folder) can move into `dest` ("" is the top
 * level). Documents never sit at the top level: that is Unclassified's job.
 */
export function checkMove(path: string, isFolder: boolean, dest: string): MoveCheck {
  if (dirname(path) === dest) return { ok: false, reason: 'It is already there.' };
  if (isFolder && isInside(dest, path)) return { ok: false, reason: 'A folder can’t go inside itself.' };
  if (!isFolder && !dest) return { ok: false, reason: 'Documents live in folders.' };
  return { ok: true };
}

/** Loose documents at the top level that belong in Unclassified. */
export function looseRootDocs(rootNames: { name: string; isDirectory: boolean }[]): string[] {
  return rootNames.filter((e) => !e.isDirectory && isDocName(e.name)).map((e) => e.name);
}

/**
 * Where `path` is now, after the renames and moves made this session, of the
 * entry itself or of any folder above it.
 */
export function followRenames(renamed: Record<string, string>, path: string): string {
  let current = path;
  for (let step = 0; step < 16; step++) {
    const exact = renamed[current];
    if (exact !== undefined) {
      if (exact === current) break;
      current = exact;
      continue;
    }
    let above: string | null = null;
    for (const from of Object.keys(renamed)) {
      if (current.startsWith(`${from}/`) && (above === null || from.length > above.length)) above = from;
    }
    if (above === null) break;
    current = renamed[above] + current.slice(above.length);
  }
  return current;
}

/** Adds `from` → `to`, forgetting older renames away from whatever now lives at `to`. */
export function withRename(renamed: Record<string, string>, from: string, to: string): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(renamed)) {
    if (!isInside(key, to)) next[key] = value;
  }
  next[from] = to;
  return next;
}

/** The name a moved or imported entry keeps (its own), for messages. */
export function displayLeaf(path: string): string {
  return basename(path);
}
