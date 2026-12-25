/**
 * What to do when an imported folder's source changes. Pure, so the rules
 * can be tested without a network or a phone.
 *
 * Paths here are relative to the imported folder ("docs/intro.md").
 */

import type { TickRecord } from './tasks';

/** A file as Seamark last saw it at its source. */
export interface SourceStamp {
  /** Fingerprint of the content Seamark wrote (see shared/hash). */
  hash?: string;
  size?: number;
  /** Modification time at the source (linked phone folders). */
  mtime?: number;
  /** Where the original is (linked phone folders: its document URI, for saving edits back). */
  uri?: string;
  /** Checklist items ticked in Seamark since, when nothing else was changed (see shared/tasks). */
  ticks?: TickRecord;
}

export type SourceFiles = Record<string, SourceStamp>;

export interface UpdatePlan {
  /** New at the source (or brought back because the source changed them): write. */
  add: string[];
  /** Changed at the source, untouched here: overwrite. */
  update: string[];
  /** Gone from the source, untouched here: delete. */
  remove: string[];
  /** Changed at the source *and* edited in Seamark (or a different file is in the way). */
  conflicts: string[];
  /** Edited in Seamark but gone from the source: kept. */
  kept: string[];
  unchanged: number;
}

/**
 * Re-downloading a repository or a link: compare what was imported, what is
 * in the library now, and what the source has today.
 *
 *  - `imported`: the fingerprints Seamark wrote last time.
 *  - `local`: the fingerprints of those paths (and the incoming ones) in the library now; null = missing.
 *  - `incoming`: the source's files today.
 *
 * Edits made in Seamark are never overwritten silently: they come back as
 * conflicts for the reader to decide. A file deleted in Seamark stays deleted
 * unless the source changed it since.
 */
export function planUpdate(
  imported: Record<string, string>,
  local: Record<string, string | null>,
  incoming: Record<string, string>,
): UpdatePlan {
  const plan: UpdatePlan = { add: [], update: [], remove: [], conflicts: [], kept: [], unchanged: 0 };
  for (const [path, next] of Object.entries(incoming)) {
    const before = imported[path];
    const now = local[path] ?? null;
    if (before === undefined) {
      // New at the source.
      if (now === null) plan.add.push(path);
      else if (now === next) plan.unchanged++;
      else plan.conflicts.push(path);
      continue;
    }
    if (next === before) {
      plan.unchanged++; // the source didn't change it (whatever happened here stays)
      continue;
    }
    if (now === null) plan.add.push(path);
    else if (now === next) plan.unchanged++;
    else if (now === before) plan.update.push(path);
    else plan.conflicts.push(path);
  }
  for (const [path, before] of Object.entries(imported)) {
    if (path in incoming) continue;
    const now = local[path] ?? null;
    if (now === null) continue;
    if (now === before) plan.remove.push(path);
    else plan.kept.push(path);
  }
  for (const list of [plan.add, plan.update, plan.remove, plan.conflicts, plan.kept]) list.sort();
  return plan;
}

export function hasChanges(plan: UpdatePlan): boolean {
  return plan.add.length + plan.update.length + plan.remove.length + plan.conflicts.length > 0;
}

/** "3 new, 2 updated, 1 removed" — what an update did, for a message. */
export function describeUpdate(plan: Pick<UpdatePlan, 'add' | 'update' | 'remove'>, conflictsTaken = 0): string {
  const parts: string[] = [];
  if (plan.add.length) parts.push(`${plan.add.length} new`);
  if (plan.update.length + conflictsTaken) parts.push(`${plan.update.length + conflictsTaken} updated`);
  if (plan.remove.length) parts.push(`${plan.remove.length} removed`);
  return parts.join(', ') || 'nothing changed';
}

export interface MirrorPlan {
  add: string[];
  change: string[];
  remove: string[];
}

/**
 * A linked phone folder: the folder on the phone is the original, Seamark
 * keeps a copy. Anything whose size or modification time moved is copied
 * again; anything that disappeared there disappears here.
 */
export function planMirror(previous: SourceFiles, current: SourceFiles, presentHere: (path: string) => boolean): MirrorPlan {
  const plan: MirrorPlan = { add: [], change: [], remove: [] };
  for (const [path, stamp] of Object.entries(current)) {
    const before = previous[path];
    if (!before || !presentHere(path)) plan.add.push(path);
    else if (before.size !== stamp.size || before.mtime !== stamp.mtime) plan.change.push(path);
  }
  for (const path of Object.keys(previous)) {
    if (!(path in current) && presentHere(path)) plan.remove.push(path);
  }
  for (const list of [plan.add, plan.change, plan.remove]) list.sort();
  return plan;
}
