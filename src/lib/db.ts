import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

import { isHighlightColor, type Highlight, type HighlightColor, type TextQuote } from '@/shared/annotations';
import type { BackupRecords } from '@/shared/backup';
import { highlightCardId, type StudyCard } from '@/shared/cards';
import { ftsQuery, hasCjk, joinCjk, separateCjk } from '@/shared/cjk';
import type { Draft } from '@/shared/drafts';
import type { DocMeta, HeadingMeta } from '@/shared/md-meta';
import type { ProgressInfo } from '@/shared/reader-types';
import type { Review, StudyDay } from '@/shared/study';
import type { SourceFiles } from '@/shared/sync-plan';
import { countTags, hasTag, tagKey, type TagCount } from '@/shared/tags';

import { appDataDir, plainPath } from './storage';

/**
 * Seamark's database: the library index (with an FTS5 full-text table and the
 * links between documents), reading positions, favourites, highlights and
 * notes, flashcards and how well they are known, unsaved drafts, where
 * imported folders came from, and settings. Opened synchronously on first use
 * so settings can be read before the first frame.
 */

const SCHEMA_VERSION = 4;

// Paths below a folder: from "Notes/" up to, not including, "Notes0" ("0" comes right after "/").
// Not LIKE, which takes "notes" and "Notes" for the same folder; to the file system they are two.
const BELOW = 'path > ? AND path < ?';
const below = (folder: string): [string, string] => [`${folder}/`, `${folder}0`];

let db: SQLiteDatabase | null = null;

export function getDb(): SQLiteDatabase {
  if (db) return db;
  const opened = openDatabaseSync('seamark.db', {}, plainPath(appDataDir()));
  opened.execSync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  migrate(opened);
  if (Platform.OS === 'ios') composePaths(opened);
  db = opened;
  return opened;
}

// Version 4: the full-text table goes by the document's row rather than its
// path, which it had to be read end to end to find: renaming a folder of a
// thousand documents took seconds. Filled again by the next index run.
function createV4(database: SQLiteDatabase) {
  database.execSync(`
    DROP TABLE IF EXISTS docs_fts;
    CREATE VIRTUAL TABLE docs_fts USING fts5(
      title, headings, body,
      tokenize = 'unicode61 remove_diacritics 2',
      prefix = '2 3'
    );
  `);
}

// iOS hands file names back with their accents apart ("e" + "´"), which made a
// renamed document look like another one. Names are now always read composed
// (see `nameOf` in lib/storage); this does the same, once, to what was saved
// before. The index itself is simply read again.
function composePaths(database: SQLiteDatabase) {
  if (database.getFirstSync("SELECT value FROM kv WHERE key = 'composedPaths'")) return;
  database.withTransactionSync(() => {
    for (const table of ['reading_state', 'favorites', 'highlights', 'sources', 'reviews', 'drafts']) {
      for (const { path } of database.getAllSync<{ path: string }>(`SELECT DISTINCT path FROM ${table}`)) {
        const composed = path.normalize('NFC');
        if (composed !== path) database.runSync(`UPDATE OR REPLACE ${table} SET path = ? WHERE path = ?`, composed, path);
      }
    }
    for (const { path, files } of database.getAllSync<{ path: string; files: string }>('SELECT path, files FROM sources')) {
      const composed = files.normalize('NFC');
      if (composed !== files) database.runSync('UPDATE sources SET files = ? WHERE path = ?', composed, path);
    }
    database.runSync("INSERT OR REPLACE INTO kv (key, value) VALUES ('composedPaths', 'true')");
  });
}

function migrate(database: SQLiteDatabase) {
  const row = database.getFirstSync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  if (version >= SCHEMA_VERSION) return;
  database.withTransactionSync(() => {
    if (version < 1) createV1(database);
    if (version < 2) createV2(database);
    if (version < 3) createV3(database);
    if (version < 4) createV4(database);
    database.execSync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  });
}

/**
 * Version 3: unsaved drafts, and studying. `cards` is part of the index (the
 * questions found in each document, replaced whenever it is read again);
 * `reviews` is the reader's own record and outlives it.
 */
function createV3(database: SQLiteDatabase) {
  database.execSync(`
    CREATE TABLE IF NOT EXISTS drafts (
      path TEXT PRIMARY KEY NOT NULL,
      text TEXT NOT NULL,
      base TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cards (
      path TEXT NOT NULL,
      id TEXT NOT NULL,
      position INTEGER NOT NULL,
      front TEXT NOT NULL,
      back TEXT NOT NULL,
      section TEXT,
      PRIMARY KEY (path, id)
    );
    CREATE TABLE IF NOT EXISTS reviews (
      path TEXT NOT NULL,
      card TEXT NOT NULL,
      due INTEGER NOT NULL,
      stability REAL NOT NULL,
      difficulty REAL NOT NULL,
      reps INTEGER NOT NULL,
      lapses INTEGER NOT NULL,
      last INTEGER NOT NULL,
      introduced INTEGER NOT NULL,
      suspended INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (path, card)
    );
    CREATE TABLE IF NOT EXISTS study_days (
      day INTEGER PRIMARY KEY NOT NULL,
      answered INTEGER NOT NULL DEFAULT 0,
      recalled INTEGER NOT NULL DEFAULT 0,
      introduced INTEGER NOT NULL DEFAULT 0
    );
  `);
}

/** Version 2: highlights and notes, import sources, and links between documents. */
function createV2(database: SQLiteDatabase) {
  database.execSync(`
    CREATE TABLE IF NOT EXISTS highlights (
      id TEXT PRIMARY KEY NOT NULL,
      path TEXT NOT NULL,
      exact TEXT NOT NULL,
      prefix TEXT NOT NULL,
      suffix TEXT NOT NULL,
      start INTEGER NOT NULL,
      color TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS highlights_path ON highlights(path);
    CREATE TABLE IF NOT EXISTS sources (
      path TEXT PRIMARY KEY NOT NULL,
      kind TEXT NOT NULL,
      spec TEXT NOT NULL,
      revision TEXT,
      files TEXT NOT NULL DEFAULT '{}',
      added_at INTEGER NOT NULL,
      checked_at INTEGER,
      updated_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS links (
      from_path TEXT NOT NULL,
      target TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS links_target ON links(target);
    CREATE INDEX IF NOT EXISTS links_from ON links(from_path);
  `);
}

/** Version 1: the index, reading positions, favourites and settings. */
function createV1(database: SQLiteDatabase) {
  database.execSync(`
      CREATE TABLE IF NOT EXISTS docs (
        path TEXT PRIMARY KEY NOT NULL,
        folder TEXT NOT NULL,
        book TEXT NOT NULL,
        name TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        tags TEXT NOT NULL,
        slug TEXT,
        date TEXT,
        headings TEXT NOT NULL,
        words INTEGER NOT NULL,
        minutes INTEGER NOT NULL,
        diagrams INTEGER NOT NULL,
        size INTEGER NOT NULL,
        mtime REAL NOT NULL,
        indexed_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS docs_folder ON docs(folder);
      CREATE INDEX IF NOT EXISTS docs_book ON docs(book);
      CREATE VIRTUAL TABLE IF NOT EXISTS docs_fts USING fts5(
        path UNINDEXED, title, headings, body,
        tokenize = 'unicode61 remove_diacritics 2',
        prefix = '2 3'
      );
      CREATE TABLE IF NOT EXISTS reading_state (
        path TEXT PRIMARY KEY NOT NULL,
        fraction REAL NOT NULL DEFAULT 0,
        heading_id TEXT,
        scroll_offset REAL NOT NULL DEFAULT 0,
        opened_at INTEGER NOT NULL,
        finished INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS favorites (
        path TEXT PRIMARY KEY NOT NULL,
        added_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS kv (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `);
}

// ── documents ───────────────────────────────────────────────────────────

export interface DocRow {
  path: string;
  folder: string;
  book: string;
  name: string;
  title: string;
  description: string;
  tags: string[];
  slug: string | null;
  date: string | null;
  headings: HeadingMeta[];
  words: number;
  minutes: number;
  diagrams: number;
  size: number;
  mtime: number;
}

interface RawDocRow extends Omit<DocRow, 'tags' | 'headings'> {
  tags: string;
  headings: string;
}

function parseJson<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

function toDoc(row: RawDocRow): DocRow {
  return { ...row, tags: parseJson(row.tags, []), headings: parseJson(row.headings, []) };
}

const DOC_COLUMNS =
  'path, folder, book, name, title, description, tags, slug, date, headings, words, minutes, diagrams, size, mtime';

export function getDoc(path: string): DocRow | null {
  const row = getDb().getFirstSync<RawDocRow>(`SELECT ${DOC_COLUMNS} FROM docs WHERE path = ?`, path);
  return row ? toDoc(row) : null;
}

export function allDocs(): DocRow[] {
  return getDb().getAllSync<RawDocRow>(`SELECT ${DOC_COLUMNS} FROM docs`).map(toDoc);
}

/** Documents directly in `folder` or anywhere below it ("" is the whole library). */
export function docsUnder(folder: string): DocRow[] {
  if (!folder) return allDocs();
  return getDb()
    .getAllSync<RawDocRow>(`SELECT ${DOC_COLUMNS} FROM docs WHERE ${BELOW}`, ...below(folder))
    .map(toDoc);
}

/** Every document's title, by path (much lighter than whole rows). */
export function docTitles(): Map<string, string> {
  const rows = getDb().getAllSync<{ path: string; title: string }>('SELECT path, title FROM docs');
  return new Map(rows.map((r) => [r.path, r.title]));
}

export function docsInBook(book: string): DocRow[] {
  return getDb().getAllSync<RawDocRow>(`SELECT ${DOC_COLUMNS} FROM docs WHERE book = ?`, book).map(toDoc);
}

export function indexedStamps(): Map<string, { size: number; mtime: number }> {
  const rows = getDb().getAllSync<{ path: string; size: number; mtime: number }>('SELECT path, size, mtime FROM docs');
  return new Map(rows.map((r) => [r.path, { size: r.size, mtime: r.mtime }]));
}

export interface IndexedFile {
  path: string;
  folder: string;
  book: string;
  name: string;
  size: number;
  mtime: number;
  meta: DocMeta;
  /** Who the document links to (see shared/doc-links: `wiki:…` and `path:…` keys). */
  links?: string[];
  /** The questions it answers, for studying (see shared/cards). */
  cards?: StudyCard[];
}

export function upsertDocs(files: IndexedFile[]) {
  const database = getDb();
  const now = Date.now();
  database.withTransactionSync(() => {
    for (const f of files) {
      const m = f.meta;
      database.runSync(
        `INSERT INTO docs (${DOC_COLUMNS}, indexed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(path) DO UPDATE SET folder = excluded.folder, book = excluded.book, name = excluded.name,
           title = excluded.title, description = excluded.description, tags = excluded.tags, slug = excluded.slug,
           date = excluded.date, headings = excluded.headings, words = excluded.words, minutes = excluded.minutes,
           diagrams = excluded.diagrams, size = excluded.size, mtime = excluded.mtime, indexed_at = excluded.indexed_at`,
        f.path,
        f.folder,
        f.book,
        f.name,
        m.title,
        m.description,
        JSON.stringify(m.tags),
        m.slug,
        m.date,
        JSON.stringify(m.headings),
        m.words,
        m.minutes,
        m.diagrams,
        f.size,
        f.mtime,
        now,
      );
      const { rowid } = database.getFirstSync<{ rowid: number }>('SELECT rowid FROM docs WHERE path = ?', f.path)!;
      database.runSync('DELETE FROM docs_fts WHERE rowid = ?', rowid);
      database.runSync(
        'INSERT INTO docs_fts (rowid, title, headings, body) VALUES (?, ?, ?, ?)',
        rowid,
        // Chinese and Japanese go in a character at a time, or they could only be found by whole sentences.
        separateCjk(m.title),
        separateCjk(m.headings.map((h) => h.text).join('\n')),
        separateCjk(m.text),
      );
      if (f.cards) {
        database.runSync('DELETE FROM cards WHERE path = ?', f.path);
        f.cards.forEach((card, position) =>
          database.runSync(
            'INSERT OR REPLACE INTO cards (path, id, position, front, back, section) VALUES (?, ?, ?, ?, ?, ?)',
            f.path,
            card.id,
            position,
            card.front,
            card.back,
            card.section,
          ),
        );
      }
      if (f.links) {
        database.runSync('DELETE FROM links WHERE from_path = ?', f.path);
        for (const target of new Set(f.links)) {
          database.runSync('INSERT INTO links (from_path, target) VALUES (?, ?)', f.path, target);
        }
      }
    }
  });
}

export function deleteDocs(paths: string[]) {
  if (!paths.length) return;
  const database = getDb();
  database.withTransactionSync(() => {
    for (const path of paths) {
      database.runSync('DELETE FROM docs_fts WHERE rowid = (SELECT rowid FROM docs WHERE path = ?)', path);
      database.runSync('DELETE FROM docs WHERE path = ?', path);
      database.runSync('DELETE FROM links WHERE from_path = ?', path);
      database.runSync('DELETE FROM cards WHERE path = ?', path);
    }
  });
}

/**
 * Forgets reading positions, favourites, highlights, notes, study progress and
 * drafts of documents the user deleted, so a new document saved under the
 * same name later starts fresh. (Files that vanish outside the app keep
 * theirs, in case they come back.)
 */
export function forgetDocs(paths: string[]) {
  if (!paths.length) return;
  const database = getDb();
  database.withTransactionSync(() => {
    for (const path of paths) {
      // A folder takes all that is below it along, indexed or not.
      for (const table of ['reading_state', 'favorites', 'highlights', 'reviews', 'drafts']) {
        database.runSync(`DELETE FROM ${table} WHERE path = ? OR (${BELOW})`, path, ...below(path));
      }
    }
  });
}

/** Moves every row that belongs to `from` (a file or a folder) to `to`. */
export function renamePaths(from: string, to: string) {
  const database = getDb();
  const swap = (p: string) => (p === from ? to : `${to}${p.slice(from.length)}`);
  const affected = database
    .getAllSync<{ path: string }>(`SELECT path FROM docs WHERE path = ? OR (${BELOW})`, from, ...below(from))
    .map((r) => r.path);
  // Everything else keyed by path moves too, whether or not its document is indexed yet.
  const keyed = (['reading_state', 'favorites', 'highlights', 'sources', 'cards', 'reviews', 'drafts'] as const).map((table) => ({
    table,
    paths: database
      .getAllSync<{ path: string }>(`SELECT DISTINCT path FROM ${table} WHERE path = ? OR (${BELOW})`, from, ...below(from))
      .map((r) => r.path),
  }));
  database.withTransactionSync(() => {
    for (const path of affected) {
      const next = swap(path);
      const folder = next.includes('/') ? next.slice(0, next.lastIndexOf('/')) : '';
      const book = next.includes('/') ? next.slice(0, next.indexOf('/')) : '';
      const name = next.slice(next.lastIndexOf('/') + 1);
      // Nothing is at the new path on disk, or it couldn't have moved there. A row that still says
      // otherwise is of a document that disappeared outside the app, and must not stand in the way.
      database.runSync('DELETE FROM docs_fts WHERE rowid = (SELECT rowid FROM docs WHERE path = ?)', next);
      database.runSync('DELETE FROM docs WHERE path = ?', next);
      database.runSync('DELETE FROM links WHERE from_path = ?', next);
      database.runSync('DELETE FROM cards WHERE path = ?', next);
      database.runSync('UPDATE docs SET path = ?, folder = ?, book = ?, name = ? WHERE path = ?', next, folder, book, name, path);
      database.runSync('UPDATE links SET from_path = ? WHERE from_path = ?', next, path);
      database.runSync('UPDATE links SET target = ? WHERE target = ?', `path:${next}`, `path:${path}`);
    }
    for (const { table, paths } of keyed) {
      for (const path of paths) database.runSync(`UPDATE OR REPLACE ${table} SET path = ? WHERE path = ?`, swap(path), path);
    }
  });
}

// ── search ──────────────────────────────────────────────────────────────

export interface SearchHit {
  path: string;
  title: string;
  folder: string;
  snippet: string;
}

export const MARK_START = '\u0001';
export const MARK_END = '\u0002';

/** Full-text search, over the whole library or (with `scope`) one folder and everything below it. */
export function searchDocs(input: string, limit = 60, scope = ''): SearchHit[] {
  const query = ftsQuery(input);
  if (!query) return [];
  // An excerpt is so many words long, and in Chinese or Japanese every character is a word.
  const words = hasCjk(input) ? 40 : 16;
  try {
    return getDb()
      .getAllSync<SearchHit>(
        `SELECT d.path AS path, d.title AS title, d.folder AS folder,
                snippet(docs_fts, 2, '${MARK_START}', '${MARK_END}', '…', ${words}) AS snippet
           FROM docs_fts JOIN docs d ON d.rowid = docs_fts.rowid
          WHERE docs_fts MATCH ? ${scope ? `AND ${BELOW.replaceAll('path', 'd.path')}` : ''}
          ORDER BY bm25(docs_fts, 10.0, 5.0, 1.0)
          LIMIT ?`,
        ...(scope ? [query, ...below(scope), limit] : [query, limit]),
      )
      .map((hit) => ({ ...hit, snippet: joinCjk(hit.snippet) }));
  } catch {
    return [];
  }
}

// ── tags ────────────────────────────────────────────────────────────────

/** Every tag in the library with how many documents carry it, most used first. */
export function tagCounts(): TagCount[] {
  const rows = getDb().getAllSync<{ tags: string }>("SELECT tags FROM docs WHERE tags != '[]'");
  return countTags(rows.map((r) => parseJson<string[]>(r.tags, [])));
}

/** Documents tagged `tag` (any spelling of it), in title order. */
export function docsWithTag(tag: string): DocRow[] {
  const key = tagKey(tag);
  if (!key) return [];
  return getDb()
    .getAllSync<RawDocRow>(`SELECT ${DOC_COLUMNS} FROM docs WHERE tags != '[]' ORDER BY title COLLATE NOCASE`)
    .map(toDoc)
    .filter((d) => hasTag(d.tags, key));
}

// ── links between documents ─────────────────────────────────────────────

/** Documents whose links point at any of `keys` (see shared/doc-links `backlinkKeys`). */
export function linkingDocs(keys: string[], exclude: string): { path: string; title: string }[] {
  if (!keys.length) return [];
  const marks = keys.map(() => '?').join(', ');
  return getDb().getAllSync<{ path: string; title: string }>(
    `SELECT DISTINCT d.path AS path, d.title AS title
       FROM links l JOIN docs d ON d.path = l.from_path
      WHERE l.target IN (${marks}) AND l.from_path != ?
      ORDER BY d.title COLLATE NOCASE
      LIMIT 50`,
    ...keys,
    exclude,
  );
}

// ── highlights and notes ────────────────────────────────────────────────

interface RawHighlight {
  id: string;
  path: string;
  exact: string;
  prefix: string;
  suffix: string;
  start: number;
  color: string;
  note: string;
  created_at: number;
  updated_at: number;
}

function toHighlight(row: RawHighlight): Highlight {
  return {
    id: row.id,
    path: row.path,
    exact: row.exact,
    prefix: row.prefix,
    suffix: row.suffix,
    start: row.start,
    color: isHighlightColor(row.color) ? row.color : 'yellow',
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function highlightsFor(path: string): Highlight[] {
  return getDb()
    .getAllSync<RawHighlight>('SELECT * FROM highlights WHERE path = ? ORDER BY start', path)
    .map(toHighlight);
}

export function getHighlight(id: string): Highlight | null {
  const row = getDb().getFirstSync<RawHighlight>('SELECT * FROM highlights WHERE id = ?', id);
  return row ? toHighlight(row) : null;
}

export function allHighlights(): Highlight[] {
  return getDb().getAllSync<RawHighlight>('SELECT * FROM highlights ORDER BY path, start').map(toHighlight);
}

function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function addHighlight(path: string, quote: TextQuote, color: HighlightColor, note = ''): Highlight {
  const now = Date.now();
  const h: Highlight = { id: newId(), path, ...quote, color, note, createdAt: now, updatedAt: now };
  putHighlight(h);
  return h;
}

/** Inserts or replaces a highlight as given (restoring a backup). */
export function putHighlight(h: Highlight) {
  getDb().runSync(
    `INSERT OR REPLACE INTO highlights (id, path, exact, prefix, suffix, start, color, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    h.id,
    h.path,
    h.exact,
    h.prefix,
    h.suffix,
    h.start,
    h.color,
    h.note,
    h.createdAt,
    h.updatedAt,
  );
}

export function updateHighlight(id: string, patch: { note?: string; color?: HighlightColor }) {
  const current = getHighlight(id);
  if (!current) return;
  putHighlight({ ...current, ...patch, updatedAt: Date.now() });
}

export function deleteHighlight(id: string) {
  getDb().runSync('DELETE FROM highlights WHERE id = ?', id);
  getDb().runSync('DELETE FROM reviews WHERE card = ?', highlightCardId(id));
}

/** How many highlights there are, without reading them. */
export function countHighlights(): number {
  return getDb().getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM highlights')?.n ?? 0;
}

// ── unsaved drafts ──────────────────────────────────────────────────────

export function getDraft(path: string): Draft | null {
  const row = getDb().getFirstSync<{ text: string; base: string; updated_at: number }>(
    'SELECT text, base, updated_at FROM drafts WHERE path = ?',
    path,
  );
  return row ? { path, text: row.text, base: row.base, updatedAt: row.updated_at } : null;
}

export function saveDraft(draft: Draft) {
  getDb().runSync(
    'INSERT OR REPLACE INTO drafts (path, text, base, updated_at) VALUES (?, ?, ?, ?)',
    draft.path,
    draft.text,
    draft.base,
    draft.updatedAt,
  );
}

export function deleteDraft(path: string) {
  getDb().runSync('DELETE FROM drafts WHERE path = ?', path);
}

/** Documents with unsaved writing waiting, latest first. */
export function draftedDocs(): { path: string; title: string; updatedAt: number }[] {
  return getDb().getAllSync<{ path: string; title: string; updatedAt: number }>(
    `SELECT dr.path AS path, d.title AS title, dr.updated_at AS updatedAt
       FROM drafts dr JOIN docs d ON d.path = dr.path ORDER BY dr.updated_at DESC`,
  );
}

// ── studying ────────────────────────────────────────────────────────────

/** Matches rows of a table whose `path` is `under` or below it ("" is everything). */
function within(under: string): { where: string; args: string[] } {
  return under ? { where: `WHERE path = ? OR (${BELOW})`, args: [under, ...below(under)] } : { where: '', args: [] };
}

/** The questions found in documents at or below `under`, without their text. */
export function questionCards(under = ''): { path: string; id: string; position: number }[] {
  const { where, args } = within(under);
  return getDb().getAllSync<{ path: string; id: string; position: number }>(
    `SELECT path, id, position FROM cards ${where} ORDER BY path, position`,
    ...args,
  );
}

export function getQuestionCard(path: string, id: string): StudyCard | null {
  return getDb().getFirstSync<StudyCard>('SELECT id, front, back, section FROM cards WHERE path = ? AND id = ?', path, id);
}

/** Highlights at or below `under` as cards to study, without their text. */
export function highlightCards(under = ''): { path: string; id: string; position: number }[] {
  const { where, args } = within(under);
  return getDb()
    .getAllSync<{ path: string; id: string; position: number }>(
      `SELECT path, id, start AS position FROM highlights ${where} ORDER BY path, start`,
      ...args,
    )
    .map((h) => ({ ...h, id: highlightCardId(h.id) }));
}

interface RawReview extends Omit<Review, 'suspended' | 'updatedAt'> {
  suspended: number;
  updated_at: number;
}

export function reviewsUnder(under = ''): Review[] {
  const { where, args } = within(under);
  return getDb()
    .getAllSync<RawReview>(`SELECT * FROM reviews ${where}`, ...args)
    .map(({ suspended, updated_at, ...r }) => ({ ...r, suspended: !!suspended, updatedAt: updated_at }));
}

export function putReview(r: Review) {
  getDb().runSync(
    `INSERT OR REPLACE INTO reviews (path, card, due, stability, difficulty, reps, lapses, last, introduced, suspended, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    r.path,
    r.card,
    r.due,
    r.stability,
    r.difficulty,
    r.reps,
    r.lapses,
    r.last,
    r.introduced,
    r.suspended ? 1 : 0,
    r.updatedAt,
  );
}

export function deleteReview(path: string, card: string) {
  getDb().runSync('DELETE FROM reviews WHERE path = ? AND card = ?', path, card);
}

/** Starts every card over, and clears the record of days studied. */
export function clearStudyProgress() {
  getDb().execSync('DELETE FROM reviews; DELETE FROM study_days;');
}

export function studyDays(): StudyDay[] {
  return getDb().getAllSync<StudyDay>('SELECT day, answered, recalled, introduced FROM study_days ORDER BY day');
}

/** Adds to (or, taking an answer back, subtracts from) what was studied on a day. */
export function countStudied(day: number, change: Omit<StudyDay, 'day'>) {
  getDb().runSync(
    `INSERT INTO study_days (day, answered, recalled, introduced) VALUES (?, MAX(0, ?), MAX(0, ?), MAX(0, ?))
     ON CONFLICT(day) DO UPDATE SET answered = MAX(0, answered + ?), recalled = MAX(0, recalled + ?), introduced = MAX(0, introduced + ?)`,
    day,
    change.answered,
    change.recalled,
    change.introduced,
    change.answered,
    change.recalled,
    change.introduced,
  );
}

// ── where imported folders came from ────────────────────────────────────

export type SourceKind = 'github' | 'url' | 'linked';

export interface SourceRow {
  /** The library folder (or, for a link, the document) the source fills. */
  path: string;
  kind: SourceKind;
  spec: Record<string, unknown>;
  /** The source's version when last fetched: a commit, or a fingerprint of the content. */
  revision: string | null;
  files: SourceFiles;
  addedAt: number;
  checkedAt: number | null;
  updatedAt: number | null;
}

interface RawSource {
  path: string;
  kind: string;
  spec: string;
  revision: string | null;
  files: string;
  added_at: number;
  checked_at: number | null;
  updated_at: number | null;
}

function toSource(row: RawSource): SourceRow {
  return {
    path: row.path,
    kind: (['github', 'url', 'linked'].includes(row.kind) ? row.kind : 'url') as SourceKind,
    spec: parseJson<Record<string, unknown>>(row.spec, {}),
    revision: row.revision,
    files: parseJson<SourceFiles>(row.files, {}),
    addedAt: row.added_at,
    checkedAt: row.checked_at,
    updatedAt: row.updated_at,
  };
}

export function allSources(): SourceRow[] {
  return getDb().getAllSync<RawSource>('SELECT * FROM sources ORDER BY path').map(toSource);
}

export function getSource(path: string): SourceRow | null {
  const row = getDb().getFirstSync<RawSource>('SELECT * FROM sources WHERE path = ?', path);
  return row ? toSource(row) : null;
}

/** The source a library path belongs to: its own, or the one of a folder above it. */
export function sourceContaining(path: string): SourceRow | null {
  let best: SourceRow | null = null;
  for (const source of allSources()) {
    if ((path === source.path || path.startsWith(`${source.path}/`)) && (!best || source.path.length > best.path.length)) best = source;
  }
  return best;
}

export function saveSource(source: SourceRow) {
  getDb().runSync(
    `INSERT OR REPLACE INTO sources (path, kind, spec, revision, files, added_at, checked_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    source.path,
    source.kind,
    JSON.stringify(source.spec),
    source.revision,
    JSON.stringify(source.files),
    source.addedAt,
    source.checkedAt,
    source.updatedAt,
  );
}

export function deleteSourcesUnder(path: string) {
  if (!path) getDb().runSync('DELETE FROM sources');
  else getDb().runSync(`DELETE FROM sources WHERE path = ? OR (${BELOW})`, path, ...below(path));
}

// ── backups ─────────────────────────────────────────────────────────────

/** Everything about `paths` that lives in the database rather than in files. */
export function backupRecords(under = ''): BackupRecords {
  const database = getDb();
  const inside = (path: string) => !under || path === under || path.startsWith(`${under}/`);
  const favorites = database
    .getAllSync<{ path: string; added_at: number }>('SELECT path, added_at FROM favorites')
    .filter((f) => inside(f.path))
    .map((f) => ({ path: f.path, addedAt: f.added_at }));
  const reading = database
    .getAllSync<ReadingRow>('SELECT * FROM reading_state')
    .filter((r) => inside(r.path))
    .map((r) => ({
      path: r.path,
      fraction: r.fraction,
      headingId: r.heading_id,
      offset: r.scroll_offset,
      openedAt: r.opened_at,
      finished: !!r.finished,
    }));
  const highlights = allHighlights().filter((h) => inside(h.path));
  const sources = allSources()
    .filter((s) => inside(s.path))
    .map((s) => ({ path: s.path, kind: s.kind, spec: s.spec, revision: s.revision, files: s.files, addedAt: s.addedAt, updatedAt: s.updatedAt }));
  // Days studied belong to the reader, not to a folder: only a whole-library backup has them.
  return { favorites, reading, highlights, sources, reviews: reviewsUnder(under), studyDays: under ? [] : studyDays() };
}

/** Puts restored records in place (keeping what is already there for the same paths). */
export function restoreRecords(records: BackupRecords) {
  const database = getDb();
  database.withTransactionSync(() => {
    for (const f of records.favorites) {
      database.runSync('INSERT OR IGNORE INTO favorites (path, added_at) VALUES (?, ?)', f.path, f.addedAt);
    }
    for (const r of records.reading) {
      database.runSync(
        `INSERT OR IGNORE INTO reading_state (path, fraction, heading_id, scroll_offset, opened_at, finished)
         VALUES (?, ?, ?, ?, ?, ?)`,
        r.path,
        r.fraction,
        r.headingId,
        r.offset,
        r.openedAt,
        r.finished ? 1 : 0,
      );
    }
    for (const h of records.highlights) {
      if (!database.getFirstSync('SELECT 1 FROM highlights WHERE id = ?', h.id)) putHighlight(h);
    }
    for (const s of records.sources) {
      if (database.getFirstSync('SELECT 1 FROM sources WHERE path = ?', s.path)) continue;
      saveSource({
        path: s.path,
        kind: s.kind as SourceKind,
        spec: (s.spec ?? {}) as Record<string, unknown>,
        revision: s.revision,
        files: s.files as SourceFiles,
        addedAt: s.addedAt,
        checkedAt: null,
        updatedAt: s.updatedAt,
      });
    }
    for (const r of records.reviews) {
      if (!database.getFirstSync('SELECT 1 FROM reviews WHERE path = ? AND card = ?', r.path, r.card)) putReview(r);
    }
    for (const d of records.studyDays) {
      database.runSync(
        'INSERT OR IGNORE INTO study_days (day, answered, recalled, introduced) VALUES (?, ?, ?, ?)',
        d.day,
        d.answered,
        d.recalled,
        d.introduced,
      );
    }
  });
}

// ── reading positions ───────────────────────────────────────────────────

export interface ReadingRow {
  path: string;
  fraction: number;
  heading_id: string | null;
  scroll_offset: number;
  opened_at: number;
  finished: number;
}

export function getReading(path: string): ReadingRow | null {
  return getDb().getFirstSync<ReadingRow>('SELECT * FROM reading_state WHERE path = ?', path);
}

export function markOpened(path: string) {
  getDb().runSync(
    `INSERT INTO reading_state (path, opened_at) VALUES (?, ?)
     ON CONFLICT(path) DO UPDATE SET opened_at = excluded.opened_at`,
    path,
    Date.now(),
  );
}

export function saveReading(path: string, p: ProgressInfo) {
  getDb().runSync(
    `INSERT INTO reading_state (path, fraction, heading_id, scroll_offset, opened_at, finished) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(path) DO UPDATE SET fraction = excluded.fraction, heading_id = excluded.heading_id,
       scroll_offset = excluded.scroll_offset, opened_at = excluded.opened_at,
       finished = MAX(reading_state.finished, excluded.finished)`,
    path,
    p.fraction,
    p.headingId,
    p.offset,
    Date.now(),
    p.fraction >= 0.98 ? 1 : 0,
  );
}

export interface RecentDoc extends DocRow {
  fraction: number;
  openedAt: number;
  finished: boolean;
}

export function recentDocs(limit = 8): RecentDoc[] {
  return getDb()
    .getAllSync<RawDocRow & { fraction: number; opened_at: number; finished: number }>(
      `SELECT ${DOC_COLUMNS.split(', ').map((c) => `d.${c}`).join(', ')}, r.fraction, r.opened_at, r.finished
         FROM reading_state r JOIN docs d ON d.path = r.path
        ORDER BY r.opened_at DESC LIMIT ?`,
      limit,
    )
    .map((row) => ({ ...toDoc(row), fraction: row.fraction, openedAt: row.opened_at, finished: !!row.finished }));
}

export function progressByPath(): Map<string, number> {
  const rows = getDb().getAllSync<{ path: string; fraction: number; finished: number }>(
    'SELECT path, fraction, finished FROM reading_state',
  );
  return new Map(rows.map((r) => [r.path, r.finished ? 1 : r.fraction]));
}

export function clearReadingHistory() {
  getDb().runSync('DELETE FROM reading_state');
}

// ── favourites ──────────────────────────────────────────────────────────

export function isFavorite(path: string): boolean {
  return !!getDb().getFirstSync('SELECT 1 FROM favorites WHERE path = ?', path);
}

export function setFavorite(path: string, on: boolean) {
  if (on) getDb().runSync('INSERT OR REPLACE INTO favorites (path, added_at) VALUES (?, ?)', path, Date.now());
  else getDb().runSync('DELETE FROM favorites WHERE path = ?', path);
}

export function favoriteDocs(): DocRow[] {
  return getDb()
    .getAllSync<RawDocRow>(
      `SELECT ${DOC_COLUMNS.split(', ').map((c) => `d.${c}`).join(', ')}
         FROM favorites f JOIN docs d ON d.path = f.path ORDER BY f.added_at DESC`,
    )
    .map(toDoc);
}

// ── key/value ───────────────────────────────────────────────────────────

export function getKv<T>(key: string): T | null {
  const row = getDb().getFirstSync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key);
  return row ? parseJson<T | null>(row.value, null) : null;
}

export function setKv(key: string, value: unknown) {
  getDb().runSync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', key, JSON.stringify(value));
}
