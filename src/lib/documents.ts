import { Platform } from 'react-native';

import { GUIDE_MARKDOWN } from '@/content/guide';
import { fileNameFromUrl, rawUrlFor } from '@/shared/github';
import { extractMeta } from '@/shared/md-meta';
import { basename } from '@/shared/paths';

import { getDoc } from './db';
import { fileAt } from './storage';

/**
 * Where a document's text comes from. Library documents are files; three
 * special sources sit beside them:
 *
 *   seamark:guide          Seamark's built-in guide
 *   memory:<id>/<name>     a document held only in memory (opened on the web)
 *   url:<https://…>        a document read straight from the web, not saved
 */

export const GUIDE_PATH = 'seamark:guide';
const MEMORY_PREFIX = 'memory:';
const URL_PREFIX = 'url:';

const memory = new Map<string, { name: string; text: string }>();

export function isLibraryPath(path: string): boolean {
  return path !== GUIDE_PATH && !path.startsWith(MEMORY_PREFIX) && !path.startsWith(URL_PREFIX);
}

/** The web address behind a `url:` path, or null. */
export function urlOfPath(path: string): string | null {
  return path.startsWith(URL_PREFIX) ? path.slice(URL_PREFIX.length) : null;
}

export function pathForUrl(url: string): string {
  return `${URL_PREFIX}${url}`;
}

/** Keeps a document in memory and returns the path the reader opens it by. */
export function holdInMemory(name: string, text: string): string {
  const path = `${MEMORY_PREFIX}${Date.now().toString(36)}/${name}`;
  memory.set(path, { name, text });
  return path;
}

export interface LoadedDocument {
  path: string;
  text: string;
  title: string;
  minutes: number;
  /** Whether the document lives in the library (and so has position, favourites, links). */
  inLibrary: boolean;
}

function fromText(path: string, text: string, name: string): LoadedDocument {
  const meta = extractMeta(text, name);
  return { path, text, title: meta.title, minutes: meta.minutes, inLibrary: false };
}

export async function loadDocument(path: string): Promise<LoadedDocument> {
  if (path === GUIDE_PATH) return fromText(path, GUIDE_MARKDOWN, 'Seamark guide.md');

  const held = memory.get(path);
  if (held) return fromText(path, held.text, held.name);
  if (path.startsWith(MEMORY_PREFIX)) throw new Error('This document is no longer open. Open it again.');

  const url = urlOfPath(path);
  if (url) {
    const raw = rawUrlFor(url);
    let response: Response;
    try {
      response = await fetch(raw, { headers: { Accept: 'text/markdown, text/plain;q=0.9, */*;q=0.5' } });
    } catch {
      throw new Error('Couldn’t reach that address.');
    }
    if (!response.ok) throw new Error(`The server answered ${response.status}.`);
    const text = await response.text();
    if (/^\s*<!doctype html|^\s*<html[\s>]/i.test(text)) throw new Error('That address is a web page, not a Markdown file.');
    return fromText(path, text, fileNameFromUrl(raw));
  }

  if (Platform.OS === 'web') throw new Error('Library documents open in the iOS and Android apps.');
  const file = fileAt(path);
  if (!file.exists) throw new Error('This document is no longer in the library.');
  const text = await file.text();
  const row = getDoc(path);
  if (row) return { path, text, title: row.title, minutes: row.minutes, inLibrary: true };
  const meta = extractMeta(text, basename(path));
  return { path, text, title: meta.title, minutes: meta.minutes, inLibrary: true };
}
