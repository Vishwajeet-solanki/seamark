/**
 * Unsaved writing, kept safe while it is being written. The editor stores a
 * draft every few seconds and when the app goes to the background; opening
 * the document again offers it back. Pure.
 */

export interface Draft {
  path: string;
  text: string;
  /** Fingerprint of the document the draft was written over (see shared/hash). */
  base: string;
  updatedAt: number;
}

/** How often unsaved writing is stored while typing, in milliseconds. */
export const DRAFT_EVERY = 2500;

export type DraftOffer = 'none' | 'restore' | 'conflict';

/**
 * What to do with a stored draft when its document is opened: nothing (it
 * says what the document says), offer it back, or offer it with a warning
 * that the document has changed since.
 */
export function draftOffer(draft: Draft | null, text: string, fingerprint: string): DraftOffer {
  if (!draft || draft.text === text) return 'none';
  return draft.base === fingerprint ? 'restore' : 'conflict';
}

/** "just now", "5 minutes ago", "yesterday", "3 weeks ago". */
export function timeAgo(then: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - then) / 60_000);
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return say(minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return say(hours, 'hour');
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 14) return say(days, 'day');
  if (days < 60) return say(Math.floor(days / 7), 'week');
  if (days < 365) return say(Math.floor(days / 30.4), 'month');
  return say(Math.floor(days / 365), 'year');
}
