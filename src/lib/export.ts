import { Directory, File, Paths } from 'expo-file-system';
import { strFromU8, strToU8, zipSync, type Zippable } from 'fflate';

import { BACKUP_FILE, backupName, makeManifest, parseManifest, remapRecords } from '@/shared/backup';
import { hashBytes } from '@/shared/hash';
import { childPath, UNCLASSIFIED } from '@/shared/library-rules';
import { basename, dirname, isDocName, isImageName, safeFileName, safeRelativePath, topFolder } from '@/shared/paths';

import { backupRecords, restoreRecords } from './db';
import { writeLibraryFile, type ImportResult } from './import/common';
import { allFolders, ensureFolder, freeChildName } from './library-fs';
import { dirAt, fileAt, walkFiles } from './storage';

/**
 * Taking documents out of Seamark, and bringing a backup back in.
 *
 * A folder exports as a ZIP holding that folder, exactly as it is in the
 * library. The whole library exports as a backup: every folder, plus
 * seamark-backup.json with favourites, reading positions, highlights and
 * notes. Importing that backup (the normal ZIP import) restores all of it.
 */

const MAX_EXPORT = 250 * 1024 * 1024;

export interface ExportedArchive {
  file: File;
  /** The archive's file name ("Courses.zip"). */
  name: string;
  documents: number;
  files: number;
  /** Whether it is a whole-library backup (with the database records). */
  backup: boolean;
}

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// Folders with nothing in them, which a ZIP of files would leave out.
function emptyFolders(): string[] {
  return allFolders().flatMap(({ path }) => (dirAt(path).list().length ? [] : [path]));
}

function exportsFolder(): Directory {
  const dir = new Directory(Paths.cache, 'exports');
  // Only the latest export is kept: they can be large, and they've been handed on.
  if (dir.exists) dir.delete();
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** Packs a folder ("" = the whole library, as a backup) into a ZIP in the cache. */
export async function exportArchive(folder: string): Promise<ExportedArchive> {
  const backup = !folder;
  const wrapper = backup ? backupName() : safeFileName(basename(folder), 'Folder');
  const entries = walkFiles(() => true, dirAt(folder));
  if (!entries.length) throw new Error(backup ? 'The library is empty.' : 'This folder is empty.');

  const zippable: Zippable = {};
  let total = 0;
  let documents = 0;
  for (let i = 0; i < entries.length; i++) {
    const { path, file } = entries[i]!;
    const bytes = await file.bytes();
    total += bytes.length;
    if (total > MAX_EXPORT) throw new Error('That is more than 250 MB: export its folders one at a time.');
    // Images are compressed already; text shrinks a lot.
    zippable[`${wrapper}/${path}`] = [bytes, { level: isImageName(path) ? 0 : 6 }];
    if (isDocName(path)) documents++;
    if (i % 25 === 24) await pause();
  }
  if (backup) {
    const manifest = makeManifest(backupRecords(), documents, emptyFolders());
    zippable[`${wrapper}/${BACKUP_FILE}`] = strToU8(JSON.stringify(manifest));
  }

  const bytes = zipSync(zippable);
  const name = `${wrapper}.zip`;
  const file = new File(exportsFolder(), name);
  file.create();
  file.writeSync(bytes);
  return { file, name, documents, files: entries.length, backup };
}

/**
 * Saves the archive into a folder the user picks (Downloads, a memory card,
 * a cloud drive's folder). Returns the folder's name, or null if cancelled.
 */
export async function saveArchiveToFolder(archive: ExportedArchive): Promise<string | null> {
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch (err) {
    if (/cancel/i.test(String((err as Error)?.message ?? err))) return null;
    throw err;
  }
  if (!dir) return null;
  const target = dir.createFile(archive.name, 'application/zip');
  target.writeSync(await archive.file.bytes());
  return dir.name || 'the folder';
}

/** Where a backup's manifest sits among an archive's entries (at its top, or inside its one folder). */
export function findManifest(paths: Iterable<string>): string | null {
  for (const path of paths) {
    if (basename(path) !== BACKUP_FILE) continue;
    if (path === BACKUP_FILE || !dirname(path).includes('/')) return path;
  }
  return null;
}

/**
 * Restores a backup's files at the top of the library, keeping their folders.
 * A folder whose name is taken arrives under a new name ("Courses 2");
 * Unclassified merges into Unclassified. Then favourites, positions,
 * highlights and import sources follow the files to wherever they landed.
 */
export function restoreBackup(entries: Map<string, Uint8Array>, manifestPath: string): ImportResult {
  const manifest = parseManifest(strFromU8(entries.get(manifestPath)!));
  const root = dirname(manifestPath);
  const strip = root ? `${root}/` : '';

  const topNames = new Map<string, string>();
  // Unclassified merges; any other folder that is already here arrives beside it.
  const homeOf = (top: string): string => {
    let mapped = topNames.get(top);
    if (mapped === undefined) {
      mapped = top === UNCLASSIFIED ? UNCLASSIFIED : freeChildName('', top);
      topNames.set(top, mapped);
      ensureFolder(mapped);
    }
    return mapped;
  };
  const landed = new Map<string, string>();
  const docs: string[] = [];
  let skipped = 0;

  for (const [entry, bytes] of entries) {
    if (entry === manifestPath) continue;
    if (strip && !entry.startsWith(strip)) {
      skipped++;
      continue;
    }
    const rel = entry.slice(strip.length);
    const top = topFolder(rel);
    let target: string;
    if (!top) {
      // A loose document at the top of the backup: Unclassified, as everywhere else.
      target = childPath(UNCLASSIFIED, rel);
    } else {
      target = `${homeOf(top)}${rel.slice(top.length)}`;
    }
    const existing = fileAt(target);
    if (existing.exists) {
      // The same document restored twice is not a new document.
      if (hashBytes(existing.bytesSync()) === hashBytes(bytes)) {
        landed.set(rel, target);
        continue;
      }
      target = childPath(dirname(target), freeChildName(dirname(target), basename(target)));
    }
    writeLibraryFile(target, bytes);
    landed.set(rel, target);
    if (isDocName(target)) docs.push(target);
  }

  if (manifest) {
    for (const folder of manifest.folders) {
      const safe = safeRelativePath(folder);
      if (!safe) continue;
      const top = topFolder(safe) || safe;
      ensureFolder(`${homeOf(top)}${safe.slice(top.length)}`);
    }
    const folderMap = (recorded: string): string | null => {
      const path = safeRelativePath(recorded) ?? recorded;
      const direct = landed.get(path);
      if (direct) return direct;
      // Sources fill folders: follow the folder's top-level rename.
      const top = topFolder(path) || path;
      const mapped = topNames.get(top);
      return mapped !== undefined ? `${mapped}${path.slice(top.length)}` : null;
    };
    restoreRecords(remapRecords(manifest, folderMap));
  }
  return { docs, folder: null, skipped, restored: true };
}
