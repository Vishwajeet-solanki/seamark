import { homeForSingleDoc, childPath } from '@/shared/library-rules';
import { newDocumentText } from '@/shared/markdown-edit';
import { safeFileName } from '@/shared/paths';

import { writeLibraryFile } from './import/common';
import { indexDocument } from './indexer';
import { ensureFolder, freeChildName } from './library-fs';
import { writeBackLinked } from './linked';

/**
 * Writing documents: saving an edit, and starting a new note. A document in a
 * linked phone folder is written there too, so other apps (Obsidian, a sync
 * tool) see the change.
 */

export interface SaveOutcome {
  /** Saved here, but the linked phone folder couldn't be written (why). */
  linkedError: string | null;
}

export async function saveDocumentText(path: string, text: string): Promise<SaveOutcome> {
  writeLibraryFile(path, text);
  let linkedError: string | null = null;
  try {
    await writeBackLinked(path, text);
  } catch (err) {
    linkedError = err instanceof Error ? err.message : String(err);
  }
  await indexDocument(path);
  return { linkedError };
}

/** Creates a new note titled `title` in `into` (or Unclassified at the top) and returns its path. */
export async function createNote(into: string, title: string): Promise<{ path: string } & SaveOutcome> {
  const home = homeForSingleDoc(into);
  ensureFolder(home);
  const path = childPath(home, freeChildName(home, `${safeFileName(title, 'Untitled')}.md`));
  const outcome = await saveDocumentText(path, newDocumentText(title));
  return { path, ...outcome };
}
