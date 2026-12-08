import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { isHiddenName } from '@/shared/paths';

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
    const name = entry.name;
    if (!name || isHiddenName(name)) continue;
    const path = prefix ? `${prefix}/${name}` : name;
    if (entry instanceof Directory) {
      if (!prefix && name === 'SQLite') continue; // a database folder left by older builds
      out.push(...walkFiles(accept, entry, path));
    } else if (accept(name)) {
      out.push({ path, file: entry });
    }
  }
  return out;
}
