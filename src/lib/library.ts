import { Directory, type File } from 'expo-file-system';

import { childPath, UNCLASSIFIED } from '@/shared/library-rules';
import type { LinkContext } from '@/shared/links';
import { bookSequence, compareBookOrder, isOverviewName, neighbours, numberBadge, prettifyName } from '@/shared/order';
import { basename, isDocName, isHiddenName, topFolder } from '@/shared/paths';
import type { DocNav } from '@/shared/reader-types';

import {
  allDocs,
  allSources,
  docsInBook,
  docsUnder,
  progressByPath,
  recentDocs,
  type DocRow,
  type RecentDoc,
  type SourceKind,
} from './db';
import { dirAt, isOldDatabaseFolder, nameOf } from './storage';

/*
 * Reading the library during render
 * ---------------------------------
 * The React Compiler memoises what a component computes by the values the
 * computation uses, and assumes calls are pure. Reads from this module (and
 * from the database) are not: files and the index change underneath them.
 * Screens therefore pass the library's change counter (`useLibrary`'s
 * `version`) *as an argument* to the function that reads, e.g.
 *
 *   const data = useMemo(() => readFolderScreen(path, version), [path, version]);
 *
 * Never "touch" it instead (`void version;` inside the memo): the compiler
 * removes that as dead code, and the screen then never re-reads until the app
 * restarts. tests/compiler-deps.test.ts checks the screens for both.
 */

const THREE_DAYS = 3 * 86_400_000;

/** Recently opened documents still being read (finished ones linger for three days). */
export function continueReading(limit = 8): RecentDoc[] {
  const now = Date.now();
  return recentDocs(limit).filter((d) => !d.finished || now - d.openedAt < THREE_DAYS);
}

/** What a folder screen lists: its sub-folders and documents, in book order. */
export interface FolderEntry {
  kind: 'folder';
  path: string;
  name: string;
  title: string;
  description: string;
  badge: string | null;
  docCount: number;
  /** Share of the folder's documents read to the end, 0–1. */
  progress: number;
  /** Where the folder comes from: a GitHub repository, or a linked phone folder. */
  origin: SourceKind | null;
}

export interface DocEntry {
  kind: 'doc';
  path: string;
  name: string;
  title: string;
  description: string;
  badge: string | null;
  minutes: number;
  diagrams: number;
  /** How far it has been read, 0–1 (1 = finished). */
  progress: number;
}

export type LibraryEntry = FolderEntry | DocEntry;

export function docEntry(doc: DocRow, progress: Map<string, number>): DocEntry {
  return {
    kind: 'doc',
    path: doc.path,
    name: doc.name,
    title: doc.title,
    description: doc.description,
    badge: numberBadge(doc.name),
    minutes: doc.minutes,
    diagrams: doc.diagrams,
    progress: progress.get(doc.path) ?? 0,
  };
}

/** The overview of a folder: its README/index, else its only un-numbered document (course.md, module.md…). */
function overviewOf(direct: DocRow[]): DocRow | null {
  const covers = direct.filter((d) => isOverviewName(d.name));
  if (!covers.length) return null;
  const sorted = [...covers].sort((a, b) =>
    compareBookOrder({ name: a.name, isDirectory: false }, { name: b.name, isDirectory: false }),
  );
  const first = sorted[0]!;
  return /^(readme|index|_index|home)\./i.test(first.name) || covers.length === 1 ? first : null;
}

/**
 * A folder's contents, read from the file system (so new and empty folders
 * show at once) and dressed with what the index knows: titles, descriptions,
 * reading progress, document counts.
 */
export function listFolder(folder: string): LibraryEntry[] {
  let children: (Directory | File)[] = [];
  try {
    children = dirAt(folder).list();
  } catch {
    children = [];
  }

  const docs = docsUnder(folder);
  const progress = progressByPath();
  const origins = new Map(allSources().map((s) => [s.path, s.kind]));
  const direct = new Map<string, DocRow>();
  const below = new Map<string, DocRow[]>();
  const offset = folder ? folder.length + 1 : 0;
  for (const doc of docs) {
    const rest = doc.path.slice(offset);
    const slash = rest.indexOf('/');
    if (slash < 0) direct.set(doc.path, doc);
    else {
      const name = rest.slice(0, slash);
      const list = below.get(name);
      if (list) list.push(doc);
      else below.set(name, [doc]);
    }
  }

  const entries: LibraryEntry[] = [];
  for (const child of children) {
    const name = nameOf(child);
    if (!name || isHiddenName(name)) continue;
    const path = childPath(folder, name);
    if (child instanceof Directory) {
      if (isOldDatabaseFolder(path, child)) continue;
      const list = below.get(name) ?? [];
      if (!folder && name === UNCLASSIFIED && list.length === 0 && isEmptyFolder(child)) continue;
      const overview = overviewOf(list.filter((d) => d.folder === path));
      const finished = list.filter((d) => (progress.get(d.path) ?? 0) >= 0.98).length;
      entries.push({
        kind: 'folder',
        path,
        name,
        title: overview?.title ?? prettifyName(name, true),
        description: overview?.description ?? '',
        badge: numberBadge(name),
        docCount: list.length,
        progress: list.length ? finished / list.length : 0,
        origin: origins.get(path) ?? null,
      });
    } else if (isDocName(name)) {
      const row = direct.get(path);
      entries.push(row ? docEntry(row, progress) : provisionalEntry(path, name));
    }
  }

  return entries.sort((a, b) => {
    // Unclassified is the catch-all: it always comes last at the top level.
    if (!folder && (a.name === UNCLASSIFIED) !== (b.name === UNCLASSIFIED)) return a.name === UNCLASSIFIED ? 1 : -1;
    return compareBookOrder({ name: a.name, isDirectory: a.kind === 'folder' }, { name: b.name, isDirectory: b.kind === 'folder' });
  });
}

function isEmptyFolder(dir: Directory): boolean {
  try {
    return dir.list().every((e) => isHiddenName(e.name));
  } catch {
    return true;
  }
}

/** A document the indexer has not reached yet: listed by its file name until it has. */
function provisionalEntry(path: string, name: string): DocEntry {
  return {
    kind: 'doc',
    path,
    name,
    title: prettifyName(name, false),
    description: '',
    badge: numberBadge(name),
    minutes: 0,
    diagrams: 0,
    progress: 0,
  };
}

/** The folder's own title, for its screen header. */
export function folderTitle(folder: string): string {
  if (!folder) return 'Library';
  const parent = folder.includes('/') ? folder.slice(0, folder.lastIndexOf('/')) : '';
  const entry = listFolder(parent).find((e) => e.kind === 'folder' && e.path === folder);
  return entry?.title ?? prettifyName(basename(folder), true);
}

/** Previous / next document in the document's book (its top-level folder). */
export function bookNav(path: string): DocNav {
  const book = topFolder(path);
  if (!book) return {};
  const docs = docsInBook(book);
  const titles = new Map(docs.map((d) => [d.path, d.title]));
  const { prev, next } = neighbours(bookSequence(docs.map((d) => d.path)), path);
  return {
    prev: prev ? { path: prev, title: titles.get(prev) ?? basename(prev) } : null,
    next: next ? { path: next, title: titles.get(next) ?? basename(next) } : null,
  };
}

/** What link resolution needs to know about the library. */
export function linkContext(): LinkContext {
  const docs = allDocs();
  const paths = new Set(docs.map((d) => d.path));
  return {
    exists: (path) => paths.has(path),
    docs: () => docs.map((d) => ({ path: d.path, slug: d.slug })),
  };
}
