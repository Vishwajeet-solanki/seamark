/**
 * An in-memory stand-in for the parts of src/lib/db.ts the library's file
 * operations use: the docs index, positions and favourites ("remembered"),
 * highlights and import sources — all keyed by library path, like the real
 * tables.
 */
import type { DocRow, RecentDoc, SourceRow } from '@/lib/db';
import type { Highlight } from '@/shared/annotations';
import type { BackupRecords } from '@/shared/backup';
import type { Draft } from '@/shared/drafts';
import type { Review } from '@/shared/study';

const docs = new Map<string, DocRow>();
/** Paths with a reading position or favourite (the real tables are keyed by path too). */
const remembered = new Set<string>();
const favorites = new Map<string, number>();
const highlights = new Map<string, Highlight>();
const sources = new Map<string, SourceRow>();
const reviews = new Map<string, Review>();
const drafts = new Map<string, Draft>();

function row(path: string): DocRow {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return {
    path,
    folder: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '',
    book: path.includes('/') ? path.slice(0, path.indexOf('/')) : '',
    name,
    title: `Indexed ${name}`,
    description: '',
    tags: [],
    slug: null,
    date: null,
    headings: [],
    words: 230,
    minutes: 1,
    diagrams: 0,
    size: 1,
    mtime: 1,
  };
}

const inside = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

export function resetFakeDb() {
  docs.clear();
  remembered.clear();
  favorites.clear();
  highlights.clear();
  sources.clear();
  reviews.clear();
  drafts.clear();
}

/** Gives documents a reading position / favourite. */
export function fakeRemember(paths: string[]) {
  for (const path of paths) {
    remembered.add(path);
    favorites.set(path, 1);
  }
}

export function rememberedPaths(): string[] {
  return [...remembered].sort();
}

export function forgetDocs(paths: string[]) {
  for (const path of paths) {
    remembered.delete(path);
    favorites.delete(path);
    for (const [id, h] of highlights) if (h.path === path) highlights.delete(id);
    for (const [id, r] of reviews) if (r.path === path) reviews.delete(id);
    drafts.delete(path);
  }
}

/** Marks documents as indexed. */
export function fakeIndex(paths: string[]) {
  for (const path of paths) docs.set(path, row(path));
}

export function indexedPaths(): string[] {
  return [...docs.keys()].sort();
}

export function allDocs(): DocRow[] {
  return [...docs.values()];
}

export function getDoc(path: string): DocRow | null {
  return docs.get(path) ?? null;
}

export function docsUnder(folder: string): DocRow[] {
  return folder ? allDocs().filter((d) => d.path.startsWith(`${folder}/`)) : allDocs();
}

export function docsInBook(book: string): DocRow[] {
  return allDocs().filter((d) => d.book === book);
}

export function deleteDocs(paths: string[]) {
  for (const path of paths) docs.delete(path);
}

/** Indexing a document (as the indexer does after an edit): it is simply marked indexed here. */
export function upsertDocs(files: { path: string }[]) {
  fakeIndex(files.map((f) => f.path));
}

export function indexedStamps(): Map<string, { size: number; mtime: number }> {
  return new Map();
}

const kv = new Map<string, unknown>();
export function getKv<T>(key: string): T | null {
  return (kv.get(key) as T) ?? null;
}
export function setKv(key: string, value: unknown) {
  kv.set(key, value);
}

export function renamePaths(from: string, to: string) {
  const swap = (p: string) => (p === from ? to : `${to}${p.slice(from.length)}`);
  for (const doc of allDocs()) {
    if (!inside(doc.path, from)) continue;
    docs.delete(doc.path);
    const next = swap(doc.path);
    docs.set(next, row(next));
    // Like the real renamePaths: positions and favourites follow indexed documents.
    if (remembered.delete(doc.path)) remembered.add(next);
  }
  for (const h of highlights.values()) if (inside(h.path, from)) h.path = swap(h.path);
  for (const [path, source] of [...sources]) {
    if (!inside(path, from)) continue;
    sources.delete(path);
    sources.set(swap(path), { ...source, path: swap(path) });
  }
  for (const [key, r] of [...reviews]) {
    if (!inside(r.path, from)) continue;
    reviews.delete(key);
    putReview({ ...r, path: swap(r.path) });
  }
  for (const [path, draft] of [...drafts]) {
    if (!inside(path, from)) continue;
    drafts.delete(path);
    drafts.set(swap(path), { ...draft, path: swap(path) });
  }
}

export function progressByPath(): Map<string, number> {
  return new Map();
}

export function recentDocs(): RecentDoc[] {
  return [];
}

// ── highlights ──────────────────────────────────────────────────────────

export function putHighlight(h: Highlight) {
  highlights.set(h.id, { ...h });
}

export function highlightsFor(path: string): Highlight[] {
  return [...highlights.values()].filter((h) => h.path === path);
}

export function allHighlights(): Highlight[] {
  return [...highlights.values()];
}

// ── drafts and studying ─────────────────────────────────────────────────

export function getDraft(path: string): Draft | null {
  return drafts.get(path) ?? null;
}

export function saveDraft(draft: Draft) {
  drafts.set(draft.path, { ...draft });
}

export function deleteDraft(path: string) {
  drafts.delete(path);
}

export function putReview(review: Review) {
  reviews.set(`${review.path}|${review.card}`, { ...review });
}

export function reviewsUnder(under = ''): Review[] {
  return [...reviews.values()].filter((r) => !under || inside(r.path, under));
}

// ── sources ─────────────────────────────────────────────────────────────

export function allSources(): SourceRow[] {
  return [...sources.values()].sort((a, b) => a.path.localeCompare(b.path));
}

export function getSource(path: string): SourceRow | null {
  const s = sources.get(path);
  return s ? structuredClone(s) : null;
}

export function saveSource(source: SourceRow) {
  sources.set(source.path, structuredClone(source));
}

export function sourceContaining(path: string): SourceRow | null {
  let best: SourceRow | null = null;
  for (const s of sources.values()) if (inside(path, s.path) && (!best || s.path.length > best.path.length)) best = s;
  return best ? structuredClone(best) : null;
}

export function deleteSourcesUnder(path: string) {
  for (const key of [...sources.keys()]) if (!path || inside(key, path)) sources.delete(key);
}

// ── backups ─────────────────────────────────────────────────────────────

export function backupRecords(): BackupRecords {
  return {
    favorites: [...favorites].map(([path, addedAt]) => ({ path, addedAt })),
    reading: [...remembered].map((path) => ({ path, fraction: 0.5, headingId: null, offset: 0, openedAt: 1, finished: false })),
    highlights: allHighlights(),
    sources: allSources().map((s) => ({ path: s.path, kind: s.kind, spec: s.spec, revision: s.revision, files: s.files, addedAt: s.addedAt, updatedAt: s.updatedAt })),
    reviews: reviewsUnder(),
    studyDays: [],
  };
}

export function restoreRecords(records: BackupRecords) {
  for (const f of records.favorites) favorites.set(f.path, f.addedAt);
  for (const r of records.reading) remembered.add(r.path);
  for (const h of records.highlights) if (!highlights.has(h.id)) putHighlight(h);
  for (const r of records.reviews) putReview(r);
  for (const s of records.sources) {
    if (sources.has(s.path)) continue;
    saveSource({ ...(s as unknown as SourceRow), checkedAt: null });
  }
}

export function favoritePaths(): string[] {
  return [...favorites.keys()].sort();
}
