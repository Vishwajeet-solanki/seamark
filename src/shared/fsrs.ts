/**
 * When to show a flashcard again: FSRS-6 (the Free Spaced Repetition
 * Scheduler, open-spaced-repetition), with its published default weights.
 * Pure.
 *
 * Each card carries two numbers. `stability` is how many days it takes for
 * the chance of remembering it to fall to 90%; `difficulty` (1–10) is how
 * hard the card has proved. Every answer updates both, and the next review is
 * put on the day the chance reaches 90%.
 *
 * Everything counts in whole days: a card due on a day is due from that
 * morning. The day turns over at 4 in the morning, so a late evening's
 * studying still belongs to the evening.
 */

export type Grade = 'again' | 'hard' | 'good' | 'easy';
export const GRADES: readonly Grade[] = ['again', 'hard', 'good', 'easy'];

export interface Memory {
  stability: number;
  difficulty: number;
}

/** FSRS-6 default weights. */
const W = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425,
  0.0912, 0.0658, 0.1542,
] as const;

const DECAY = -W[20];
const FACTOR = Math.pow(0.9, 1 / DECAY) - 1;
const MIN_STABILITY = 0.001;
const MAX_STABILITY = 36_500;
/** Longest wait between reviews: a document is rarely worth a card for longer. */
export const MAX_INTERVAL = 365 * 5;

const RATING: Record<Grade, number> = { again: 1, hard: 2, good: 3, easy: 4 };

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** The chance of still remembering a card `days` after its last review. */
export function retrievability(days: number, stability: number): number {
  return Math.pow(1 + (FACTOR * Math.max(0, days)) / stability, DECAY);
}

const initialDifficulty = (g: number) => W[4] - Math.exp((g - 1) * W[5]) + 1;

function nextDifficulty(d: number, g: number): number {
  const moved = d + (-W[6] * (g - 3) * (10 - d)) / 9;
  return clamp(W[7] * initialDifficulty(4) + (1 - W[7]) * moved, 1, 10);
}

function afterRecall(d: number, s: number, r: number, g: number): number {
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  const growth = Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * hard * easy;
  return clamp(s * (1 + growth), MIN_STABILITY, MAX_STABILITY);
}

function afterForgetting(d: number, s: number, r: number): number {
  const next = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]);
  // Forgetting never makes a card more stable than it was.
  return clamp(Math.min(next, s / Math.exp(W[17] * W[18])), MIN_STABILITY, MAX_STABILITY);
}

/** A second look at a card on the same day. */
function sameDay(s: number, g: number): number {
  const growth = Math.pow(s, -W[19]) * Math.exp(W[17] * (g - 3 + W[18]));
  return clamp(s * (g >= 2 ? Math.max(growth, 1) : growth), MIN_STABILITY, MAX_STABILITY);
}

/** What a card's memory becomes when it is answered `days` after its last review (null: never seen). */
export function nextMemory(memory: Memory | null, days: number, grade: Grade): Memory {
  const g = RATING[grade];
  if (!memory) return { stability: Math.max(W[g - 1]!, 0.1), difficulty: clamp(initialDifficulty(g), 1, 10) };
  const { stability: s, difficulty: d } = memory;
  const difficulty = nextDifficulty(d, g);
  if (days < 1) return { stability: sameDay(s, g), difficulty };
  const r = retrievability(days, s);
  return { stability: g === 1 ? afterForgetting(d, s, r) : afterRecall(d, s, r, g), difficulty };
}

/** Days until the chance of remembering falls to 90%. */
export function intervalFor(stability: number): number {
  return clamp(Math.round(stability), 1, MAX_INTERVAL);
}

/**
 * The wait each answer leads to, in days. "Again" is 0: the card comes back
 * in the same session. A better answer never waits less than a worse one.
 */
export function nextIntervals(memory: Memory | null, days: number): Record<Grade, number> {
  const wait = (grade: Grade) => intervalFor(nextMemory(memory, days, grade).stability);
  const good = wait('good');
  const hard = Math.min(wait('hard'), good);
  const goodAfterHard = Math.min(MAX_INTERVAL, Math.max(good, hard + 1));
  return {
    again: 0,
    hard,
    good: goodAfterHard,
    easy: Math.min(MAX_INTERVAL, Math.max(wait('easy'), goodAfterHard + 1)),
  };
}

const DAY = 86_400_000;
const DAY_STARTS_AT = 4 * 3_600_000;

/** The day a moment belongs to, numbered from 1970, in the phone's own time zone. */
export function dayNumber(time: number, zoneOffsetMinutes = new Date(time).getTimezoneOffset()): number {
  return Math.floor((time - zoneOffsetMinutes * 60_000 - DAY_STARTS_AT) / DAY);
}

/** "Soon", "1 day", "3 weeks": how long until a card comes back. */
export function intervalLabel(days: number): string {
  if (days <= 0) return 'Soon';
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (days < 14) return say(days, 'day');
  if (days < 60) return say(Math.round(days / 7), 'week');
  if (days < 365) return say(Math.round(days / 30.4), 'month');
  const years = Math.round((days / 365) * 2) / 2;
  return `${years} year${years === 1 ? '' : 's'}`;
}
