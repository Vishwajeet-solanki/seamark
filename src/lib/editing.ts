import { homeForSingleDoc, childPath } from '@/shared/library-rules';
import { newDocumentText } from '@/shared/markdown-edit';
import { basename, safeFileName } from '@/shared/paths';
import type { SourceStamp } from '@/shared/sync-plan';
import { recordTick, setTask } from '@/shared/tasks';

import { deleteDraft, saveSource, sourceContaining } from './db';
import { writeLibraryFile } from './import/common';
import { indexDocument } from './indexer';
import { ensureFolder, freeChildName } from './library-fs';
import { pullFromPhone, writeBackLinked } from './linked';
import { fileAt } from './storage';

/**
 * Writing documents: saving an edit, ticking a checklist item, and starting a
 * new note. A document in a linked phone folder is written there too, so
 * other apps (Obsidian, a sync tool) see the change.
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
  // What was a draft is now the document.
  deleteDraft(path);
  return { linkedError };
}

/**
 * The document as it is right now, in the library or (for a linked folder)
 * changed on the phone a moment ago. Null when it is gone.
 */
export async function currentText(path: string): Promise<string | null> {
  await pullFromPhone(path);
  const file = fileAt(path);
  return file.exists ? file.text() : null;
}

export type TickOutcome =
  | ({ done: true; text: string } & SaveOutcome)
  /** The document isn't what the page shows any more (synced, updated): nothing was written. */
  | { done: false };

/** Changes to one document wait for each other: two quick taps must not each save over the other's. */
const queues = new Map<string, Promise<unknown>>();

/**
 * Ticks or clears the checklist item on `line` (from 1) of the document,
 * which the page last showed as `shown`.
 */
export function tickTask(path: string, shown: () => string, line: number, checked: boolean): Promise<TickOutcome> {
  const run = async (): Promise<TickOutcome> => {
    const before = await currentText(path);
    const text = before !== null && before === shown() ? setTask(before, line, checked) : null;
    if (before === null || text === null) return { done: false };
    const outcome = await saveDocumentText(path, text);
    rememberTick(path, before, line, checked);
    return { done: true, text, ...outcome };
  };
  const job = (queues.get(path) ?? Promise.resolve()).then(run, run);
  queues.set(path, job);
  void job.catch(() => null).then(() => queues.get(path) === job && queues.delete(path));
  return job;
}

/**
 * A document that came from GitHub or a link keeps a note of what was ticked
 * here, so an update can put the ticks back on the new version rather than
 * ask which of the two to keep.
 */
function rememberTick(path: string, before: string, line: number, checked: boolean) {
  const source = sourceContaining(path);
  if (!source || source.kind === 'linked') return;
  const rel = source.path === path ? basename(path) : path.slice(source.path.length + 1);
  const stamp = source.files[rel];
  if (!stamp?.hash) return;
  const { ticks: known, ...rest } = stamp;
  const ticks = recordTick(known, before, line, checked, stamp.hash);
  const next: SourceStamp = ticks ? { ...rest, ticks } : rest;
  saveSource({ ...source, files: { ...source.files, [rel]: next } });
}

/** Creates a new note titled `title` in `into` (or Unclassified at the top) and returns its path. */
export async function createNote(into: string, title: string): Promise<{ path: string } & SaveOutcome> {
  const home = homeForSingleDoc(into);
  ensureFolder(home);
  const path = childPath(home, freeChildName(home, `${safeFileName(title, 'Untitled')}.md`));
  const outcome = await saveDocumentText(path, newDocumentText(title));
  return { path, ...outcome };
}
