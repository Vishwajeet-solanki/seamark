import { isHighlightColor, type Highlight } from './annotations';
import type { Review, StudyDay } from './study';

/**
 * A whole-library backup is an ordinary ZIP of the library's folders with one
 * extra file beside them, seamark-backup.json, holding what lives in the
 * database rather than in files: favourites, reading positions, highlights
 * and notes, study progress, and where imports came from. Importing that ZIP
 * into Seamark (on this phone or a new one) restores all of it; any other app
 * just sees the folders. Pure.
 */

export const BACKUP_FILE = 'seamark-backup.json';
const FORMAT = 'seamark-backup';

export interface BackupFavorite {
  path: string;
  addedAt: number;
}

export interface BackupReading {
  path: string;
  fraction: number;
  headingId: string | null;
  offset: number;
  openedAt: number;
  finished: boolean;
}

export interface BackupSource {
  path: string;
  kind: string;
  spec: unknown;
  revision: string | null;
  files: Record<string, unknown>;
  addedAt: number;
  updatedAt: number | null;
}

export interface BackupRecords {
  favorites: BackupFavorite[];
  reading: BackupReading[];
  highlights: Highlight[];
  sources: BackupSource[];
  /** How well each flashcard is known, and the days studied (backups from before studying have neither). */
  reviews: Review[];
  studyDays: StudyDay[];
}

export interface BackupManifest extends BackupRecords {
  format: typeof FORMAT;
  version: 1;
  createdAt: string;
  documents: number;
  // Empty folders: the archive's files don't show them. (Older backups don't list any.)
  folders: string[];
}

export function makeManifest(records: BackupRecords, documents: number, folders: string[] = [], now = new Date()): BackupManifest {
  return { format: FORMAT, version: 1, createdAt: now.toISOString(), documents, folders, ...records };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const count = (v: unknown) => Math.max(0, Math.round(num(v)));

/** Reads a manifest, dropping anything malformed. Null when the text is not a Seamark backup at all. */
export function parseManifest(text: string): BackupManifest | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw.format !== FORMAT) return null;
  const list = (key: string) => (Array.isArray(raw[key]) ? (raw[key] as unknown[]).filter(isObject) : []);
  return {
    format: FORMAT,
    version: 1,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    documents: num(raw.documents),
    folders: Array.isArray(raw.folders) ? raw.folders.filter(isString) : [],
    favorites: list('favorites')
      .filter((f) => isString(f.path))
      .map((f) => ({ path: f.path as string, addedAt: num(f.addedAt, Date.now()) })),
    reading: list('reading')
      .filter((r) => isString(r.path))
      .map((r) => ({
        path: r.path as string,
        fraction: Math.min(1, Math.max(0, num(r.fraction))),
        headingId: isString(r.headingId) ? r.headingId : null,
        offset: num(r.offset),
        openedAt: num(r.openedAt, Date.now()),
        finished: r.finished === true,
      })),
    highlights: list('highlights')
      .filter((h) => isString(h.id) && isString(h.path) && isString(h.exact))
      .map((h) => ({
        id: h.id as string,
        path: h.path as string,
        exact: h.exact as string,
        prefix: typeof h.prefix === 'string' ? h.prefix : '',
        suffix: typeof h.suffix === 'string' ? h.suffix : '',
        start: num(h.start),
        color: isHighlightColor(h.color) ? h.color : 'yellow',
        note: typeof h.note === 'string' ? h.note : '',
        createdAt: num(h.createdAt, Date.now()),
        updatedAt: num(h.updatedAt, Date.now()),
      })),
    sources: list('sources')
      .filter((s) => isString(s.path) && isString(s.kind))
      .map((s) => ({
        path: s.path as string,
        kind: s.kind as string,
        spec: s.spec ?? null,
        revision: typeof s.revision === 'string' ? s.revision : null,
        files: isObject(s.files) ? s.files : {},
        addedAt: num(s.addedAt, Date.now()),
        updatedAt: typeof s.updatedAt === 'number' ? s.updatedAt : null,
      })),
    reviews: list('reviews')
      .filter((r) => isString(r.path) && isString(r.card) && num(r.stability) > 0)
      .map((r) => ({
        path: r.path as string,
        card: r.card as string,
        due: Math.round(num(r.due)),
        stability: num(r.stability),
        difficulty: Math.min(10, Math.max(1, num(r.difficulty, 5))),
        reps: count(r.reps),
        lapses: count(r.lapses),
        last: Math.round(num(r.last)),
        introduced: Math.round(num(r.introduced)),
        suspended: r.suspended === true,
        updatedAt: num(r.updatedAt, Date.now()),
      })),
    studyDays: list('studyDays')
      .filter((d) => num(d.day) > 0)
      .map((d) => ({ day: Math.round(num(d.day)), answered: count(d.answered), recalled: count(d.recalled), introduced: count(d.introduced) })),
  };
}

/**
 * The manifest with every library path moved through `map` (where restored
 * files actually landed); records whose document didn't come back are dropped.
 * Linked phone folders are device-specific, so they come back as plain folders.
 */
export function remapRecords(records: BackupRecords, map: (path: string) => string | null): BackupRecords {
  const move = <T extends { path: string }>(items: T[]) =>
    items.flatMap((item) => {
      const path = map(item.path);
      return path ? [{ ...item, path }] : [];
    });
  return {
    favorites: move(records.favorites),
    reading: move(records.reading),
    highlights: move(records.highlights),
    sources: move(records.sources.filter((s) => s.kind !== 'linked')),
    reviews: move(records.reviews),
    studyDays: records.studyDays,
  };
}

/** A name for the backup's archive folder: "Seamark Library 2026-12-08". */
export function backupName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `Seamark Library ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
