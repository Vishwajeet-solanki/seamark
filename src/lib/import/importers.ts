import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File } from 'expo-file-system';
import type { ResolvedSharePayload } from 'expo-sharing';
import { Platform } from 'react-native';

import { fileNameFromUrl, parseGitHubFile, parseGitHubRepo, rawUrlFor, repoApiUrl } from '@/shared/github';
import { childPath, homeForSingleDoc } from '@/shared/library-rules';
import { extractMeta } from '@/shared/md-meta';
import { isDocName, safeFileName, stripExtension } from '@/shared/paths';
import { looksLikeZip } from '@/shared/zip-plan';

import { downloadRepoZip, fetchPrivateFile, githubFetch, notFoundMessage } from '../github';
import { githubAccount } from '../github-token';
import { ensureFolder, freeChildName } from '../library-fs';
import { recordLinkSource, recordRepoSource } from '../sources';
import { dirAt, libraryRoot } from '../storage';
import { copyIntoLibrary, freePath, ImportError, MAX_DEPTH, isImportable, writeLibraryFile, type ImportResult } from './common';
import { importZipBytes, zipComment } from './zip';

export { ImportError, type ImportResult } from './common';

/**
 * Every importer takes `into`: the library folder it was started from ("" =
 * the top level). Archives, folders and repositories become a folder inside
 * `into`; a lone document goes into `into`, or into Unclassified when added
 * at the top level.
 */


function isZipName(name: string) {
  return /\.zip$/i.test(name);
}

/** Text has no NUL bytes; images, PDFs and other binaries almost always do, early on. */
function looksLikeText(bytes: Uint8Array): boolean {
  const n = Math.min(bytes.length, 8192);
  for (let i = 0; i < n; i++) if (bytes[i] === 0) return false;
  return true;
}

function emptyResult(): ImportResult {
  return { docs: [], folder: null, skipped: 0 };
}

function merge(into: ImportResult, add: ImportResult) {
  into.docs.push(...add.docs);
  into.folder = add.folder ?? into.folder;
  into.skipped += add.skipped;
}

/** Saves one document's text into `into` (or Unclassified). */
function saveDocument(name: string, text: string, into: string): string {
  const home = homeForSingleDoc(into);
  ensureFolder(home);
  const path = freePath(home, name);
  writeLibraryFile(path, text);
  return path;
}

/** Imports one file, whatever it is: an archive (by its bytes), a document, or something to skip. */
async function importOneFile(file: File, displayName: string | null, into: string): Promise<ImportResult> {
  const name = displayName || file.name || 'Document';
  const bytes = isZipName(name) || !isDocName(name) ? await file.bytes() : null;
  if (bytes && looksLikeZip(bytes)) {
    return importZipBytes(bytes, { into, archiveName: stripExtension(name) || 'Archive' });
  }
  // A .zip that is not an archive, or binary content shared under a generic type, is not a document.
  if (bytes && (isZipName(name) || !looksLikeText(bytes))) return { ...emptyResult(), skipped: 1 };
  if (isDocName(name) || bytes) {
    // A document, or an unnamed share (content:// with no extension) that is not an archive.
    const fileName = isDocName(name) ? name : `${safeFileName(stripExtension(name), 'Document')}.md`;
    const home = homeForSingleDoc(into);
    ensureFolder(home);
    const path = freePath(home, fileName);
    await copyIntoLibrary(file, path);
    return { docs: [path], folder: null, skipped: 0 };
  }
  return { ...emptyResult(), skipped: 1 };
}

/** Reports what a long import is doing (shown over the app once the user has picked something). */
export type ImportStage = (label: string) => void;

interface PickedFile {
  file: File;
  name: string;
}

/**
 * The system file picker. Every file type is selectable, because many
 * providers label .md files as generic data (and Seamark checks what it gets
 * anyway). Picked files arrive as copies in the app's cache, so no long-lived
 * permission is needed and providers that only serve a file while the picker
 * is open are read in time. Errors are reported; only a real cancel is quiet.
 */
async function pickFiles(multiple: boolean): Promise<PickedFile[] | null> {
  const picked = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple, copyToCacheDirectory: true });
  if (picked.canceled || !picked.assets?.length) return null;
  return picked.assets.map((asset) => {
    const file = new File(asset.uri);
    return { file, name: asset.name || file.name || 'Document' };
  });
}

/** Drops the picker's cache copies once they have been imported. */
function discardPicked(picked: PickedFile[]) {
  for (const { file } of picked) {
    try {
      if (file.exists) file.delete();
    } catch {
      // the cache is cleared by the system eventually
    }
  }
}

/** Lets the user pick documents (or zip archives) and copies them into the library. */
export async function importFiles(into = '', onStage?: ImportStage): Promise<ImportResult | null> {
  const picked = await pickFiles(true);
  if (!picked) return null;
  onStage?.(picked.length === 1 ? 'Adding the document…' : `Adding ${picked.length} files…`);
  const result = emptyResult();
  let problem: ImportError | null = null;
  try {
    for (const { file, name } of picked) {
      try {
        merge(result, await importOneFile(file, name, into));
      } catch (err) {
        // One unreadable archive shouldn't undo the rest of the pick.
        if (!(err instanceof ImportError)) throw err;
        problem = err;
        result.skipped++;
      }
    }
  } finally {
    discardPicked(picked);
  }
  if (!result.docs.length) {
    throw problem ?? new ImportError('Seamark reads Markdown (.md, .markdown, .mdx) and text files, or ZIP archives of them.');
  }
  return result;
}

/** Lets the user pick a folder and copies its documents and images, keeping its whole structure. */
export async function importFolder(into = '', onStage?: ImportStage): Promise<ImportResult | null> {
  let picked: Directory;
  try {
    picked = await Directory.pickDirectoryAsync();
  } catch (err) {
    if (/cancel/i.test(String((err as Error)?.message ?? err))) return null;
    throw err;
  }
  if (!picked) return null;
  onStage?.('Copying the folder…');

  ensureFolder(into);
  const folder = childPath(into, freeChildName(into, picked.name || 'Folder'));
  const result: ImportResult = { docs: [], folder, skipped: 0 };
  const visit = async (dir: Directory, prefix: string, depth: number) => {
    if (depth > MAX_DEPTH) return;
    for (const entry of dir.list()) {
      const name = entry.name;
      if (!name || name.startsWith('.') || name === 'node_modules' || name === '__MACOSX') continue;
      // Two names can become the same once cleaned up ("a?" and "a:"): the second gets a number, never the first one's place.
      if (entry instanceof Directory) await visit(entry, freePath(prefix, name), depth + 1);
      else if (isImportable(name)) {
        const path = freePath(prefix, name);
        await copyIntoLibrary(entry, path);
        if (isDocName(name)) result.docs.push(path);
      } else result.skipped++;
    }
  };
  try {
    await visit(picked, folder, 0);
    if (!result.docs.length) throw new ImportError('That folder has no Markdown documents in it.');
  } catch (err) {
    // Don't leave a half-copied (or image-only) folder behind.
    removeQuietly(folder);
    throw err;
  }
  return result;
}

function removeQuietly(path: string) {
  try {
    const dir = dirAt(path);
    if (dir.exists) dir.delete();
  } catch {
    // nothing more to do
  }
}

/** Imports a zip archive the user picked, keeping its folders as they are. */
export async function importZipFile(into = '', onStage?: ImportStage): Promise<ImportResult | null> {
  const picked = await pickFiles(false);
  if (!picked) return null;
  const { file, name } = picked[0]!;
  onStage?.('Unpacking the archive…');
  try {
    const bytes = await file.bytes();
    if (!looksLikeZip(bytes)) throw new ImportError('That file is not a ZIP archive.');
    return importZipBytes(bytes, { into, archiveName: stripExtension(name) || 'Archive' });
  } finally {
    discardPicked(picked);
  }
}

async function fetchText(url: string, page: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: 'text/markdown, text/plain;q=0.9, */*;q=0.5' } });
  } catch {
    throw new ImportError('Could not reach that address. Check the link and your connection.');
  }
  // A file in a private repository says "not found" to everyone without a token.
  const text = response.ok ? await response.text() : await fetchPrivateFile(page).catch((err: Error) => Promise.reject(new ImportError(err.message)));
  if (text === null) {
    if (response.status === 404 && parseGitHubFile(page)) {
      throw new ImportError(notFoundMessage('that file', { signedIn: !!(await githubAccount()), refused: false }));
    }
    throw new ImportError(`The server answered ${response.status}. Is the link public?`);
  }
  if (text.length > 8 * 1024 * 1024) throw new ImportError('That file is too large to read comfortably (over 8 MB).');
  if (/^\s*<!doctype html|^\s*<html[\s>]/i.test(text)) {
    throw new ImportError('That link is a web page, not a Markdown file. Try the link to the raw file.');
  }
  return text;
}

/** Downloads a single Markdown file from a link. */
export async function importFromUrl(input: string, into = ''): Promise<ImportResult> {
  const trimmed = input.trim();
  if (!/^https?:\/\//i.test(trimmed)) throw new ImportError('Enter a full link, starting with https://');
  const url = rawUrlFor(trimmed);
  const text = await fetchText(url, trimmed);
  let name = fileNameFromUrl(url);
  if (name === 'Downloaded.md' || !isDocName(name)) {
    const title = extractMeta(text, name).title;
    name = `${safeFileName(title === 'Downloaded' ? 'Downloaded' : title, 'Downloaded')}.md`;
  }
  const path = saveDocument(name, text, into);
  // Remembered, so the document can be checked for updates later.
  recordLinkSource(path, trimmed, text);
  return { docs: [path], folder: null, skipped: 0 };
}

const MAX_REPO_KB = 200 * 1024;

/** Downloads a GitHub repository (or one folder of it) and keeps its documents and images. */
export async function importFromGitHub(input: string, onStage?: (stage: string) => void, into = ''): Promise<ImportResult> {
  const ref = parseGitHubRepo(input);
  if (!ref) throw new ImportError('Enter a repository as owner/name, or paste its GitHub link.');

  onStage?.('Looking up the repository…');
  let branch = ref.branch;
  try {
    const answer = await githubFetch(repoApiUrl(ref));
    const { response } = answer;
    if (response.status === 404) throw new ImportError(notFoundMessage(`${ref.owner}/${ref.repo}`, answer));
    if (response.ok) {
      const info = (await response.json()) as { default_branch?: string; size?: number };
      branch ??= info.default_branch ?? null;
      if ((info.size ?? 0) > MAX_REPO_KB) {
        throw new ImportError('This repository is very large. Paste the link to its docs folder instead.');
      }
    }
  } catch (err) {
    if (err instanceof ImportError) throw err;
    // The API is rate-limited; fall through and try the usual default branches.
  }

  const branches = branch ? [branch] : ['main', 'master'];
  let zip: File | null = null;
  let downloaded: string | null = null;
  for (const candidate of branches) {
    onStage?.(`Downloading ${ref.owner}/${ref.repo}…`);
    try {
      zip = await downloadRepoZip(ref, candidate);
      downloaded = candidate;
      break;
    } catch {
      // the next usual name, or the message below
    }
  }
  if (!zip || !downloaded) throw new ImportError(`Couldn’t download ${ref.owner}/${ref.repo}${branch ? ` (${branch})` : ''}.`);

  try {
    onStage?.('Unpacking documents…');
    const bytes = await zip.bytes();
    const archiveName = ref.subdir ? `${ref.repo} – ${ref.subdir.split('/').pop()}` : ref.repo;
    const result = importZipBytes(bytes, { into, archiveName, keepWrapperName: false, subdir: ref.subdir, allowRestore: false });
    if (result.folder) {
      // Remembered, so the folder can be brought up to date later ("Check for updates").
      recordRepoSource(
        result.folder,
        { owner: ref.owner, repo: ref.repo, branch: downloaded, subdir: ref.subdir?.replace(/^\/+|\/+$/g, '') || null },
        zipComment(bytes),
        result.fingerprints ?? {},
      );
    }
    return result;
  } finally {
    if (zip.exists) zip.delete();
  }
}

/** Saves Markdown from the clipboard as a new document. */
export async function importFromClipboard(into = ''): Promise<ImportResult> {
  const text = (await Clipboard.getStringAsync()).trim();
  if (!text) throw new ImportError('The clipboard is empty.');
  return { docs: [saveDocument(noteName(text, 'Clipboard'), text, into)], folder: null, skipped: 0 };
}

function noteName(text: string, fallback: string): string {
  const meta = extractMeta(text, `${fallback}.md`);
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '.');
  const title = meta.title && meta.title !== fallback ? meta.title : `${fallback} ${stamp}`;
  return `${safeFileName(title, fallback)}.md`;
}

const UNREADABLE = 'Seamark opens Markdown and text files, and ZIP archives of them.';

/** A document another app opened in Seamark (file:// on iOS, content:// on Android). */
export async function importIncoming(uri: string): Promise<ImportResult> {
  const source = new File(uri);
  const result = await importOneFile(source, source.name || null, '');
  if (!result.docs.length) throw new ImportError(UNREADABLE);
  removeInboxCopy(source);
  return result;
}

/**
 * iOS hands some opened files over as a copy in Documents/Inbox, which is
 * inside the library on iOS. Once imported, that copy would only show up as
 * a duplicate, so it goes.
 */
function removeInboxCopy(source: File) {
  if (Platform.OS !== 'ios') return;
  const normal = (uri: string) => decodeURI(uri).replace(/^file:\/\/\/private\/var\//, 'file:///var/');
  try {
    const inbox = new Directory(libraryRoot(), 'Inbox');
    if (!normal(source.uri).startsWith(normal(inbox.uri))) return;
    if (source.exists) source.delete();
    if (inbox.exists && inbox.list().length === 0) inbox.delete();
  } catch {
    // harmless: the copy stays
  }
}

/** A shared web link: a Markdown file, or a GitHub repository (or one of its folders). */
async function importSharedLink(url: string): Promise<ImportResult> {
  const fileLink = isDocName(fileNameFromUrl(rawUrlFor(url)));
  if (!fileLink && /^https?:\/\/(?:www\.)?github\.com\/[^/]+\/[^/]+/i.test(url) && parseGitHubRepo(url)) {
    return importFromGitHub(url);
  }
  return importFromUrl(url);
}

/** Content shared to Seamark from another app: files, Markdown text, or a link. */
export async function importShared(payloads: ResolvedSharePayload[]): Promise<ImportResult> {
  const result = emptyResult();
  for (const payload of payloads) {
    if (payload.contentUri && payload.contentType !== 'website') {
      merge(result, await importOneFile(new File(payload.contentUri), payload.originalName, ''));
      continue;
    }
    const value = payload.value.trim();
    if (/^https?:\/\/\S+$/i.test(value)) {
      merge(result, await importSharedLink(value));
    } else if (value) {
      result.docs.push(saveDocument(noteName(value, 'Shared'), value, ''));
    }
  }
  if (!result.docs.length) throw new ImportError(`Nothing Seamark can read was shared. ${UNREADABLE}`);
  return result;
}
