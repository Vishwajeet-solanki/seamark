import { unzipSync } from 'fflate';

import { BACKUP_FILE } from '@/shared/backup';
import { hashBytes } from '@/shared/hash';
import { childPath } from '@/shared/library-rules';
import { basename, isDocName, safeRelativePath } from '@/shared/paths';
import { planZipImport } from '@/shared/zip-plan';

import { findManifest, restoreBackup } from '../export';
import { freeChildName } from '../library-fs';
import { dirAt } from '../storage';
import { ImportError, isImportable, writeLibraryFile, type ImportResult } from './common';

const MAX_ENTRY = 20 * 1024 * 1024;
const MAX_TOTAL = 300 * 1024 * 1024;

export interface UnzipOptions {
  /** The folder the archive's folder goes into ("" = the top of the library). */
  into: string;
  /** The archive's name without .zip (the folder name when the archive has no single wrapper folder). */
  archiveName: string;
  /** Name the new folder after the archive's own wrapper folder when it has one (user archives). */
  keepWrapperName?: boolean;
  /** Only keep entries under this folder of the archive (after its wrapper). */
  subdir?: string | null;
  /** A Seamark backup is restored rather than added as a folder (false for downloads). */
  allowRestore?: boolean;
}

/**
 * The archive's entries Seamark keeps (documents, images, a backup's manifest), by safe path.
 * `tooBig` lists the ones it would have kept but left packed, over the size limits.
 */
export function readZipEntries(bytes: Uint8Array): { entries: Map<string, Uint8Array>; skipped: number; tooBig: string[] } {
  let skipped = 0;
  let total = 0;
  const tooBig: string[] = [];
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(bytes, {
      filter(file) {
        if (file.name.endsWith('/')) return false;
        const safe = safeRelativePath(file.name);
        const wanted = !!safe && (isImportable(safe) || basename(safe) === BACKUP_FILE);
        const keep = wanted && file.originalSize <= MAX_ENTRY && total + file.originalSize <= MAX_TOTAL;
        if (keep) total += file.originalSize;
        else {
          skipped++;
          if (wanted && safe) tooBig.push(safe);
        }
        return keep;
      },
    });
  } catch {
    throw new ImportError('This file is not a ZIP archive Seamark can read.');
  }
  const entries = new Map<string, Uint8Array>();
  for (const [name, data] of Object.entries(raw)) {
    const safe = safeRelativePath(name);
    if (safe) entries.set(safe, data);
  }
  return { entries, skipped, tooBig };
}

/**
 * Unpacks the documents and images of a zip archive into a new folder,
 * keeping the archive's nested folders exactly as they are. Everything else
 * (code, binaries, dotfiles, __MACOSX) is skipped, and every entry path is
 * checked so nothing can be written outside the new folder.
 *
 * A whole-library backup made by Seamark is restored instead (see export.ts).
 */
export function importZipBytes(
  bytes: Uint8Array,
  { into, archiveName, keepWrapperName = true, subdir, allowRestore = true }: UnzipOptions,
): ImportResult {
  const { entries, skipped } = readZipEntries(bytes);

  const manifest = allowRestore ? findManifest(entries.keys()) : null;
  if (manifest) {
    const result = restoreBackup(entries, manifest);
    if (!result.docs.length) throw new ImportError('This backup has no documents in it.');
    return { ...result, skipped: result.skipped + skipped };
  }

  const files = new Map([...entries].filter(([path]) => basename(path) !== BACKUP_FILE));
  const plan = planZipImport([...files.keys()], { archiveName, keepWrapperName, subdir });
  if (!plan.docCount) {
    throw new ImportError(subdir ? `No Markdown documents in “${subdir}”.` : 'No Markdown documents in this archive.');
  }

  const folder = childPath(into, freeChildName(into, plan.folderName));
  const docs: string[] = [];
  const fingerprints: Record<string, string> = {};
  try {
    for (const { entry, path } of plan.files) {
      const data = files.get(entry)!;
      writeLibraryFile(`${folder}/${path}`, data);
      fingerprints[path] = hashBytes(data);
      if (isDocName(path)) docs.push(`${folder}/${path}`);
    }
  } catch (err) {
    // Out of space, or an archive that contradicts itself: don't leave half of it behind.
    const made = dirAt(folder);
    if (made.exists) made.delete();
    throw err;
  }
  return { docs, folder, skipped, fingerprints };
}

/**
 * The comment of a zip archive (GitHub puts the commit the archive was made
 * from there), read from the end-of-central-directory record. Null if none.
 */
export function zipComment(bytes: Uint8Array): string | null {
  const min = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= min; i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      const length = bytes[i + 20]! | (bytes[i + 21]! << 8);
      if (i + 22 + length > bytes.length) return null;
      let out = '';
      for (let j = i + 22; j < i + 22 + length; j++) out += String.fromCharCode(bytes[j]!);
      return out.trim() || null;
    }
  }
  return null;
}
