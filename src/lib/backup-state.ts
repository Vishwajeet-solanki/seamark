import { NO_BACKUPS, SNOOZE, type BackupState } from '@/shared/backup-reminder';

import { getKv, setKv } from './db';

/**
 * When the library was last backed up from this phone, for the reminder in
 * the library and the line in Settings (the rules are in
 * shared/backup-reminder.ts).
 */

const KEY = 'backup';

export function backupState(): BackupState {
  return { ...NO_BACKUPS, ...(getKv<Partial<BackupState>>(KEY) ?? {}) };
}

function patch(change: Partial<BackupState>) {
  setKv(KEY, { ...backupState(), ...change });
}

/** The library has something in it: the first reminder counts from here. */
export function startBackupClock() {
  if (backupState().since === null) patch({ since: Date.now() });
}

export function backupMade() {
  patch({ last: Date.now(), snoozedUntil: null });
}

/** "Later". */
export function snoozeBackup() {
  patch({ snoozedUntil: Date.now() + SNOOZE });
}
