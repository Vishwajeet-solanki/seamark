import { Platform } from 'react-native';

import { extractCards } from '@/shared/cards';
import { extractLinkTargets } from '@/shared/doc-links';
import { extractMeta } from '@/shared/md-meta';
import { basename, dirname, isDocName, topFolder } from '@/shared/paths';

import { deleteDocs, getKv, indexedStamps, setKv, upsertDocs, type IndexedFile } from './db';
import { tidyLooseDocuments } from './library-fs';
import { syncLinkedFolders } from './linked';
import { fileAt, walkFiles } from './storage';

/**
 * Keeps the database in step with the library folder: new and changed
 * documents are read and indexed, removed ones dropped. Incremental (size and
 * modification time decide what changed) and batched, yielding between
 * batches so a big first import never freezes the UI.
 */

const MAX_INDEX_BYTES = 4 * 1024 * 1024;
const BATCH = 20;

/**
 * What the index stores per document. Bumped when that changes (2: the links
 * between documents; 3: flashcards, #tags in the text, and Chinese and
 * Japanese a character at a time; 4: the full-text table made anew), so every
 * document is read again once.
 */
const INDEX_FORMAT = 4;

export interface IndexReport {
  scanned: number;
  added: number;
  updated: number;
  removed: number;
  failed: string[];
}

export type IndexProgress = (done: number, total: number) => void;

let running: Promise<IndexReport> | null = null;
let again = false;

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export interface IndexOptions {
  /** Linked phone folders synced more recently than this (ms) are not synced again. */
  linkedMaxAge?: number;
}

/** Indexes the library. Calls made while a run is in flight coalesce into one more run. */
export function indexLibrary(onProgress?: IndexProgress, { linkedMaxAge = 15_000 }: IndexOptions = {}): Promise<IndexReport> {
  if (Platform.OS === 'web') return Promise.resolve({ scanned: 0, added: 0, updated: 0, removed: 0, failed: [] });
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    let report: IndexReport;
    do {
      again = false;
      report = await runOnce(onProgress, linkedMaxAge);
    } while (again);
    return report;
  })().finally(() => {
    running = null;
  });
  return running;
}

function indexEntry(path: string, size: number, mtime: number, text: string): IndexedFile {
  const name = basename(path);
  return {
    path,
    folder: dirname(path),
    book: topFolder(path),
    name,
    size,
    mtime,
    meta: extractMeta(text, name),
    links: extractLinkTargets(text, path),
    cards: extractCards(text),
  };
}

async function runOnce(onProgress: IndexProgress | undefined, linkedMaxAge: number): Promise<IndexReport> {
  // Documents dropped loose at the top of the library belong in Unclassified.
  await tidyLooseDocuments();
  // Folders linked from elsewhere on the phone: pick up what changed there.
  await syncLinkedFolders({ maxAge: linkedMaxAge });

  const entries = walkFiles(isDocName);
  const everything = getKv<number>('indexFormat') !== INDEX_FORMAT;
  const known = indexedStamps();
  const seen = new Set<string>();
  const work: { path: string; size: number; mtime: number; read: () => Promise<string> }[] = [];

  for (const { path, file } of entries) {
    seen.add(path);
    let size = 0;
    let mtime = 0;
    try {
      const info = file.info();
      size = info.size ?? 0;
      mtime = info.modificationTime ?? 0;
    } catch {
      continue;
    }
    const before = known.get(path);
    if (!everything && before && before.size === size && before.mtime === mtime) continue;
    if (size > MAX_INDEX_BYTES) continue;
    work.push({ path, size, mtime, read: () => file.text() });
  }

  const removed = [...known.keys()].filter((path) => !seen.has(path));
  deleteDocs(removed);

  const failed: string[] = [];
  let added = 0;
  let updated = 0;
  for (let i = 0; i < work.length; i += BATCH) {
    const batch: IndexedFile[] = [];
    for (const item of work.slice(i, i + BATCH)) {
      try {
        batch.push(indexEntry(item.path, item.size, item.mtime, await item.read()));
        if (known.has(item.path)) updated++;
        else added++;
      } catch {
        failed.push(item.path);
      }
    }
    // Moved, renamed or deleted while it was being read: it is indexed where it is now, not where it was.
    upsertDocs(batch.filter((f) => fileAt(f.path).exists));
    onProgress?.(Math.min(i + BATCH, work.length), work.length);
    await pause();
  }
  if (everything) setKv('indexFormat', INDEX_FORMAT);

  return { scanned: entries.length, added, updated, removed: removed.length, failed };
}

/** Indexes one document now (just saved in the editor), without scanning the library. */
export async function indexDocument(path: string): Promise<void> {
  if (Platform.OS === 'web') return;
  const file = fileAt(path);
  if (!file.exists) {
    deleteDocs([path]);
    return;
  }
  const info = file.info();
  const text = await file.text();
  upsertDocs([indexEntry(path, info.size ?? text.length, info.modificationTime ?? Date.now(), text)]);
}
