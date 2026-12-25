import { describe, expect, it } from 'vitest';

import type { Highlight } from '@/shared/annotations';
import { escapeMarkdown, extractCards, highlightCard } from '@/shared/cards';
import { dayNumber, intervalFor, intervalLabel, nextIntervals, nextMemory, retrievability, type Grade, type Memory } from '@/shared/fsrs';
import {
  answerCard,
  answerInSession,
  buildQueue,
  countDeck,
  dropFromSession,
  forecast,
  readyCount,
  startSession,
  streak,
  undoInSession,
  type DeckCard,
  type Review,
} from '@/shared/study';

describe('the memory model (FSRS-6)', () => {
  it('matches the reference implementation over a run of answers', () => {
    // From ts-fsrs 5.x with default weights: [answer, days since the last one, stability, difficulty].
    const reference: [Grade, number, number, number][] = [
      ['good', 0, 2.3065, 2.1181],
      ['good', 2, 10.96433, 2.11121],
      ['good', 9, 41.46453, 2.10433],
      ['again', 30, 2.71238, 7.38998],
      ['good', 0, 2.71238, 7.37781],
      ['hard', 1, 3.93826, 8.2445],
      ['easy', 5, 14.2245, 7.64312],
      ['good', 40, 45.80662, 7.63071],
    ];
    let memory: Memory | null = null;
    for (const [grade, days, stability, difficulty] of reference) {
      memory = nextMemory(memory, days, grade);
      expect(memory.stability).toBeCloseTo(stability, 3);
      expect(memory.difficulty).toBeCloseTo(difficulty, 3);
    }
  });

  it('puts the chance of remembering at 90% when the stability has passed', () => {
    expect(retrievability(0, 10)).toBe(1);
    expect(retrievability(10, 10)).toBeCloseTo(0.9, 6);
    expect(retrievability(30, 10)).toBeCloseTo(0.8093881, 5);
  });

  it('spaces a new card by how well it went, and never waits less for a better answer', () => {
    expect(nextIntervals(null, 0)).toEqual({ again: 0, hard: 1, good: 2, easy: 8 });
    for (const stability of [0.2, 1, 3, 20, 400, 30_000]) {
      for (const days of [0, 1, 7, 60]) {
        const i = nextIntervals({ stability, difficulty: 5 }, days);
        expect(i.again).toBe(0);
        expect(i.hard).toBeGreaterThanOrEqual(1);
        expect(i.good).toBeGreaterThanOrEqual(i.hard);
        expect(i.easy).toBeGreaterThanOrEqual(i.good);
      }
    }
    expect(intervalFor(1e6)).toBe(365 * 5);
  });

  it('starts a new day at four in the morning, in the phone’s own time', () => {
    const india = -330;
    const evening = Date.UTC(2026, 11, 24, 17, 0); // 22:30 on the 24th in India
    const afterMidnight = Date.UTC(2026, 11, 24, 21, 0); // 02:30 on the 25th
    const morning = Date.UTC(2026, 11, 24, 23, 0); // 04:30 on the 25th
    expect(dayNumber(afterMidnight, india)).toBe(dayNumber(evening, india));
    expect(dayNumber(morning, india)).toBe(dayNumber(evening, india) + 1);
  });

  it('says intervals the way people do', () => {
    expect([0, 1, 5, 14, 45, 90, 365, 550].map(intervalLabel)).toEqual([
      'Soon',
      '1 day',
      '5 days',
      '2 weeks',
      '6 weeks',
      '3 months',
      '1 year',
      '1.5 years',
    ]);
  });
});

describe('cards from documents', () => {
  const cards = (md: string) => extractCards(md).map(({ front, back, section }) => ({ front, back, section }));

  it('finds a question and answer in a quote', () => {
    expect(
      cards('# Caching\n\n> **Question:** What is a stampede?\n>\n> **Answer:** Many requests rebuilding one entry.\n>\n> - They pile up.\n\nMore text.'),
    ).toEqual([
      { front: 'What is a stampede?', back: 'Many requests rebuilding one entry.\n\n- They pile up.', section: 'Caching' },
    ]);
  });

  it('finds them in plain text, numbered, shortened, or all in bold', () => {
    expect(cards('**Q1:** One?\n\n**A1:** First.\n\n**Q2: Two?**\n\n**A2:** Second.')).toEqual([
      { front: 'One?', back: 'First.', section: null },
      { front: 'Two?', back: 'Second.', section: null },
    ]);
    expect(cards('Q: What is 2 + 2?\nA: 4\n\nQ: And 3 + 3?\nA: 6')).toEqual([
      { front: 'What is 2 + 2?', back: '4', section: null },
      { front: 'And 3 + 3?', back: '6', section: null },
    ]);
  });

  it('takes a heading that asks, up to the next heading', () => {
    expect(cards('## Interview\n\n### Q1: Why Redis?\n\nIt is fast.\n\n### Q2: Why not?\n\n#### Answer\n\nMemory costs money.\n\n## Next\n\nOther.')).toEqual([
      { front: 'Why Redis?', back: 'It is fast.', section: 'Interview' },
      { front: 'Why not?', back: 'Memory costs money.', section: 'Interview' },
    ]);
  });

  it('reads Obsidian question callouts, folded or answered inside', () => {
    expect(cards('> [!question]- What does TTL stand for\n> Time to live.')).toEqual([
      { front: 'What does TTL stand for', back: 'Time to live.', section: null },
    ]);
    expect(cards('> [!faq] Which is faster?\n> Think first.\n>\n> > [!answer]-\n> > The cache.')).toEqual([
      { front: 'Which is faster?\n\nThink first.', back: 'The cache.', section: null },
    ]);
    // An open question with nothing to reveal is not a flashcard.
    expect(cards('> [!question] Open points\n> Should we shard?')).toEqual([]);
  });

  it('reads <details>, with the question in the summary or just above', () => {
    expect(cards('<details>\n<summary><b>Why 90%?</b></summary>\n\nIt balances effort.\n\n</details>')).toEqual([
      { front: 'Why 90%?', back: 'It balances effort.', section: null },
    ]);
    const quiz = '###### 1. What is logged?\n\n```js\nlog(1 + "1");\n```\n\n- A: `2`\n- B: `"11"`\n\n<details><summary>Answer</summary>\n\nB. The number becomes text.\n\n</details>\n\n---\n';
    expect(cards(quiz)).toEqual([
      { front: '1. What is logged?\n\n```js\nlog(1 + "1");\n```\n\n- A: `2`\n- B: `"11"`', back: 'B. The number becomes text.', section: '1. What is logged?' },
    ]);
  });

  it('keeps code in answers whole and ignores labels inside code', () => {
    const md = '**Question:** How?\n\n**Answer:** Like this:\n\n```md\n# Not a heading\n**Question:** not a question\n```\n\n## After';
    expect(cards(md)).toEqual([
      { front: 'How?', back: 'Like this:\n\n```md\n# Not a heading\n**Question:** not a question\n```', section: null },
    ]);
  });

  it('leaves ordinary documents alone', () => {
    expect(cards('# Notes\n\nIs this a question? Yes. **A.** is an option.\n\n- A: one\n- B: two')).toEqual([]);
    expect(cards('**Question:** never answered\n\n## Next\n\nText')).toEqual([]);
  });

  it('gives a card the same id wherever it moves, and tells repeats apart', () => {
    const one = extractCards('**Q:** Same?\n\n**A:** Yes.')[0]!;
    const moved = extractCards('# New title\n\nIntro.\n\n> **Q:** same?\n>\n> **A:** Now different.')[0]!;
    expect(moved.id).toBe(one.id);
    const twice = extractCards('Q: Same?\nA: 1\n\nQ: Same?\nA: 2');
    expect(new Set(twice.map((c) => c.id)).size).toBe(2);
  });
});

describe('cards from highlights', () => {
  const highlight = (over: Partial<Highlight>): Highlight => ({
    id: 'x',
    path: 'a.md',
    exact: 'write-through cache',
    prefix: 'uarantee is wanted most, a ',
    suffix: ' updates both stores at once. Ot',
    start: 100,
    color: 'yellow',
    note: '',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  });

  it('asks a note about its words', () => {
    const card = highlightCard(highlight({ note: 'Which cache never goes stale?' }));
    expect(card).toEqual({ prompt: 'note', front: 'Which cache never goes stale?', back: '> write\\-through cache' });
  });

  it('turns a short highlight into a gap in its whole sentence', () => {
    const text = 'Caches differ. When the guarantee is wanted most, a write-through cache updates both stores at once. Others wait.';
    const card = highlightCard(highlight({}), text);
    expect(card.prompt).toBe('gap');
    expect(card.front).toBe('When the guarantee is wanted most, a \\_\\_\\_\\_\\_\\_ updates both stores at once.');
    expect(card.back).toContain('**write\\-through cache**');
  });

  it('falls back to the context kept with the highlight', () => {
    expect(highlightCard(highlight({})).front).toContain('is wanted most, a \\_');
  });

  it('asks how a long passage goes on', () => {
    const card = highlightCard(highlight({ exact: `Cache invalidation is hard because nobody knows ${'who else is reading '.repeat(6)}` }));
    expect(card.prompt).toBe('recall');
    expect(card.front).toBe('Cache invalidation is hard because nobody knows …');
  });

  it('shows Markdown characters in highlights as they are', () => {
    expect(escapeMarkdown('a*b_c [x](y)\n1. z')).toBe('a\\*b\\_c \\[x\\]\\(y\\)\n1\\. z');
  });
});

const TODAY = 20_000;
const review = (over: Partial<Review>): Review => ({
  path: 'a.md',
  card: 'c',
  due: TODAY,
  stability: 5,
  difficulty: 5,
  reps: 2,
  lapses: 0,
  last: TODAY - 5,
  introduced: TODAY - 10,
  suspended: false,
  updatedAt: 0,
  ...over,
});
const card = (id: string, r: Partial<Review> | null = null): DeckCard => ({
  path: 'a.md',
  id,
  position: 0,
  review: r ? review({ card: id, ...r }) : null,
});

describe('a study session', () => {
  const deck = [
    card('new1'),
    card('due1', { last: TODAY - 6 }),
    card('later', { due: TODAY + 3 }),
    card('due2', { last: TODAY - 60 }),
    card('new2'),
    card('off', { suspended: true }),
    card('new3'),
  ];

  it('counts what there is', () => {
    const counts = countDeck(deck, TODAY);
    expect(counts).toEqual({ total: 6, due: 2, fresh: 3, known: 0, suspended: 1 });
    expect(readyCount(counts, 2)).toBe(4);
    expect(readyCount(counts, -1)).toBe(2);
  });

  it('shows the likeliest forgotten first and spreads new cards among them', () => {
    const ids = buildQueue(deck, TODAY, 2).map((c) => c.id);
    expect(ids).toHaveLength(4);
    expect(ids.indexOf('due2')).toBeLessThan(ids.indexOf('due1'));
    expect(ids.indexOf('new1')).toBeLessThan(ids.indexOf('new2'));
    expect(ids).not.toContain('off');
    expect(buildQueue(deck, TODAY, 0).map((c) => c.id)).toEqual(['due2', 'due1']);
  });

  it('brings a missed card back in the same sitting, then lets it go', () => {
    let s = startSession(buildQueue(deck, TODAY, 3));
    const missed = s.queue[0]!;
    const total = s.queue.length;
    const first = answerCard(missed, 'again', TODAY, 1);
    expect(first).toMatchObject({ due: TODAY, lapses: 1 });
    s = answerInSession(s, 'again', first);
    expect(s.queue).toHaveLength(total);
    expect(s.queue[4]!.id).toBe(missed.id);
    expect(s.done).toBe(0);

    while (s.queue.length) {
      const showing = s.queue[0]!;
      const after = answerCard(showing, 'good', TODAY, 1);
      expect(after.due).toBeGreaterThan(TODAY);
      s = answerInSession(s, 'good', after);
    }
    expect(s).toMatchObject({ done: total, answered: total + 1, recalled: total });
  });

  it('takes answers back one at a time', () => {
    const start = startSession(buildQueue(deck, TODAY, 1));
    const one = answerInSession(start, 'good', answerCard(start.queue[0]!, 'good', TODAY, 1));
    const two = dropFromSession(one);
    const back = undoInSession(two)!;
    expect(back.undone.grade).toBeNull();
    expect(back.session.queue).toEqual(one.queue);
    const all = undoInSession(back.session)!;
    expect(all.undone.card.id).toBe(start.queue[0]!.id);
    expect(all.session).toEqual(start);
    expect(undoInSession(start)).toBeNull();
  });

  it('counts the streak and the week ahead', () => {
    const day = (d: number, answered = 3) => ({ day: d, answered, recalled: 1, introduced: 0 });
    expect(streak([day(TODAY - 2), day(TODAY - 1), day(TODAY)], TODAY)).toBe(3);
    expect(streak([day(TODAY - 2), day(TODAY - 1)], TODAY)).toBe(2);
    expect(streak([day(TODAY - 3)], TODAY)).toBe(0);
    expect(forecast([card('a', { due: TODAY - 9 }), card('b', { due: TODAY + 2 }), card('c')], TODAY, 3)).toEqual([1, 0, 1]);
  });
});
