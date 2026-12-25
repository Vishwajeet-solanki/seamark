/**
 * The web build is a preview of the reader (open a file, read it); the
 * library, its index and reading history are native features. This module
 * mirrors db.ts with in-memory stand-ins so shared code runs unchanged.
 */
import type { Highlight, HighlightColor, TextQuote } from '@/shared/annotations';
import type { BackupRecords } from '@/shared/backup';
import type { StudyCard } from '@/shared/cards';
import type { Draft } from '@/shared/drafts';
import type { ProgressInfo } from '@/shared/reader-types';
import type { Review, StudyDay } from '@/shared/study';
import type { TagCount } from '@/shared/tags';

import type { DocRow, IndexedFile, ReadingRow, RecentDoc, SearchHit, SourceRow } from './db';

export type { DocRow, IndexedFile, ReadingRow, RecentDoc, SearchHit, SourceKind, SourceRow } from './db';

export function tagCounts(): TagCount[] {
  return [];
}
export function docsWithTag(_tag: string): DocRow[] {
  return [];
}
export function linkingDocs(_keys: string[], _exclude: string): { path: string; title: string }[] {
  return [];
}
export function highlightsFor(_path: string): Highlight[] {
  return [];
}
export function getHighlight(_id: string): Highlight | null {
  return null;
}
export function allHighlights(): Highlight[] {
  return [];
}
export function addHighlight(path: string, quote: TextQuote, color: HighlightColor, note = ''): Highlight {
  const now = Date.now();
  return { id: String(now), path, ...quote, color, note, createdAt: now, updatedAt: now };
}
export function putHighlight(_h: Highlight) {}
export function updateHighlight(_id: string, _patch: { note?: string; color?: HighlightColor }) {}
export function deleteHighlight(_id: string) {}
export function countHighlights(): number {
  return 0;
}
export function getDraft(_path: string): Draft | null {
  return null;
}
export function saveDraft(_draft: Draft) {}
export function deleteDraft(_path: string) {}
export function draftedDocs(): { path: string; title: string; updatedAt: number }[] {
  return [];
}
export function questionCards(_under?: string): { path: string; id: string; position: number }[] {
  return [];
}
export function getQuestionCard(_path: string, _id: string): StudyCard | null {
  return null;
}
export function highlightCards(_under?: string): { path: string; id: string; position: number }[] {
  return [];
}
export function reviewsUnder(_under?: string): Review[] {
  return [];
}
export function putReview(_review: Review) {}
export function deleteReview(_path: string, _card: string) {}
export function clearStudyProgress() {}
export function studyDays(): StudyDay[] {
  return [];
}
export function countStudied(_day: number, _change: Omit<StudyDay, 'day'>) {}
export function allSources(): SourceRow[] {
  return [];
}
export function getSource(_path: string): SourceRow | null {
  return null;
}
export function sourceContaining(_path: string): SourceRow | null {
  return null;
}
export function saveSource(_source: SourceRow) {}
export function deleteSourcesUnder(_path: string) {}
export function backupRecords(_under?: string): BackupRecords {
  return { favorites: [], reading: [], highlights: [], sources: [], reviews: [], studyDays: [] };
}
export function restoreRecords(_records: BackupRecords) {}

export const MARK_START = '\u0001';
export const MARK_END = '\u0002';

const kv = new Map<string, string>();
const reading = new Map<string, ReadingRow>();

export function getDoc(_path: string): DocRow | null {
  return null;
}
export function allDocs(): DocRow[] {
  return [];
}
export function docsUnder(_folder: string): DocRow[] {
  return [];
}
export function docTitles(): Map<string, string> {
  return new Map();
}
export function docsInBook(_book: string): DocRow[] {
  return [];
}
export function indexedStamps(): Map<string, { size: number; mtime: number }> {
  return new Map();
}
export function upsertDocs(_files: IndexedFile[]) {}
export function deleteDocs(_paths: string[]) {}
export function forgetDocs(_paths: string[]) {}
export function renamePaths(_from: string, _to: string) {}
export function searchDocs(_input: string, _limit?: number, _scope?: string): SearchHit[] {
  return [];
}
export function getReading(path: string): ReadingRow | null {
  return reading.get(path) ?? null;
}
export function markOpened(_path: string) {}
export function saveReading(path: string, p: ProgressInfo) {
  reading.set(path, {
    path,
    fraction: p.fraction,
    heading_id: p.headingId,
    scroll_offset: p.offset,
    opened_at: Date.now(),
    finished: p.fraction >= 0.98 ? 1 : 0,
  });
}
export function recentDocs(_limit?: number): RecentDoc[] {
  return [];
}
export function progressByPath(): Map<string, number> {
  return new Map();
}
export function clearReadingHistory() {
  reading.clear();
}
export function isFavorite(_path: string): boolean {
  return false;
}
export function setFavorite(_path: string, _on: boolean) {}
export function favoriteDocs(): DocRow[] {
  return [];
}
export function getKv<T>(key: string): T | null {
  try {
    const raw = kv.get(key) ?? globalThis.localStorage?.getItem(`seamark:${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
export function setKv(key: string, value: unknown) {
  const raw = JSON.stringify(value);
  kv.set(key, raw);
  try {
    globalThis.localStorage?.setItem(`seamark:${key}`, raw);
  } catch {
    // private mode: in-memory only
  }
}
