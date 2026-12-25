import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { tickTask } from '@/lib/editing';
import { verifyToken } from '@/lib/github';
import { forgetGitHubAccount, saveGitHubAccount } from '@/lib/github-token';
import { writeLibraryFile } from '@/lib/import/common';
import { importFromGitHub, importFromUrl } from '@/lib/import/importers';
import { linkDirectory } from '@/lib/linked';
import { checkSource, recordRepoSource, updateSource } from '@/lib/sources';
import { hashText } from '@/shared/hash';

import { getSource, resetFakeDb } from './support/fake-db';
import { Directory, libraryText, PHONE_ROOT, phoneFiles, phoneTree, resetFakeFileSystem } from './support/fake-file-system';

vi.mock('expo-file-system', async () => await import('./support/fake-file-system'));
vi.mock('@/lib/db', async () => await import('./support/fake-db'));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('expo-clipboard', () => ({ getStringAsync: async () => '' }));
vi.mock('expo-document-picker', () => ({ getDocumentAsync: async () => ({ canceled: true, assets: null }) }));
vi.mock('expo-secure-store', () => {
  const kept = new Map<string, string>();
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
    getItemAsync: async (key: string) => kept.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => void kept.set(key, value),
    deleteItemAsync: async (key: string) => void kept.delete(key),
  };
});

beforeEach(() => {
  resetFakeFileSystem();
  resetFakeDb();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ticking checklists', () => {
  const tick = (path: string, line: number, checked: boolean) => tickTask(path, () => libraryText(path), line, checked);

  it('saves one tick at a time, and nothing when the document is no longer what the page shows', async () => {
    writeLibraryFile('list.md', '- [ ] one\n- [ ] two');
    let shown = '- [ ] one\n- [ ] two';
    // Two quick taps: the second waits, and builds on the first.
    const first = tickTask('list.md', () => shown, 1, true).then((r) => {
      if (r.done) shown = r.text;
      return r;
    });
    const second = tickTask('list.md', () => shown, 2, true);
    expect((await first).done && (await second).done).toBe(true);
    expect(libraryText('list.md')).toBe('- [x] one\n- [x] two');

    writeLibraryFile('list.md', '# New first line\n- [ ] one\n- [ ] two');
    expect(await tickTask('list.md', () => shown, 2, false)).toEqual({ done: false });
    expect(libraryText('list.md')).toBe('# New first line\n- [ ] one\n- [ ] two');
  });

  it('carries ticks onto a new version of a document from a link without asking', async () => {
    let served = '- [ ] one\n- [ ] two';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(served)));
    const { docs } = await importFromUrl('https://example.com/list.md', '');
    const path = docs[0]!;
    await tick(path, 2, true);

    served = '# Trip\n\n- [ ] zero\n- [ ] one\n- [ ] two';
    const onConflicts = vi.fn(async () => 'keep' as const);
    expect(await updateSource(path, { onConflicts })).toMatchObject({ changed: true });
    expect(libraryText(path)).toBe('# Trip\n\n- [ ] zero\n- [ ] one\n- [x] two');
    expect((await checkSource(path)).status).toBe('current');

    // Ticked again after the update, and updated again.
    await tick(path, 3, true);
    served = '- [ ] two\n- [ ] zero';
    await updateSource(path, { onConflicts });
    expect(onConflicts).not.toHaveBeenCalled();
    expect(libraryText(path)).toBe('- [x] two\n- [x] zero');
  });

  it('updates a GitHub folder around ticked documents, and still asks about edited ones', async () => {
    const files = { 'todo.md': '- [ ] a\n- [ ] b', 'same.md': '- [ ] s', 'gone.md': '- [ ] g', 'edited.md': '- [ ] e' };
    for (const [name, text] of Object.entries(files)) writeLibraryFile(`Repo/${name}`, text);
    const hashes = Object.fromEntries(Object.entries(files).map(([name, text]) => [name, hashText(text)]));
    recordRepoSource('Repo', { owner: 'acme', repo: 'docs', branch: 'main', subdir: null }, null, hashes);
    await tick('Repo/todo.md', 1, true);
    await tick('Repo/same.md', 1, true);
    await tick('Repo/gone.md', 1, true);
    writeLibraryFile('Repo/edited.md', '- [ ] e, reworded');

    const archive = zipSync({
      'docs-main/todo.md': strToU8('- [ ] a\n- [ ] b\n- [ ] c'),
      'docs-main/same.md': strToU8('- [ ] s'),
      'docs-main/edited.md': strToU8('- [ ] e2'),
    });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(archive)));
    const asked: string[][] = [];
    await updateSource('Repo', {
      onConflicts: async (paths) => {
        asked.push(paths);
        return 'keep';
      },
    });
    expect(asked).toEqual([['Repo/edited.md']]);
    expect(libraryText('Repo/todo.md')).toBe('- [x] a\n- [ ] b\n- [ ] c');
    expect(libraryText('Repo/same.md')).toBe('- [x] s');
    expect(libraryText('Repo/gone.md')).toBe('- [x] g');
    expect(libraryText('Repo/edited.md')).toBe('- [ ] e, reworded');
    expect(getSource('Repo')!.files['same.md']).toMatchObject({ hash: hashes['same.md'], ticks: expect.anything() });
  });

  it('ticks in a linked phone folder, taking over a change made there first', async () => {
    phoneFiles({ 'Vault/list.md': '- [ ] one' });
    const { folder } = await linkDirectory(new Directory(`${PHONE_ROOT}/Vault`) as unknown as Parameters<typeof linkDirectory>[0]);
    const path = `${folder}/list.md`;
    expect(await tick(path, 1, true)).toMatchObject({ done: true, linkedError: null });
    expect(phoneTree()['Vault/list.md']).toBe('- [x] one');

    // Changed on the phone since: the tap isn't saved over it, and the page can show the new version.
    const shown = libraryText(path);
    phoneFiles({ 'Vault/list.md': '- [x] one\n- [ ] two, added in Obsidian' });
    expect(await tickTask(path, () => shown, 1, false)).toEqual({ done: false });
    expect(phoneTree()['Vault/list.md']).toBe('- [x] one\n- [ ] two, added in Obsidian');
    expect(libraryText(path)).toBe('- [x] one\n- [ ] two, added in Obsidian');
  });
});

describe('private GitHub repositories', () => {
  const requests: { url: string; token: string | null }[] = [];

  /** GitHub, with one private repository and the tokens that may read it. */
  function github(valid: string[]) {
    requests.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: { headers?: Record<string, string> }) => {
        const token = init?.headers?.Authorization?.replace('Bearer ', '') ?? null;
        requests.push({ url, token });
        if (token && !valid.includes(token)) return new Response('', { status: 401 });
        if (!token) return new Response('', { status: 404 });
        if (url.includes('/zipball/')) return new Response(zipSync({ 'acme-docs-abc/a.md': strToU8('# Private') }));
        if (url.includes('/contents/')) return new Response('# One private file');
        return Response.json({ default_branch: 'main', size: 10 });
      }),
    );
  }

  afterEach(() => forgetGitHubAccount());

  it('says what to do when a repository isn’t found, and imports it with a token', async () => {
    github(['good']);
    await expect(importFromGitHub('acme/docs')).rejects.toThrow(/private, add a GitHub token/);

    await saveGitHubAccount({ token: 'good', login: 'me', expiresAt: null });
    const { folder } = await importFromGitHub('acme/docs');
    expect(libraryText(`${folder}/a.md`)).toBe('# Private');

    const { docs } = await importFromUrl('https://github.com/acme/docs/blob/main/guide/one.md');
    expect(libraryText(docs[0]!)).toBe('# One private file');
    // The token goes to GitHub's API and nowhere else.
    expect(requests.filter((r) => r.token).every((r) => r.url.startsWith('https://api.github.com/'))).toBe(true);
    expect(requests.some((r) => r.url.startsWith('https://raw.githubusercontent.com/') && r.token === null)).toBe(true);
  });

  it('says what to do when a link to one private file isn’t found', async () => {
    const file = 'https://github.com/acme/docs/blob/main/guide/one.md';
    github(['good']);
    await expect(importFromUrl(file)).rejects.toThrow(/private, add a GitHub token in Settings/);

    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
    await saveGitHubAccount({ token: 'good', login: 'me', expiresAt: null });
    await expect(importFromUrl(file)).rejects.toThrow(/that your token may read it/);
    // Not GitHub: a token has nothing to do with it.
    await expect(importFromUrl('https://example.com/one.md')).rejects.toThrow(/Is the link public/);
  });

  it('reads when a token expires, in both of the ways GitHub writes it', async () => {
    const expiry = async (header?: string) => {
      const headers = header ? { 'github-authentication-token-expiration': header } : undefined;
      vi.stubGlobal('fetch', vi.fn(async () => Response.json({ login: 'me' }, { headers })));
      return (await verifyToken('good')).expiresAt;
    };
    expect(await expiry('2027-03-01 10:00:00 UTC')).toBe(Date.UTC(2027, 2, 1, 10));
    expect(await expiry('2027-03-01 10:00:00 -0530')).toBe(Date.UTC(2027, 2, 1, 15, 30));
    expect(await expiry()).toBeNull();
  });

  it('tells an expired token apart from a missing repository', async () => {
    github(['good']);
    await saveGitHubAccount({ token: 'expired', login: 'me', expiresAt: null });
    await expect(importFromGitHub('acme/docs')).rejects.toThrow(/no longer accepts your token/);
  });

  it('keeps the token between launches, and drops one an earlier install left in the Keychain', async () => {
    const account = { token: 'mine', login: 'me', expiresAt: null };
    await saveGitHubAccount(account);
    const launch = async (savedHere: boolean) => {
      vi.resetModules();
      const token = await import('@/lib/github-token');
      (await import('@/lib/db')).setKv('githubToken', savedHere);
      return token.githubAccount();
    };
    expect(await launch(true)).toEqual(account);
    expect(await launch(false)).toBeNull();
    const { getItemAsync } = await import('expo-secure-store');
    expect(await getItemAsync('seamark.github')).toBeNull();
  });
});
