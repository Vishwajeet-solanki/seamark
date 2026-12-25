import { timeAgo } from './drafts';

/**
 * When to suggest a backup. Everything lives on the phone and there is no
 * account, so a lost phone means lost notes; a quiet line in the library now
 * and then is the only thing standing in the way of that. Pure.
 */

/** Days between reminders; 0 turns them off. */
export const BACKUP_EVERY = [0, 7, 30, 90] as const;
export const DEFAULT_BACKUP_EVERY = 30;

const DAY = 86_400_000;
/** A new library is left alone this long, and "Later" means this long. */
export const FIRST_REMINDER = 7 * DAY;
export const SNOOZE = 7 * DAY;

export interface BackupState {
  /** When the last backup was made here, if ever. */
  last: number | null;
  /** When the library first had something in it. */
  since: number | null;
  /** "Later" was chosen: nothing before this. */
  snoozedUntil: number | null;
}

export const NO_BACKUPS: BackupState = { last: null, since: null, snoozedUntil: null };

/** The reminder to show, or null when it isn't time (or there is nothing to lose). */
export function backupReminder(state: BackupState, every: number, documents: number, now: number): string | null {
  if (!every || !documents) return null;
  if (state.snoozedUntil !== null && now < state.snoozedUntil) return null;
  if (state.last !== null) {
    return now - state.last >= every * DAY ? `Your last backup was ${timeAgo(state.last, now)}.` : null;
  }
  return state.since !== null && now - state.since >= FIRST_REMINDER ? 'Your library has never been backed up.' : null;
}
