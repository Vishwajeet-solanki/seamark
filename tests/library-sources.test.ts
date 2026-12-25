import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createNote } from '@/lib/editing';
import { exportArchive } from '@/lib/export';
import { writeLibraryFile } from '@/lib/import/common';
import { importFromUrl } from '@/lib/import/importers';
import { importZipBytes } from '@/lib/import/zip';
import { deleteEntry, moveEntry, renameEntry } from '@/lib/library-fs';
import { isInsideLinked, linkDirectory, syncLinkedFolder, unlinkFolder, writeBackLinked } from '@/lib/linked';
import { applyRepoPlan, checkSource, findRepoSource, recordRepoSource, updateSource } from '@/lib/sources';
import { hashText } from '@/shared/hash';
import { planUpdate } from '@/shared/sync-plan';

import {
  allSources,
  fakeIndex,
  fakeRemember,
  favoritePaths,
  getSource,
  highlightsFor,
  putHighlight,
  rememberedPaths,
  resetFakeDb,
} from './support/fake-db';
import {
  Directory,
  libraryText,
  libraryTree,
  PHONE_ROOT,
  phoneFiles,
  phoneQuirks,
  phoneTree,
  resetFakeFileSystem,
} from './support/fake-file-system';

// The app's native and database modules, swapped for stand-ins (hoisted above the imports).
vi.mock('expo-file-system', async () => await import('./support/fake-file-system'));
vi.mock('@/lib/db', async () => await import('./support/fake-db'));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('expo-clipboard', () => ({ getStringAsync: async () => '' }));
vi.mock('expo-document-picker', () => ({ getDocumentAsync: async () => ({ canceled: true, assets: null }) }));

beforeEach(() => {
  resetFakeFileSystem();
  resetFakeDb();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const bytes = (text: string) => new TextEncoder().encode(text);

describe('exporting and backing up', () => {
  it('exports a folder as a ZIP of that folder, exactly as it is', async () => {
    writeLibraryFile('Courses/HLD/01-intro.md', '# Intro');
    writeLibraryFile('Courses/HLD/img/d.png', 'png');
    writeLibraryFile('Other/x.md', '# X');
    const archive = await exportArchive('Courses');
    expect(archive).toMatchObject({ name: 'Courses.zip', documents: 1, files: 2, backup: false });
    const zip = await archive.file.bytes();

    // Importing it back (on another phone, say) gives the same folder.
    resetFakeFileSystem();
    const result = importZipBytes(zip, { into: '', archiveName: 'Courses' });
    expect(result.folder).toBe('Courses');
    expect(libraryTree()).toEqual(['Courses/', 'Courses/HLD/', 'Courses/HLD/01-intro.md', 'Courses/HLD/img/', 'Courses/HLD/img/d.png']);
  });

  it('backs up the whole library with notes and positions, and restores it on a new phone', async () => {
    writeLibraryFile('Courses/HLD/a.md', '# A\n\nCaching keeps data close.');
    writeLibraryFile('Unclassified/note.md', '# Note');
    fakeIndex(['Courses/HLD/a.md', 'Unclassified/note.md']);
    fakeRemember(['Courses/HLD/a.md']);
    putHighlight({
      id: 'h1',
      path: 'Courses/HLD/a.md',
      exact: 'keeps data close',
      prefix: 'Caching ',
      suffix: '.',
      start: 8,
      color: 'blue',
      note: 'Remember this',
      createdAt: 1,
      updatedAt: 1,
    });
    const archive = await exportArchive('');
    expect(archive.backup).toBe(true);
    expect(archive.name).toMatch(/^Seamark Library \d{4}-\d{2}-\d{2}\.zip$/);
    const zip = await archive.file.bytes();

    // A new phone: an empty library.
    resetFakeFileSystem();
    resetFakeDb();
    const restored = importZipBytes(zip, { into: 'Somewhere', archiveName: 'backup' });
    expect(restored.restored).toBe(true);
    expect(libraryTree()).toEqual(['Courses/', 'Courses/HLD/', 'Courses/HLD/a.md', 'Unclassified/', 'Unclassified/note.md']);
    expect(rememberedPaths()).toEqual(['Courses/HLD/a.md']);
    expect(favoritePaths()).toEqual(['Courses/HLD/a.md']);
    expect(highlightsFor('Courses/HLD/a.md')).toEqual([expect.objectContaining({ id: 'h1', note: 'Remember this', color: 'blue' })]);

    // The same backup restored again: folders that exist arrive beside them, Unclassified merges
    // (and the identical note isn't duplicated), and the records follow the files.
    const again = importZipBytes(zip, { into: '', archiveName: 'backup' });
    expect(again.docs).toEqual(['Courses 2/HLD/a.md']);
    expect(libraryTree()).toContain('Courses 2/HLD/a.md');
    expect(libraryTree().filter((p) => p.startsWith('Unclassified/'))).toEqual(['Unclassified/', 'Unclassified/note.md']);
    expect(rememberedPaths()).toEqual(['Courses 2/HLD/a.md', 'Courses/HLD/a.md']);
  });
});

describe('documents from a link', () => {
  it('remembers the link, checks it, updates it, and never overwrites an edit without asking', async () => {
    let served = '# Doc v1';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(served)));

    const { docs } = await importFromUrl('https://example.com/notes/doc.md', '');
    const path = docs[0]!;
    expect(path).toBe('Unclassified/doc.md');
    expect(getSource(path)).toMatchObject({ kind: 'url', spec: { url: 'https://example.com/notes/doc.md' } });
    expect((await checkSource(path)).status).toBe('current');

    served = '# Doc v2';
    expect((await checkSource(path)).status).toBe('available');
    expect(await updateSource(path)).toMatchObject({ changed: true, touched: [path] });
    expect(libraryText(path)).toBe('# Doc v2');

    // Edited here, then changed at the link: the reader decides.
    writeLibraryFile(path, '# Mine');
    served = '# Doc v3';
    const asked: string[][] = [];
    const kept = await updateSource(path, {
      onConflicts: async (paths) => {
        asked.push(paths);
        return 'keep';
      },
    });
    expect(asked).toEqual([[path]]);
    expect(kept.changed).toBe(false);
    expect(libraryText(path)).toBe('# Mine');
    // Keeping it doesn't mean being asked about the same change again.
    expect((await checkSource(path)).status).toBe('current');

    served = '# Doc v4';
    await updateSource(path, { onConflicts: async () => 'replace' });
    expect(libraryText(path)).toBe('# Doc v4');
  });
});

describe('GitHub folders', () => {
  it('applies an update: new and changed files in, removed files out, edits kept', () => {
    writeLibraryFile('Repo/a.md', 'a1');
    writeLibraryFile('Repo/b.md', 'b1');
    writeLibraryFile('Repo/old.md', 'o1');
    const imported = { 'a.md': hashText('a1'), 'b.md': hashText('b1'), 'old.md': hashText('o1') };
    writeLibraryFile('Repo/b.md', 'b-mine');

    const incoming = new Map([
      ['a.md', bytes('a2')],
      ['b.md', bytes('b2')],
      ['new/c.md', bytes('c1')],
    ]);
    const local = { 'a.md': hashText('a1'), 'b.md': hashText('b-mine'), 'old.md': hashText('o1'), 'new/c.md': null };
    const plan = planUpdate(imported, local, Object.fromEntries([...incoming].map(([k, v]) => [k, hashText(new TextDecoder().decode(v))])));
    expect(plan.conflicts).toEqual(['b.md']);

    applyRepoPlan('Repo', plan, incoming, false);
    expect(libraryTree()).toEqual(['Repo/', 'Repo/a.md', 'Repo/b.md', 'Repo/new/', 'Repo/new/c.md']);
    expect(libraryText('Repo/a.md')).toBe('a2');
    expect(libraryText('Repo/b.md')).toBe('b-mine');
  });

  it('checks for updates from GitHub, keeping files too big to unpack instead of removing them', async () => {
    writeLibraryFile('Repo/a.md', 'a1');
    writeLibraryFile('Repo/old.md', 'o1');
    writeLibraryFile('Repo/manual.md', 'm1'); // grew past the unpacking limit at the source since the import
    recordRepoSource('Repo', { owner: 'acme', repo: 'docs', branch: 'main', subdir: null }, null, {
      'a.md': hashText('a1'),
      'old.md': hashText('o1'),
      'manual.md': hashText('m1'),
    });
    const archive = zipSync({
      'docs-main/a.md': strToU8('a2'),
      'docs-main/new.md': strToU8('n1'),
      'docs-main/manual.md': new Uint8Array(21 * 1024 * 1024).fill(0x78), // over the 20 MB limit for one file
    });
    const fetched: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        fetched.push(url);
        return new Response(archive);
      }),
    );

    const report = await updateSource('Repo');
    expect(fetched).toEqual(['https://codeload.github.com/acme/docs/zip/refs/heads/main']);
    expect(report).toMatchObject({ changed: true, message: 'Updated: 1 new, 1 updated, 1 removed.' });
    expect(libraryTree()).toEqual(['Repo/', 'Repo/a.md', 'Repo/manual.md', 'Repo/new.md']);
    expect(libraryText('Repo/a.md')).toBe('a2');
    expect(libraryText('Repo/manual.md')).toBe('m1');
    // Still remembered as imported, so a later update can bring it in or remove it.
    expect(Object.keys(getSource('Repo')!.files).sort()).toEqual(['a.md', 'manual.md', 'new.md']);
  });

  it('finds the folder a repository was imported to, wherever it was moved', async () => {
    writeLibraryFile('Repo/a.md', 'a');
    recordRepoSource('Repo', { owner: 'Acme', repo: 'Docs', branch: 'main', subdir: 'guide' }, 'abc', { 'a.md': hashText('a') });
    expect(findRepoSource({ owner: 'acme', repo: 'docs', branch: null, subdir: 'guide/' })?.path).toBe('Repo');
    expect(findRepoSource({ owner: 'acme', repo: 'docs', branch: null, subdir: null })).toBeNull();

    await moveEntry('Repo', 'Shelf');
    expect(findRepoSource({ owner: 'acme', repo: 'docs', branch: 'main', subdir: 'guide' })?.path).toBe('Shelf/Repo');
    deleteEntry('Shelf/Repo');
    expect(allSources()).toEqual([]);
  });
});

describe('linked phone folders', () => {
  const link = async () => {
    phoneFiles({
      'Vault/a.md': '# A',
      'Vault/sub/b.md': '# B',
      'Vault/pic.png': 'png',
      'Vault/.obsidian/app.json': '{}',
      'Vault/scan.pdf': 'pdf',
    });
    // The stand-in folder plays the part of the one the system folder picker returns.
    return linkDirectory(new Directory(`${PHONE_ROOT}/Vault`) as unknown as Parameters<typeof linkDirectory>[0], '');
  };

  it('copies the folder’s documents and images, skipping app settings and other files', async () => {
    const result = await link();
    expect(result.folder).toBe('Vault');
    expect(result.docs.sort()).toEqual(['Vault/a.md', 'Vault/sub/b.md']);
    expect(libraryTree()).toEqual(['Vault/', 'Vault/a.md', 'Vault/pic.png', 'Vault/sub/', 'Vault/sub/b.md']);
    expect(getSource('Vault')?.kind).toBe('linked');
  });

  it('follows changes made on the phone', async () => {
    await link();
    phoneFiles({ 'Vault/a.md': '# A, edited elsewhere', 'Vault/sub/b.md': null, 'Vault/c.md': '# C' });
    expect(await syncLinkedFolder('Vault')).toMatchObject({ added: 1, changed: 1, removed: 1, failed: 0 });
    expect(libraryText('Vault/a.md')).toBe('# A, edited elsewhere');
    expect(libraryTree()).toEqual(['Vault/', 'Vault/a.md', 'Vault/c.md', 'Vault/pic.png', 'Vault/sub/']);
    // Nothing changed since: nothing to do.
    expect(await syncLinkedFolder('Vault')).toMatchObject({ added: 0, changed: 0, removed: 0 });
  });

  it('writes edits and new notes back to the phone folder', async () => {
    await link();
    expect(await writeBackLinked('Vault/a.md', '# A, edited in Seamark')).toBe(true);
    const note = await createNote('Vault/sub', 'Fresh idea');
    expect(note).toMatchObject({ path: 'Vault/sub/Fresh idea.md', linkedError: null });
    expect(phoneTree()).toMatchObject({ 'Vault/a.md': '# A, edited in Seamark', 'Vault/sub/Fresh idea.md': '# Fresh idea\n\n' });
    // Its own writes don't come back as changes at the next sync.
    expect(await syncLinkedFolder('Vault')).toMatchObject({ added: 0, changed: 0, removed: 0 });
    expect(await writeBackLinked('Elsewhere/x.md', 'x')).toBe(false);
  });

  it('saves a shorter edit cleanly, even on phone storage that doesn’t truncate', async () => {
    await link();
    // The worst case: no truncating writes, and plain writes keep the old file's tail.
    phoneQuirks.refuseTruncatingOpen = true;
    phoneQuirks.plainWriteKeepsTail = true;
    await writeBackLinked('Vault/a.md', '#');
    expect(phoneTree()['Vault/a.md']).toBe('#');
    expect(Object.keys(phoneTree()).filter((p) => p.includes('seamark-saving'))).toEqual([]);
    // Longer text overwrites every old byte, so it goes straight in.
    await writeBackLinked('Vault/a.md', '# Longer than before');
    expect(phoneTree()['Vault/a.md']).toBe('# Longer than before');
    // Where truncating writes work, they are used.
    phoneQuirks.refuseTruncatingOpen = false;
    await writeBackLinked('Vault/a.md', 'x');
    expect(phoneTree()['Vault/a.md']).toBe('x');
    expect(await syncLinkedFolder('Vault')).toMatchObject({ added: 0, changed: 0, removed: 0 });
  });

  it('leaves renaming, moving and deleting inside it to the phone', async () => {
    await link();
    expect(isInsideLinked('Vault/a.md')).toBe(true);
    expect(isInsideLinked('Vault')).toBe(false);
    expect(() => renameEntry('Vault/a.md', 'z.md')).toThrow('linked to your phone');
    await expect(moveEntry('Vault/a.md', 'Elsewhere')).rejects.toThrow('linked to your phone');
    expect(() => deleteEntry('Vault/sub/b.md')).toThrow('linked to your phone');
    writeLibraryFile('Elsewhere/x.md', '# X');
    await expect(moveEntry('Elsewhere/x.md', 'Vault')).rejects.toThrow('mirrors a folder on your phone');

    // The linked folder itself can be renamed, and unlinked (it stays as an ordinary folder)…
    expect(renameEntry('Vault', 'Notes')).toBe('Notes');
    expect(getSource('Notes')?.kind).toBe('linked');
    unlinkFolder('Notes');
    expect(() => renameEntry('Notes/a.md', 'z.md')).not.toThrow();
    // …and the phone folder is never touched.
    expect(Object.keys(phoneTree()).sort()).toEqual(['Vault/.obsidian/app.json', 'Vault/a.md', 'Vault/pic.png', 'Vault/scan.pdf', 'Vault/sub/b.md']);
  });
});
