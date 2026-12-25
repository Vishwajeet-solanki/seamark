import { Directory, File, FileMode } from 'expo-file-system';
import { strToU8 } from 'fflate';
import { Platform } from 'react-native';

import { childPath } from '@/shared/library-rules';
import { cleanFileName, isDocName, isHiddenName } from '@/shared/paths';
import { planMirror, type SourceFiles } from '@/shared/sync-plan';

import { allSources, deleteDocs, deleteSourcesUnder, getSource, saveSource, sourceContaining, type SourceRow } from './db';
import { copyIntoLibrary, ImportError, isImportable, MAX_DEPTH, type ImportResult } from './import/common';
import { ensureFolder, freeChildName } from './library-fs';
import { fileAt } from './storage';

/**
 * Linked phone folders (Android): a folder elsewhere on the phone — an
 * Obsidian vault, a Syncthing or Drive-synced folder — that Seamark reads
 * without taking it over. The folder on the phone stays the original:
 * Seamark keeps a copy in step with it (fast to open, search and highlight),
 * re-reading whatever changed there whenever the app comes back or the
 * library is refreshed. Documents edited or created in Seamark are written
 * back to the phone folder.
 *
 * Inside a linked folder, documents are renamed, moved and deleted on the
 * phone, not in Seamark (a change made only to the copy would be undone at
 * the next sync).
 */

export interface LinkedSpec {
  uri: string;
  name: string;
}

export function linkedSpec(source: SourceRow): LinkedSpec {
  return { uri: String(source.spec.uri ?? ''), name: String(source.spec.name ?? 'folder') };
}

export function canLinkFolders(): boolean {
  return Platform.OS === 'android';
}

/** The linked folder `path` is inside (or is), if any. */
export function linkedSourceOf(path: string): SourceRow | null {
  const source = sourceContaining(path);
  return source?.kind === 'linked' ? source : null;
}

/** Whether `path` is inside a linked folder (and so managed on the phone, not here). */
export function isInsideLinked(path: string): boolean {
  const source = linkedSourceOf(path);
  return !!source && source.path !== path;
}

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Lets the user pick a folder on the phone and links it into `into`. */
export async function linkPhoneFolder(into = '', onStage?: (label: string) => void): Promise<ImportResult | null> {
  if (!canLinkFolders()) throw new ImportError('Linking a phone folder works on Android. Add the folder as a copy instead.');
  let picked: Directory;
  try {
    picked = await Directory.pickDirectoryAsync();
  } catch (err) {
    if (/cancel/i.test(String((err as Error)?.message ?? err))) return null;
    throw err;
  }
  if (!picked) return null;
  onStage?.('Reading the folder…');
  return linkDirectory(picked, into);
}

/** Links an already-picked folder (the part of linking that tests can reach). */
export async function linkDirectory(picked: Directory, into = ''): Promise<ImportResult> {
  ensureFolder(into);
  const name = picked.name || 'Linked folder';
  const folder = childPath(into, freeChildName(into, name));
  ensureFolder(folder);
  const now = Date.now();
  saveSource({ path: folder, kind: 'linked', spec: { uri: picked.uri, name }, revision: null, files: {}, addedAt: now, checkedAt: null, updatedAt: null });
  try {
    const report = await syncLinkedFolder(folder);
    return { docs: report.docs, folder, skipped: report.skipped };
  } catch (err) {
    unlinkFolder(folder);
    throw err;
  }
}

export interface SyncReport {
  added: number;
  changed: number;
  removed: number;
  failed: number;
  skipped: number;
  /** Every document in the linked folder now. */
  docs: string[];
}

const lastSync = new Map<string, number>();
const running = new Map<string, Promise<SyncReport>>();

/**
 * Brings every linked folder in step with its phone folder. Folders synced in
 * the last `maxAge` ms are skipped (the app re-checks whenever it returns).
 */
export async function syncLinkedFolders({ maxAge = 15_000 }: { maxAge?: number } = {}): Promise<void> {
  if (!canLinkFolders()) return;
  for (const source of allLinked()) {
    if (Date.now() - (lastSync.get(source.path) ?? 0) < maxAge) continue;
    try {
      await syncLinkedFolder(source.path);
    } catch {
      // Permission withdrawn, or the folder was deleted on the phone: the copy stays as it was.
    }
  }
}

function allLinked(): SourceRow[] {
  return allSources().filter((s) => s.kind === 'linked');
}

/** Syncs one linked folder now. */
export function syncLinkedFolder(folder: string): Promise<SyncReport> {
  const inFlight = running.get(folder);
  if (inFlight) return inFlight;
  const job = runSync(folder).finally(() => running.delete(folder));
  running.set(folder, job);
  return job;
}

async function runSync(folder: string): Promise<SyncReport> {
  const source = getSource(folder);
  if (!source || source.kind !== 'linked') throw new Error('This folder isn’t linked to a phone folder.');
  const { uri } = linkedSpec(source);
  const root = new Directory(uri);

  const current: SourceFiles = {};
  const handles = new Map<string, File>();
  let skipped = 0;
  const walk = async (dir: Directory, prefix: string, depth: number) => {
    if (depth > MAX_DEPTH) return;
    let entries: (Directory | File)[];
    try {
      entries = dir.list();
    } catch (err) {
      if (depth === 0) {
        throw new Error('Seamark can no longer open the linked folder on your phone. It may have been moved or deleted; link it again.', {
          cause: err,
        });
      }
      return;
    }
    for (const entry of entries) {
      const name = entry.name;
      // .obsidian, .git, .trash and friends are an app's own files, not documents.
      if (!name || isHiddenName(name) || name === 'node_modules') continue;
      const rel = prefix ? `${prefix}/${cleanFileName(name)}` : cleanFileName(name);
      if (entry instanceof Directory) await walk(entry, rel, depth + 1);
      else if (isImportable(name)) {
        let size = 0;
        let mtime = 0;
        try {
          const info = entry.info();
          size = info.size ?? 0;
          mtime = info.modificationTime ?? 0;
        } catch {
          // unknown: compared as changed next time
        }
        current[rel] = { size, mtime, uri: entry.uri };
        handles.set(rel, entry);
      } else skipped++;
    }
    await pause();
  };
  await walk(root, '', 0);

  const plan = planMirror(source.files, current, (rel) => fileAt(`${folder}/${rel}`).exists);
  let failed = 0;
  for (const rel of [...plan.add, ...plan.change]) {
    try {
      await copyIntoLibrary(handles.get(rel)!, `${folder}/${rel}`);
    } catch {
      failed++;
      delete current[rel];
    }
  }
  const removed: string[] = [];
  for (const rel of plan.remove) {
    try {
      const file = fileAt(`${folder}/${rel}`);
      if (file.exists) file.delete();
      removed.push(`${folder}/${rel}`);
    } catch {
      failed++;
    }
  }
  // Out of the index; highlights stay in case the document comes back (renamed back, restored).
  deleteDocs(removed.filter(isDocName));

  const now = Date.now();
  const changed = plan.add.length + plan.change.length + removed.length > 0;
  saveSource({ ...source, files: current, checkedAt: now, updatedAt: changed ? now : source.updatedAt });
  lastSync.set(folder, now);
  return {
    added: plan.add.length,
    changed: plan.change.length,
    removed: removed.length,
    failed,
    skipped,
    docs: Object.keys(current)
      .filter(isDocName)
      .map((rel) => `${folder}/${rel}`),
  };
}

/**
 * Before one document is changed here: takes over a change made to it on the
 * phone since the last sync, so writing back can't undo that. Returns whether
 * the library's copy changed.
 */
export async function pullFromPhone(path: string): Promise<boolean> {
  const folder = linkedSourceOf(path)?.path;
  if (!folder || folder === path) return false;
  await running.get(folder)?.catch(() => null);
  const source = getSource(folder);
  const rel = path.slice(folder.length + 1);
  const stamp = source?.files[rel];
  if (!source || !stamp?.uri) return false;
  try {
    const original = new File(stamp.uri);
    if (!original.exists) return false;
    const info = original.info();
    const size = info.size ?? 0;
    const mtime = info.modificationTime ?? 0;
    if (size === stamp.size && mtime === stamp.mtime) return false;
    await copyIntoLibrary(original, path);
    saveSource({ ...source, files: { ...source.files, [rel]: { size, mtime, uri: stamp.uri } } });
    return true;
  } catch {
    // Can't be read right now: the copy here is the best there is.
    return false;
  }
}

/** Stops syncing `folder`: its copy stays in the library as an ordinary folder. */
export function unlinkFolder(folder: string) {
  deleteSourcesUnder(folder);
  lastSync.delete(folder);
}

/** A generic type keeps a storage provider from adding an extension of its own ("note.md.txt"). */
const GENERIC = 'application/octet-stream';

/**
 * Replaces a phone-folder document's contents. A plain write opens the
 * document in Android's "w" mode, which some storage providers don't
 * truncate: a shorter text would keep the end of the old one. So: a
 * truncating write ("wt") first; failing that, a plain write when no old
 * byte can survive it; and otherwise a fresh copy swapped in for the old one.
 */
function overwrite(target: File, folderOnPhone: () => Directory, name: string, text: string): File {
  const bytes = strToU8(text);
  try {
    const handle = target.open(FileMode.Truncate);
    try {
      handle.writeBytesSync(bytes);
    } finally {
      handle.close();
    }
    return target;
  } catch {
    // no truncating writes here; below
  }
  let oldSize = 0;
  try {
    oldSize = target.info().size ?? 0;
  } catch {
    // unknown: assume the worst
    oldSize = Number.MAX_SAFE_INTEGER;
  }
  if (bytes.length >= oldSize) {
    target.writeSync(bytes);
    return target;
  }
  // Written in full beside it before the old one goes, so the words are never only in memory.
  const folder = folderOnPhone();
  const draft = folder.createFile(`.${name}.seamark-saving`, GENERIC);
  draft.writeSync(bytes);
  target.delete();
  const fresh = folder.createFile(name, GENERIC);
  fresh.writeSync(bytes);
  try {
    draft.delete();
  } catch {
    // a hidden leftover; harmless
  }
  return fresh;
}

/**
 * Saves a document edited (or created) in Seamark back to its linked phone
 * folder. Returns false when the document isn't in a linked folder.
 */
export async function writeBackLinked(path: string, text: string): Promise<boolean> {
  const source = linkedSourceOf(path);
  if (!source || source.path === path) return false;
  const rel = path.slice(source.path.length + 1);
  const stamp = source.files[rel];
  const parts = rel.split('/');
  const name = parts.pop()!;
  // The document's folder on the phone, created on the way if it is new.
  const folderOnPhone = (): Directory => {
    let dir = new Directory(linkedSpec(source).uri);
    for (const part of parts) {
      const child = dir.list().find((e): e is Directory => e instanceof Directory && cleanFileName(e.name) === part);
      dir = child ?? dir.createDirectory(part);
    }
    return dir;
  };

  const existing = stamp?.uri ? new File(stamp.uri) : null;
  let target: File;
  if (existing?.exists) target = overwrite(existing, folderOnPhone, name, text);
  else {
    target = folderOnPhone().createFile(name, GENERIC);
    target.writeSync(text);
  }
  let size = 0;
  let mtime = 0;
  try {
    const info = target.info();
    size = info.size ?? 0;
    mtime = info.modificationTime ?? 0;
  } catch {
    // compared as changed at the next sync, which copies it back unchanged
  }
  saveSource({ ...source, files: { ...source.files, [rel]: { size, mtime, uri: target.uri } } });
  return true;
}
