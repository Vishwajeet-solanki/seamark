import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { isHiddenName, utf8Length } from '@/shared/paths';

/**
 * Where Seamark keeps things.
 *
 * The library is iOS's Documents folder itself, so it appears in the Files app
 * as "On My iPhone › Seamark" and documents can be dropped straight in. On
 * Android it is a private folder (documents come in through the importers).
 *
 * App data (the database) lives outside the library, in Application Support on
 * iOS, so the Files app never shows it and library scans never see it.
 */

let root: Directory | null = null;
let data: Directory | null = null;

function ensure(dir: Directory): Directory {
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function libraryRoot(): Directory {
  root ??= ensure(Platform.OS === 'ios' ? Paths.document : new Directory(Paths.document, 'library'));
  return root;
}

export function appDataDir(): Directory {
  data ??= ensure(
    Platform.OS === 'ios'
      ? new Directory(Paths.cache.parentDirectory, 'Application Support', 'Seamark')
      : new Directory(Paths.document, '.seamark'),
  );
  return data;
}

/** A plain file-system path for APIs (like SQLite) that want one rather than a file:// URI. */
export function plainPath(dir: Directory | File): string {
  const uri = dir.uri.replace(/^file:\/\//, '');
  try {
    return decodeURIComponent(uri).replace(/\/+$/, '');
  } catch {
    return uri.replace(/\/+$/, '');
  }
}

function segments(path: string): string[] {
  return path.split('/').filter(Boolean);
}

export function fileAt(path: string): File {
  return new File(libraryRoot(), ...segments(path));
}

export function dirAt(path: string): Directory {
  const parts = segments(path);
  return parts.length ? new Directory(libraryRoot(), ...parts) : libraryRoot();
}

/**
 * The name of something in the library. iOS stores accents apart from their
 * letters ("e" + "´", Korean syllables in pieces) and lists them that way,
 * though it finds a file by either form. Reading every name composed, as
 * people type them, gives a document one path whether it was just renamed or
 * found by a scan. Android keeps names as they were written, so they are left
 * alone there.
 */
export function nameOf(entry: Directory | File): string {
  return Platform.OS === 'ios' ? entry.name.normalize('NFC') : entry.name;
}

/** The database folder older builds left at the top of the library. (Someone's own folder may be called "SQLite" too.) */
export function isOldDatabaseFolder(path: string, dir: Directory): boolean {
  if (path !== 'SQLite') return false;
  try {
    return dir.list().some((e) => /\.db(-wal|-shm|-journal)?$/.test(e.name));
  } catch {
    return false;
  }
}

// A phone opens paths up to a length (1024 bytes on iOS, 4096 on Android), and
// iOS counts accents and Korean syllables in the longer form it stores. It
// does let a folder be renamed or moved so that what is inside goes over, and
// then nobody can open that: refuse before touching anything.
export function assertPathFits(path: string) {
  const full = `${plainPath(libraryRoot())}/${path}`;
  const bytes = Platform.OS === 'ios' ? utf8Length(full.normalize('NFD')) : utf8Length(full);
  if (bytes > (Platform.OS === 'ios' ? 1024 : 4096) - 32) {
    throw new Error('That is too long for your phone. Use a shorter name, or fewer folders inside one another.');
  }
}

export interface WalkEntry {
  path: string;
  file: File;
}

/**
 * Every file under `dir` (relative to the library root), skipping hidden
 * folders (.git, .seamark) and, on iOS, the system "Inbox" folder's
 * bookkeeping. `accept` filters by name.
 */
export function walkFiles(accept: (name: string) => boolean, dir: Directory = libraryRoot(), prefix = ''): WalkEntry[] {
  const out: WalkEntry[] = [];
  let entries: (Directory | File)[];
  try {
    entries = dir.list();
  } catch {
    return out;
  }
  for (const entry of entries) {
    const name = nameOf(entry);
    if (!name || isHiddenName(name)) continue;
    const path = prefix ? `${prefix}/${name}` : name;
    if (entry instanceof Directory) {
      if (isOldDatabaseFolder(path, entry)) continue;
      out.push(...walkFiles(accept, entry, path));
    } else if (accept(name)) {
      out.push({ path, file: entry });
    }
  }
  return out;
}
