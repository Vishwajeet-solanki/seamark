import { beforeEach, describe, expect, it, vi } from 'vitest';

import { extractCards, highlightCard, passages } from '@/shared/cards';
import { extractLinkTargets } from '@/shared/doc-links';
import { extractMeta } from '@/shared/md-meta';
import { answerInSession, dropFromSession, startSession, undoInSession } from '@/shared/study';

import { resetFakeFileSystem } from './support/fake-file-system';
import { current } from './support/node-sqlite';

vi.mock('expo-sqlite', () => import('./support/node-sqlite'));
vi.mock('expo-file-system', () => import('./support/fake-file-system'));
vi.mock('react-native', () => ({ Platform: { OS: 'android' }, PixelRatio: { getFontScale: () => 1 } }));

let db: typeof import('@/lib/db');
let study: typeof import('@/lib/study');
let write: (path: string, text: string) => void;

beforeEach(async () => {
  vi.resetModules();
  current.db = null;
  resetFakeFileSystem();
  db = await import('@/lib/db');
  study = await import('@/lib/study');
  const { writeLibraryFile } = await import('@/lib/import/common');
  write = (path, text) => {
    writeLibraryFile(path, text);
    const at = path.lastIndexOf('/');
    db.upsertDocs([
      {
        path,
        folder: path.slice(0, Math.max(0, at)),
        book: path.includes('/') ? path.slice(0, path.indexOf('/')) : '',
        name: path.slice(at + 1),
        size: text.length,
        mtime: 1,
        meta: extractMeta(text, path.slice(at + 1)),
        links: extractLinkTargets(text, path),
        cards: extractCards(text),
      },
    ]);
  };
});

const DAY = 20_000;
const qa = (question: string) => `**Question:** ${question}\n\n**Answer:** Because of ${question.toLowerCase()}\n\n`;

function library() {
  write('Course/10-late.md', `# Late\n\n${qa('What comes tenth?')}`);
  write('Course/2-early.md', `# Early\n\n## Basics\n\n${qa('What comes second?')}${qa('What comes third?')}`);
  write('Other/a.md', `# Other\n\n${qa('What else is there?')}`);
}

describe('decks from the library', () => {
  it('lists cards in reading order, by folder, and spends the day’s new cards once', () => {
    library();
    expect(study.deckCards('', true).map((c) => c.path)).toEqual(['Course/2-early.md', 'Course/2-early.md', 'Course/10-late.md', 'Other/a.md']);
    expect(study.countCards('Course/2-early.md', true)).toBe(2);

    const before = study.studyOverview(DAY, true, 2);
    expect(before).toMatchObject({ ready: 2, streak: 0, answered: 0, recall: null });
    expect(before.decks.map((d) => [d.scope, d.counts.total, d.ready])).toEqual([
      ['Course', 3, 2],
      ['Other', 1, 1],
    ]);

    study.recordAnswer(study.deckCards('Course', true)[0]!, 'good', DAY);
    const after = study.studyOverview(DAY, true, 2);
    expect(after).toMatchObject({ ready: 1, streak: 1, answered: 1 });
    expect(after.week.reduce((a, b) => a + b)).toBe(1);
    // The next day it has its two new cards again, and what is due.
    expect(study.studyOverview(DAY + 3, true, 2).ready).toBe(3);
  });

  it('takes answers back, and puts back cards that were taken out', () => {
    library();
    const cards = study.deckCards('Course', true);
    let session = startSession(cards);
    session = answerInSession(session, 'again', study.recordAnswer(cards[0]!, 'again', DAY));
    study.takeOut(session.queue[0]!);
    session = dropFromSession(session);
    expect(study.countCards('Course', true)).toBe(2);
    expect(db.studyDays()).toEqual([{ day: DAY, answered: 1, recalled: 0, introduced: 1 }]);

    for (let left = 2; left > 0; left--) {
      const back = undoInSession(session)!;
      study.takeBack(back.undone, DAY);
      session = back.session;
    }
    expect(session.queue).toEqual(cards);
    expect(db.reviewsUnder()).toEqual([]);
    expect(db.studyDays()).toEqual([{ day: DAY, answered: 0, recalled: 0, introduced: 0 }]);

    study.takeOut(cards[0]!);
    expect(study.putBackAll('Course')).toBe(1);
    expect(study.deckCards('Course', true)).toEqual(cards);
  });

  it('loads questions and highlights, and says when a card’s source is gone', async () => {
    library();
    write('Other/b.md', '# Keys\n\n- First point\n- A hot key is one\n  everyone asks for.\n\nNext block.');
    const h = db.addHighlight('Other/b.md', { exact: 'hot key', prefix: 'First point\nA ', suffix: ' is one\neveryone', start: 14 }, 'blue');
    const cards = study.deckCards('Other', true);
    expect(cards).toHaveLength(2);
    expect(study.deckCards('Other', false)).toHaveLength(1);

    expect(await study.loadCard(cards[0]!)).toMatchObject({ prompt: 'Question', front: 'What else is there?', title: 'Other', highlight: null });
    const gap = await study.loadCard(cards[1]!);
    expect(gap).toMatchObject({ prompt: 'Fill the gap', title: 'Keys', highlight: h.id });
    // Its own sentence only, though the item is written over two lines.
    expect(gap!.front).toBe('A \\_\\_\\_\\_\\_\\_ is one everyone asks for.');

    db.deleteHighlight(h.id);
    expect(await study.loadCard(cards[1]!)).toBeNull();
  });
});

describe('the sentence around a highlight', () => {
  it('is not cut at decimals, and stops at the end of a block', () => {
    const text = passages('# Title\n\nUse 3.5 GB of cache memory (at most). Then stop.\n\n| a | b |\n|---|---|\n| cell | other |');
    expect(text).toBe('Title\nUse 3.5 GB of cache memory (at most). Then stop.\na b\n--- ---\ncell other');
    const quote = { exact: 'cache', prefix: '3.5 GB of ', suffix: ' memory', start: 20 };
    const card = highlightCard({ ...quote, id: '1', path: 'a.md', color: 'blue', note: '', createdAt: 0, updatedAt: 0 }, text);
    expect(card.front).toBe('Use 3.5 GB of \\_\\_\\_\\_\\_\\_ memory \\(at most\\).');
  });
});

describe('notes shown inside others', () => {
  it('reads them from the library, nested, without going in circles', async () => {
    const { loadEmbeds } = await import('@/lib/embeds');
    write('v/A.md', '![[B]]\n\n![[Nowhere]]');
    write('v/B.md', '# B\n\nInside.\n\n![[A]]\n\n![[sub/C#Part]]');
    write('v/sub/C.md', '# C\n\n## Part\n\nDeep.\n\n## Rest\n\nNo.');
    const embeds = await loadEmbeds('![[B]]\n\n![[Nowhere]]', 'v/A.md');
    expect(Object.keys(embeds!)).toEqual(['wiki:B']);
    const b = embeds!['wiki:B']!;
    expect(b).toMatchObject({ path: 'v/B.md', title: 'B' });
    expect(Object.values(b.embeds)).toEqual([expect.objectContaining({ title: 'C › Part', markdown: '## Part\n\nDeep.\n' })]);
    expect(await loadEmbeds('Nothing to show', 'v/A.md')).toBeNull();
  });
});

describe('when to back up', () => {
  it('counts from the first document, and stays quiet after a backup or “Later”', async () => {
    const { backupMade, backupState, snoozeBackup, startBackupClock } = await import('@/lib/backup-state');
    const { backupReminder } = await import('@/shared/backup-reminder');
    vi.useFakeTimers({ now: 0 });
    const due = () => backupReminder(backupState(), 30, 5, Date.now());
    const later = (days: number) => vi.advanceTimersByTime(days * 86_400_000);
    try {
      startBackupClock();
      expect(due()).toBeNull();
      later(8);
      startBackupClock();
      expect(due()).toBe('Your library has never been backed up.');
      snoozeBackup();
      expect(due()).toBeNull();
      later(8);
      expect(due()).not.toBeNull();
      backupMade();
      expect(due()).toBeNull();
      later(31);
      expect(due()).toBe('Your last backup was 4 weeks ago.');
    } finally {
      vi.useRealTimers();
    }
  });
});
