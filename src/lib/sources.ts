import { Directory, File, Paths } from 'expo-file-system';

import { codeloadZipUrl, fileNameFromUrl, rawUrlFor, type GitHubRepoRef } from '@/shared/github';
import { hashBytes, hashText } from '@/shared/hash';
import { basename, isDocName } from '@/shared/paths';
import { describeUpdate, hasChanges, planUpdate, type SourceFiles, type UpdatePlan } from '@/shared/sync-plan';
import { planZipImport } from '@/shared/zip-plan';

import { allSources, deleteDocs, getSource, saveSource, type SourceRow } from './db';
import { writeLibraryFile } from './import/common';
import { readZipEntries, zipComment } from './import/zip';
import { entryKind } from './library-fs';
import { fileAt } from './storage';

/**
 * Where imported folders and documents came from, and bringing them up to
 * date: a GitHub repository (or one folder of it) or a document from a link.
 *
 * Seamark remembers each imported file's fingerprint. An update writes what
 * changed at the source; documents edited in Seamark meanwhile are never
 * overwritten without asking (they come back as conflicts).
 */

export interface RepoSpec {
  owner: string;
  repo: string;
  branch: string;
  subdir: string | null;
}

export interface LinkSpec {
  url: string;
}

function repoSpec(source: SourceRow): RepoSpec {
  const s = source.spec;
  return {
    owner: String(s.owner ?? ''),
    repo: String(s.repo ?? ''),
    branch: String(s.branch ?? 'main'),
    subdir: typeof s.subdir === 'string' && s.subdir ? s.subdir : null,
  };
}

/** Where a source points, for people: "github.com/owner/repo › docs", a link, a phone folder. */
export function describeSource(source: SourceRow): string {
  if (source.kind === 'github') {
    const r = repoSpec(source);
    return `github.com/${r.owner}/${r.repo}${r.subdir ? ` › ${r.subdir}` : ''}`;
  }
  if (source.kind === 'linked') return `Phone folder “${String(source.spec.name ?? 'folder')}”`;
  return String(source.spec.url ?? '').replace(/^https?:\/\//, '');
}

const fingerprints = (files: Record<string, string>): SourceFiles =>
  Object.fromEntries(Object.entries(files).map(([path, hash]) => [path, { hash }]));

/** Remembers that `folder` was imported from a repository, with what was written. */
export function recordRepoSource(folder: string, spec: RepoSpec, revision: string | null, files: Record<string, string>) {
  const now = Date.now();
  saveSource({ path: folder, kind: 'github', spec: { ...spec }, revision, files: fingerprints(files), addedAt: now, checkedAt: now, updatedAt: now });
}

/** Remembers that the document at `path` was downloaded from `url`. */
export function recordLinkSource(path: string, url: string, text: string) {
  const now = Date.now();
  const hash = hashText(text);
  saveSource({ path, kind: 'url', spec: { url }, revision: hash, files: { [basename(path)]: { hash } }, addedAt: now, checkedAt: now, updatedAt: now });
}

/** A source already in the library for this repository folder (to update instead of importing twice). */
export function findRepoSource(ref: GitHubRepoRef): SourceRow | null {
  const subdir = ref.subdir?.replace(/^\/+|\/+$/g, '') || null;
  return (
    allSources().find((s) => {
      if (s.kind !== 'github') return false;
      const r = repoSpec(s);
      return (
        r.owner.toLowerCase() === ref.owner.toLowerCase() &&
        r.repo.toLowerCase() === ref.repo.toLowerCase() &&
        (r.subdir ?? null) === subdir &&
        (!ref.branch || r.branch === ref.branch) &&
        entryKind(s.path) === 'folder'
      );
    }) ?? null
  );
}

/** A document already in the library for this link. */
export function findLinkSource(url: string): SourceRow | null {
  const raw = rawUrlFor(url.trim());
  return allSources().find((s) => s.kind === 'url' && rawUrlFor(String(s.spec.url ?? '')) === raw && entryKind(s.path) === 'file') ?? null;
}

export type CheckStatus = 'current' | 'available' | 'unknown';

export interface CheckResult {
  status: CheckStatus;
  message: string;
}

const GITHUB_HEADERS = { Accept: 'application/vnd.github.sha' };

/** Asks the source whether it changed, without downloading it (when the source can say). */
export async function checkSource(path: string): Promise<CheckResult> {
  const source = getSource(path);
  if (!source || source.kind === 'linked') throw new Error('This isn’t an imported folder.');
  const stamp = (status: CheckStatus, message: string): CheckResult => {
    saveSource({ ...source, checkedAt: Date.now() });
    return { status, message };
  };

  if (source.kind === 'github') {
    const r = repoSpec(source);
    let response: Response;
    try {
      response = await fetch(`https://api.github.com/repos/${r.owner}/${r.repo}/commits/${encodeURIComponent(r.branch)}`, {
        headers: GITHUB_HEADERS,
      });
    } catch {
      throw new Error('Couldn’t reach GitHub. Check your connection.');
    }
    if (response.status === 404) throw new Error(`${r.owner}/${r.repo} (${r.branch}) is no longer public, or was renamed.`);
    // Rate-limited (60 checks an hour without an account): the download itself will tell.
    if (!response.ok) return stamp('unknown', 'GitHub didn’t say. Update anyway to compare.');
    const sha = (await response.text()).trim();
    if (source.revision && sha === source.revision) return stamp('current', 'Up to date.');
    return stamp('available', 'There are changes on GitHub.');
  }

  const text = await fetchLinkText(String(source.spec.url ?? ''));
  return hashText(text) === source.revision ? stamp('current', 'Up to date.') : stamp('available', 'The document changed at its link.');
}

async function fetchLinkText(url: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(rawUrlFor(url), { headers: { Accept: 'text/markdown, text/plain;q=0.9, */*;q=0.5' } });
  } catch {
    throw new Error('Couldn’t reach that address. Check your connection.');
  }
  if (!response.ok) throw new Error(`The server answered ${response.status}.`);
  return response.text();
}

export type ConflictChoice = 'replace' | 'keep' | 'cancel';

export interface UpdateOptions {
  onStage?: (label: string) => void;
  /** Documents edited in Seamark that also changed at the source: replace them, keep them, or stop. */
  onConflicts?: (paths: string[]) => Promise<ConflictChoice>;
}

export interface UpdateReport {
  changed: boolean;
  message: string;
  /** Library paths of documents written or removed (for re-indexing). */
  touched: string[];
}

/**
 * Brings a GitHub folder or a linked document up to date with its source.
 * Plans the change first (see shared/sync-plan), asks about conflicts, then writes.
 */
export async function updateSource(path: string, options: UpdateOptions = {}): Promise<UpdateReport> {
  const source = getSource(path);
  if (!source || source.kind === 'linked') throw new Error('This isn’t an imported folder.');
  return source.kind === 'github' ? updateRepo(source, options) : updateLink(source, options);
}

async function updateLink(source: SourceRow, { onConflicts }: UpdateOptions): Promise<UpdateReport> {
  const text = await fetchLinkText(String(source.spec.url ?? ''));
  const next = hashText(text);
  const now = Date.now();
  if (next === source.revision) {
    saveSource({ ...source, checkedAt: now });
    return { changed: false, message: 'Already up to date.', touched: [] };
  }
  const file = fileAt(source.path);
  const local = file.exists ? hashText(await file.text()) : null;
  if (local !== null && local !== source.revision && local !== next) {
    const choice = (await onConflicts?.([source.path])) ?? 'keep';
    if (choice === 'cancel') return { changed: false, message: 'Update cancelled.', touched: [] };
    if (choice === 'keep') {
      // The source moved on; remember that, so the same change isn't offered again.
      saveSource({ ...source, revision: next, files: { [basename(source.path)]: { hash: next } }, checkedAt: now });
      return { changed: false, message: 'Kept your edited version.', touched: [] };
    }
  }
  writeLibraryFile(source.path, text);
  saveSource({ ...source, revision: next, files: { [basename(source.path)]: { hash: next } }, checkedAt: now, updatedAt: now });
  return { changed: true, message: `Updated “${fileNameFromUrl(rawUrlFor(String(source.spec.url ?? '')))}”.`, touched: [source.path] };
}

async function downloadRepo(spec: RepoSpec): Promise<Uint8Array> {
  const cache = new Directory(Paths.cache, 'imports');
  if (!cache.exists) cache.create({ intermediates: true, idempotent: true });
  const target = new File(cache, `${spec.owner}-${spec.repo}-${Date.now()}.zip`);
  let zip: File;
  try {
    zip = await File.downloadFileAsync(codeloadZipUrl({ ...spec }, spec.branch), target);
  } catch {
    if (target.exists) target.delete();
    throw new Error(`Couldn’t download ${spec.owner}/${spec.repo} (${spec.branch}).`);
  }
  try {
    return await zip.bytes();
  } finally {
    if (zip.exists) zip.delete();
  }
}

async function updateRepo(source: SourceRow, { onStage, onConflicts }: UpdateOptions): Promise<UpdateReport> {
  const spec = repoSpec(source);
  onStage?.(`Downloading ${spec.owner}/${spec.repo}…`);
  const bytes = await downloadRepo(spec);
  const revision = zipComment(bytes);
  const now = Date.now();
  if (revision && revision === source.revision) {
    saveSource({ ...source, checkedAt: now });
    return { changed: false, message: 'Already up to date.', touched: [] };
  }

  onStage?.('Comparing…');
  const { entries } = readZipEntries(bytes);
  const plan0 = planZipImport([...entries.keys()], { archiveName: spec.repo, keepWrapperName: false, subdir: spec.subdir });
  const incomingBytes = new Map(plan0.files.map((f) => [f.path, entries.get(f.entry)!]));
  const incoming = Object.fromEntries([...incomingBytes].map(([rel, data]) => [rel, hashBytes(data)]));
  const imported = Object.fromEntries(Object.entries(source.files).flatMap(([rel, stamp]) => (stamp.hash ? [[rel, stamp.hash]] : [])));

  const local: Record<string, string | null> = {};
  for (const rel of new Set([...Object.keys(imported), ...Object.keys(incoming)])) {
    const file = fileAt(`${source.path}/${rel}`);
    local[rel] = file.exists ? hashBytes(await file.bytes()) : null;
  }
  const plan = planUpdate(imported, local, incoming);

  let replaceConflicts = false;
  if (plan.conflicts.length) {
    const choice = (await onConflicts?.(plan.conflicts.map((rel) => `${source.path}/${rel}`))) ?? 'keep';
    if (choice === 'cancel') return { changed: false, message: 'Update cancelled.', touched: [] };
    replaceConflicts = choice === 'replace';
  }

  onStage?.('Updating…');
  const touched = applyRepoPlan(source.path, plan, incomingBytes, replaceConflicts);
  // From now on, "what was imported" is what the source has today (edits kept here stay edits).
  const files: SourceFiles = Object.fromEntries(Object.entries(incoming).map(([rel, hash]) => [rel, { hash }]));
  saveSource({ ...source, revision: revision ?? source.revision, files, checkedAt: now, updatedAt: hasChanges(plan) ? now : source.updatedAt });
  return {
    changed: touched.length > 0,
    message: hasChanges(plan) ? `Updated: ${describeUpdate(plan, replaceConflicts ? plan.conflicts.length : 0)}.` : 'Already up to date.',
    touched,
  };
}

/** Writes and removes what a plan says, inside `folder`. Returns the library paths touched. */
export function applyRepoPlan(folder: string, plan: UpdatePlan, incoming: Map<string, Uint8Array>, replaceConflicts: boolean): string[] {
  const touched: string[] = [];
  const write = [...plan.add, ...plan.update, ...(replaceConflicts ? plan.conflicts : [])];
  for (const rel of write) {
    const data = incoming.get(rel);
    if (!data) continue;
    writeLibraryFile(`${folder}/${rel}`, data);
    touched.push(`${folder}/${rel}`);
  }
  const removed: string[] = [];
  for (const rel of plan.remove) {
    const file = fileAt(`${folder}/${rel}`);
    try {
      if (file.exists) file.delete();
      removed.push(`${folder}/${rel}`);
    } catch {
      // still there; the next update tries again
    }
  }
  // Gone from the index too; highlights stay, in case the document comes back.
  deleteDocs(removed.filter(isDocName));
  return [...touched, ...removed];
}
