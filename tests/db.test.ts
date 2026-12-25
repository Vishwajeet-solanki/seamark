import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makeManifest, parseManifest, remapRecords } from '@/shared/backup';
import { extractCards } from '@/shared/cards';
import { extractLinkTargets } from '@/shared/doc-links';
import { extractMeta } from '@/shared/md-meta';
import { answerCard, countDeck } from '@/shared/study';

import { current, NodeDatabase } from './support/node-sqlite';

vi.mock('expo-sqlite', () => import('./support/node-sqlite'));
vi.mock('expo-file-system', () => import('./support/fake-file-system'));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

type Db = typeof import('@/lib/db');
let db: Db;

beforeEach(async () => {
  vi.resetModules();
  current.db = null;
  db = await import('@/lib/db');
});

function index(path: string, text: string) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  db.upsertDocs([
    {
      path,
      folder: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '',
      book: path.includes('/') ? path.slice(0, path.indexOf('/')) : '',
      name,
      size: text.length,
      mtime: 1,
      meta: extractMeta(text, name),
      links: extractLinkTargets(text, path),
      cards: extractCards(text),
    },
  ]);
}

const QUOTE = { exact: 'stampede', prefix: 'a cache ', suffix: ' is', start: 10 };

describe('the database', () => {
  it('upgrades a library from the first release and keeps what is in it', async () => {
    const old = new NodeDatabase();
    db.getDb();
    // The version 2 tables, as shipped, with something in them.
    const schema = current.db!.getAllSync<{ sql: string }>(
      "SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'docs_fts_%' AND tbl_name NOT IN ('drafts', 'cards', 'reviews', 'study_days')",
    );
    for (const { sql } of schema) {
      // Until version 4 the full-text table was found by path.
      old.execSync(sql.includes('VIRTUAL TABLE') ? 'CREATE VIRTUAL TABLE docs_fts USING fts5(path UNINDEXED, title, headings, body)' : sql);
    }
    old.execSync("PRAGMA user_version = 2; INSERT INTO kv VALUES ('settings', '{\"font\":\"serif\"}');");
    old.execSync("INSERT INTO docs_fts (path, title, headings, body) VALUES ('a.md', 'x', '', 'y')");
    old.execSync("INSERT INTO highlights VALUES ('h1', 'a.md', 'x', '', '', 0, 'blue', 'n', 1, 1)");

    vi.resetModules();
    current.db = old;
    db = await import('@/lib/db');
    expect(db.getKv('settings')).toEqual({ font: 'serif' });
    expect(db.allHighlights()).toHaveLength(1);
    expect(db.reviewsUnder()).toEqual([]);
    expect(db.getDraft('a.md')).toBeNull();
    expect(old.getFirstSync('PRAGMA user_version')).toEqual({ user_version: 4 });
    // Searchable again as soon as the documents are read, and only once each.
    index('a.md', '# Caching');
    index('a.md', '# Caching again');
    expect(db.searchDocs('caching').map((h) => h.path)).toEqual(['a.md']);
  });

  it('finds Chinese and Japanese inside sentences, and shows excerpts without gaps', () => {
    index('zh/a.md', '# 缓存策略\n\n使用Redis缓存策略来提高性能，缓存的失效是困难的问题。');
    index('ja/b.md', '# メモ\n\nキャッシュの有効期限について説明します。');
    index('en/c.md', '# Caching\n\nA cache stampede is many requests at once.');
    expect(db.searchDocs('失效').map((h) => h.path)).toEqual(['zh/a.md']);
    expect(db.searchDocs('存').map((h) => h.path)).toEqual(['zh/a.md']);
    expect(db.searchDocs('有効期限').map((h) => h.path)).toEqual(['ja/b.md']);
    expect(db.searchDocs('stamp cache').map((h) => h.path)).toEqual(['en/c.md']);
    // The characters, but not in that order.
    expect(db.searchDocs('效失')).toEqual([]);
    expect(db.searchDocs('redis 缓存')[0]!.snippet).toContain('使用\u0001Redis\u0002\u0001缓存\u0002策略');
    expect(db.searchDocs('缓存', 10, 'ja')).toEqual([]);
  });

  it('indexes the questions of a document, and replaces them when it changes', () => {
    index('b/a.md', '# T\n\n**Q:** One?\n\n**A:** 1\n\n**Q:** Two?\n\n**A:** 2');
    index('c.md', '**Q:** Three?\n\n**A:** 3');
    expect(db.questionCards()).toHaveLength(3);
    const [one, two] = db.questionCards('b');
    expect(db.getQuestionCard('b/a.md', one!.id)).toEqual({ id: one!.id, front: 'One?', back: '1', section: 'T' });

    index('b/a.md', '# T\n\n**Q:** Two?\n\n**A:** two');
    expect(db.questionCards('b').map((c) => c.id)).toEqual([two!.id]);
    expect(db.getQuestionCard('b/a.md', two!.id)?.back).toBe('two');
    db.deleteDocs(['b/a.md']);
    expect(db.questionCards().map((c) => c.path)).toEqual(['c.md']);
  });

  it('keeps study progress, notes and drafts with a document that moves, and drops them when it is deleted', () => {
    index('old/a.md', '**Q:** One?\n\n**A:** 1');
    const [question] = db.questionCards();
    const h = db.addHighlight('old/a.md', QUOTE, 'green');
    db.putReview(answerCard({ path: 'old/a.md', id: question!.id, review: null }, 'good', 100, 1));
    db.saveDraft({ path: 'old/a.md', text: 'unsaved', base: 'b', updatedAt: 5 });
    db.renamePaths('old', 'new_%');

    expect(db.questionCards('new_%').map((c) => c.path)).toEqual(['new_%/a.md']);
    expect(db.reviewsUnder('new_%')).toHaveLength(1);
    expect(db.reviewsUnder('new')).toEqual([]);
    expect(db.getDraft('new_%/a.md')?.text).toBe('unsaved');
    expect(db.draftedDocs()).toEqual([{ path: 'new_%/a.md', title: expect.any(String), updatedAt: 5 }]);
    expect(db.highlightCards('new_%')).toEqual([{ path: 'new_%/a.md', id: `h:${h.id}`, position: 10 }]);

    db.deleteDocs(['new_%/a.md']);
    db.forgetDocs(['new_%/a.md']);
    expect(db.reviewsUnder()).toEqual([]);
    expect(db.getDraft('new_%/a.md')).toBeNull();
    expect(db.countHighlights()).toBe(0);
  });

  it('forgets a highlight’s card with the highlight', () => {
    const h = db.addHighlight('a.md', QUOTE, 'pink');
    db.putReview(answerCard({ path: 'a.md', id: `h:${h.id}`, review: null }, 'easy', 100, 1));
    db.deleteHighlight(h.id);
    expect(db.reviewsUnder()).toEqual([]);
  });

  it('counts days studied, and takes an answer back', () => {
    db.countStudied(100, { answered: 1, recalled: 1, introduced: 1 });
    db.countStudied(100, { answered: 1, recalled: 0, introduced: 0 });
    db.countStudied(101, { answered: 1, recalled: 1, introduced: 0 });
    db.countStudied(100, { answered: -1, recalled: 0, introduced: 0 });
    db.countStudied(102, { answered: -1, recalled: -1, introduced: 0 });
    expect(db.studyDays()).toEqual([
      { day: 100, answered: 1, recalled: 1, introduced: 1 },
      { day: 101, answered: 1, recalled: 1, introduced: 0 },
      { day: 102, answered: 0, recalled: 0, introduced: 0 },
    ]);
  });

  it('takes study progress through a backup and back', async () => {
    index('Course/a.md', '**Q:** One?\n\n**A:** 1');
    const [question] = db.questionCards();
    db.putReview(answerCard({ path: 'Course/a.md', id: question!.id, review: null }, 'good', 100, 1));
    db.countStudied(100, { answered: 1, recalled: 1, introduced: 1 });
    expect(db.backupRecords('Other').reviews).toEqual([]);
    const text = JSON.stringify(makeManifest(db.backupRecords(), 1));

    vi.resetModules();
    current.db = null;
    db = await import('@/lib/db');
    const moved = remapRecords(parseManifest(text)!, (p) => p.replace('Course', 'Course 2'));
    db.restoreRecords(moved);
    db.restoreRecords(moved);
    const [review] = db.reviewsUnder('Course 2');
    expect(review).toMatchObject({ path: 'Course 2/a.md', card: question!.id, reps: 1, due: 102 });
    expect(db.studyDays()).toEqual([{ day: 100, answered: 1, recalled: 1, introduced: 1 }]);
    const deck = [{ path: review!.path, id: review!.card, position: 0, review: review! }];
    expect(countDeck(deck, 102).due).toBe(1);

    // A backup made before studying existed.
    const before = JSON.parse(text) as Record<string, unknown>;
    delete before.reviews;
    delete before.studyDays;
    expect(parseManifest(JSON.stringify(before))).toMatchObject({ reviews: [], studyDays: [] });
  });
});
