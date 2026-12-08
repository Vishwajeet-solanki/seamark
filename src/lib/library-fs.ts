import { Directory, File, Paths } from 'expo-file-system';

import { checkMove, childPath, looseRootDocs, UNCLASSIFIED } from '@/shared/library-rules';
import { compareBookOrder } from '@/shared/order';
import { basename, dirname, isHiddenName, safeFileName, uniqueName } from '@/shared/paths';

import { deleteDocs, deleteSourcesUnder, docsUnder, forgetDocs, renamePaths, sourceContaining } from './db';
import { dirAt, fileAt, libraryRoot } from './storage';

/**
 * File-system operations on the library: folders, moves, renames, and keeping
 * loose documents in Unclassified. Every operation keeps the index (and the
 * reading positions, favourites, highlights and import sources keyed by path)
 * in step.
 */

export const LINKED_MESSAGE = 'This is in a folder linked to your phone. Rename, move or delete it there, in your files app.';

/** The linked phone folder `path` is inside (not the linked folder itself), if any. */
function linkedAbove(path: string): string | null {
  const source = sourceContaining(path);
  return source?.kind === 'linked' && source.path !== path ? source.path : null;
}

/** The linked phone folder `path` is or is inside, if any. */
function linkedAt(path: string): string | null {
  const source = sourceContaining(path);
  return source?.kind === 'linked' ? source.path : null;
}

export type EntryKind = 'file' | 'folder';

export function entryKind(path: string): EntryKind | null {
  if (!path) return 'folder';
  try {
    // A file:// URI without a trailing slash names a file or a folder alike.
    const info = Paths.info(fileAt(path).uri);
    if (!info.exists) return null;
    return info.isDirectory ? 'folder' : 'file';
  } catch {
    return null;
  }
}

function exists(path: string): boolean {
  return entryKind(path) !== null;
}

/** A name for a new entry in `parent` that does not collide with what is there. */
export function freeChildName(parent: string, name: string): string {
  return uniqueName(safeFileName(name), (candidate) => exists(childPath(parent, candidate)));
}

export function ensureFolder(path: string): Directory {
  const dir = path ? new Directory(libraryRoot(), ...path.split('/')) : libraryRoot();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** Creates a folder (at any depth) and returns its library path. */
export function createFolder(parent: string, name: string): string {
  if (parent && linkedAt(parent)) throw new Error('Folders inside a linked phone folder are made on the phone, in your files app.');
  ensureFolder(parent);
  const path = childPath(parent, freeChildName(parent, name || 'New folder'));
  ensureFolder(path);
  return path;
}

/** Moves a document or folder into `dest` ("" = top level for folders). Returns the new path. */
export async function moveEntry(path: string, dest: string): Promise<string> {
  const kind = entryKind(path);
  if (!kind) throw new Error('It is no longer in the library.');
  if (linkedAbove(path)) throw new Error(LINKED_MESSAGE);
  if (dest && linkedAt(dest)) throw new Error('A linked folder mirrors a folder on your phone: add things to it there.');
  const check = checkMove(path, kind === 'folder', dest);
  if (!check.ok) throw new Error(check.reason);
  ensureFolder(dest);
  const target = childPath(dest, freeChildName(dest, basename(path)));
  if (kind === 'file') await fileAt(path).move(fileAt(target));
  else await dirAt(path).move(new Directory(libraryRoot(), ...target.split('/')));
  renamePaths(path, target);
  return target;
}

/** Renames a document (keeping its extension) or folder in place. Returns the new path. */
export function renameEntry(path: string, newName: string): string {
  const kind = entryKind(path);
  if (!kind) throw new Error('It is no longer in the library.');
  if (linkedAbove(path)) throw new Error(LINKED_MESSAGE);
  const clean = safeFileName(newName);
  const target = childPath(dirname(path), clean);
  if (target === path) return path;
  // A change of letter case only is the same entry on case-insensitive file systems.
  const caseOnly = target.toLowerCase() === path.toLowerCase();
  if (!caseOnly && exists(target)) throw new Error('Something with that name is already there.');
  if (kind === 'file') fileAt(path).rename(clean);
  else dirAt(path).rename(clean);
  renamePaths(path, target);
  return target;
}

/**
 * Deletes a document or folder from the library. A linked folder itself can
 * be removed (its phone folder is not touched); what is inside one is managed
 * on the phone.
 */
export function deleteEntry(path: string) {
  if (linkedAbove(path)) throw new Error(LINKED_MESSAGE);
  const kind = entryKind(path);
  const docs = kind === 'folder' ? docsUnder(path).map((d) => d.path) : [path];
  if (kind === 'file') fileAt(path).delete();
  else if (kind === 'folder' && path) dirAt(path).delete();
  deleteDocs(docs);
  forgetDocs(docs);
  if (path) deleteSourcesUnder(path);
}

/**
 * Moves loose documents at the top of the library into Unclassified (files
 * dropped into Seamark's Files-app folder, or added by older versions).
 */
export async function tidyLooseDocuments(): Promise<number> {
  let entries: (Directory | File)[];
  try {
    entries = libraryRoot().list();
  } catch {
    return 0;
  }
  const loose = looseRootDocs(entries.map((e) => ({ name: e.name, isDirectory: e instanceof Directory })));
  if (!loose.length) return 0;
  ensureFolder(UNCLASSIFIED);
  for (const name of loose) {
    const target = childPath(UNCLASSIFIED, freeChildName(UNCLASSIFIED, name));
    try {
      await fileAt(name).move(fileAt(target));
      renamePaths(name, target);
    } catch {
      // leave it where it is; the next pass will try again
    }
  }
  return loose.length;
}

export interface FolderNode {
  path: string;
  name: string;
  depth: number;
}

/** Every folder in the library, depth-first in book order, for "Move to…". */
export function allFolders(): FolderNode[] {
  const out: FolderNode[] = [];
  const walk = (dir: Directory, prefix: string, depth: number) => {
    let entries: (Directory | File)[];
    try {
      entries = dir.list();
    } catch {
      return;
    }
    const folders = entries
      .filter((e): e is Directory => e instanceof Directory && !!e.name && !isHiddenName(e.name) && !(depth === 0 && e.name === 'SQLite'))
      .sort((a, b) => compareBookOrder({ name: a.name, isDirectory: true }, { name: b.name, isDirectory: true }));
    for (const folder of folders) {
      const path = childPath(prefix, folder.name);
      out.push({ path, name: folder.name, depth });
      walk(folder, path, depth + 1);
    }
  };
  walk(libraryRoot(), '', 0);
  return out;
}
