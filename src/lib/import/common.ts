import { File } from 'expo-file-system';

import { childPath } from '@/shared/library-rules';
import { isDocName, isImageName } from '@/shared/paths';

import { ensureFolder, freeChildName } from '../library-fs';
import { assertPathFits } from '../storage';

/** What an import produced: the documents it added, and the folder they went into (if it made one). */
export interface ImportResult {
  docs: string[];
  folder: string | null;
  skipped: number;
  /** A whole-library backup was restored (rather than an ordinary archive added). */
  restored?: boolean;
  /** Fingerprints of what an archive import wrote, by path inside `folder` (for refreshing it later). */
  fingerprints?: Record<string, string>;
}

export class ImportError extends Error {}

// Folders within folders are followed this far: beyond any real library, short of a folder that contains itself.
export const MAX_DEPTH = 64;

/** Files an import keeps: documents, and the images documents show. */
export function isImportable(name: string): boolean {
  return isDocName(name) || isImageName(name);
}

/** A free path for a new entry called `name` inside `parent`. */
export function freePath(parent: string, name: string): string {
  return childPath(parent, freeChildName(parent, name));
}

/**
 * Writes bytes or text to a library path, creating folders on the way. The
 * write is finished when this returns (`writeSync`: the native `write` is
 * asynchronous, and the indexer may read the file straight after).
 */
export function writeLibraryFile(path: string, content: string | Uint8Array) {
  const parts = path.split('/');
  const name = parts.pop()!;
  const dir = ensureFolder(parts.join('/'));
  const file = new File(dir, name);
  if (file.exists) file.delete();
  else assertPathFits(path);
  file.create({ intermediates: true });
  file.writeSync(content);
}

/** Copies a picked file into the library, falling back to read-and-write for providers that refuse a direct copy. */
export async function copyIntoLibrary(source: File, path: string) {
  const parts = path.split('/');
  const name = parts.pop()!;
  const dir = ensureFolder(parts.join('/'));
  const target = new File(dir, name);
  if (target.exists) target.delete();
  try {
    await source.copy(target);
  } catch {
    writeLibraryFile(path, await source.bytes());
  }
}
