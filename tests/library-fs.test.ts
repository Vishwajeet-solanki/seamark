import { strToU8, zipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { writeLibraryFile } from '@/lib/import/common';
import { ImportError, importFiles, importIncoming, importShared, importZipFile } from '@/lib/import/importers';
import { importZipBytes } from '@/lib/import/zip';
import { listFolder } from '@/lib/library';
import { allFolders, createFolder, deleteEntry, moveEntry, renameEntry, tidyLooseDocuments } from '@/lib/library-fs';

import { fakeIndex, fakeRemember, indexedPaths, rememberedPaths, resetFakeDb } from './support/fake-db';
import { libraryTree, outsideFile, rawFolder, resetFakeFileSystem } from './support/fake-file-system';

// The app's native and database modules, swapped for stand-ins (hoisted above the imports).
vi.mock('expo-file-system', async () => await import('./support/fake-file-system'));
vi.mock('@/lib/db', async () => await import('./support/fake-db'));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('expo-clipboard', () => ({ getStringAsync: async () => '' }));

// The system document picker: each test says what the user "picks".
const picker = vi.hoisted(() => ({
  next: { canceled: true, assets: null } as { canceled: boolean; assets: { uri: string; name: string }[] | null },
}));
vi.mock('expo-document-picker', () => ({ getDocumentAsync: async () => picker.next }));

beforeEach(() => {
  resetFakeFileSystem();
  resetFakeDb();
});

describe('folders', () => {
  it('creates folders at any depth, with free names', () => {
    expect(createFolder('', 'Courses')).toBe('Courses');
    expect(createFolder('Courses', 'HLD')).toBe('Courses/HLD');
    expect(createFolder('Courses', 'HLD')).toBe('Courses/HLD 2');
    expect(createFolder('Courses/HLD', '')).toBe('Courses/HLD/New folder');
    expect(createFolder('Courses/HLD', 'a/b: c')).toBe('Courses/HLD/a b c');
    expect(libraryTree()).toEqual(['Courses/', 'Courses/HLD 2/', 'Courses/HLD/', 'Courses/HLD/New folder/', 'Courses/HLD/a b c/']);
  });

  it('lists what is on disk: empty folders, unindexed documents, Unclassified last', () => {
    createFolder('', 'Zeta');
    createFolder('', 'Alpha');
    createFolder('', 'Unclassified');
    rawFolder('.git/objects');
    writeLibraryFile('Alpha/01-intro.md', '# Intro');
    expect(listFolder('').map((e) => e.name)).toEqual(['Alpha', 'Zeta']); // an empty Unclassified stays out of the way

    writeLibraryFile('Unclassified/note.md', '# Note');
    fakeIndex(['Unclassified/note.md']);
    expect(listFolder('').map((e) => e.name)).toEqual(['Alpha', 'Zeta', 'Unclassified']);
    expect(listFolder('').find((e) => e.name === 'Zeta')).toMatchObject({ kind: 'folder', docCount: 0 });

    // Not indexed yet: listed by its file name until the indexer reaches it.
    expect(listFolder('Alpha')).toEqual([expect.objectContaining({ kind: 'doc', path: 'Alpha/01-intro.md', title: 'Intro' })]);
    fakeIndex(['Alpha/01-intro.md']);
    expect(listFolder('Alpha')[0]).toMatchObject({ title: 'Indexed 01-intro.md' });
  });

  it('lists every folder for “Move to…” in book order, skipping hidden ones', () => {
    createFolder('', '02-second');
    createFolder('', '01-first');
    createFolder('01-first', 'b');
    createFolder('01-first', 'a');
    rawFolder('.hidden/inner');
    expect(allFolders().map((f) => `${f.depth}:${f.path}`)).toEqual(['0:01-first', '1:01-first/a', '1:01-first/b', '0:02-second']);
  });
});

describe('moving, renaming and deleting', () => {
  it('moves documents and folders, picking free names and keeping the index in step', async () => {
    writeLibraryFile('A/doc.md', 'a');
    writeLibraryFile('B/doc.md', 'b');
    fakeIndex(['A/doc.md', 'B/doc.md']);

    expect(await moveEntry('A/doc.md', 'B')).toBe('B/doc 2.md');
    expect(indexedPaths()).toEqual(['B/doc 2.md', 'B/doc.md']);

    expect(await moveEntry('B', 'A')).toBe('A/B');
    expect(libraryTree()).toEqual(['A/', 'A/B/', 'A/B/doc 2.md', 'A/B/doc.md']);
    expect(indexedPaths()).toEqual(['A/B/doc 2.md', 'A/B/doc.md']);

    await expect(moveEntry('A', 'A/B')).rejects.toThrow('inside itself');
    await expect(moveEntry('A/B/doc.md', '')).rejects.toThrow('Documents live in folders');
    await expect(moveEntry('A/B', 'A')).rejects.toThrow('already there');

    expect(await moveEntry('A/B', '')).toBe('B');
    expect(await moveEntry('B/doc.md', 'New/Deep')).toBe('New/Deep/doc.md'); // creates the destination
    expect(libraryTree()).toEqual(['A/', 'B/', 'B/doc 2.md', 'New/', 'New/Deep/', 'New/Deep/doc.md']);
  });

  it('renames documents and folders in place', () => {
    writeLibraryFile('A/doc.md', 'a');
    writeLibraryFile('A/other.md', 'b');
    fakeIndex(['A/doc.md', 'A/other.md']);
    expect(renameEntry('A/doc.md', 'Intro.md')).toBe('A/Intro.md');
    expect(() => renameEntry('A/Intro.md', 'other.md')).toThrow('already there');
    expect(renameEntry('A', 'Archive')).toBe('Archive');
    expect(renameEntry('Archive', 'archive')).toBe('archive'); // letter case only
    expect(libraryTree()).toEqual(['archive/', 'archive/Intro.md', 'archive/other.md']);
    expect(indexedPaths()).toEqual(['archive/Intro.md', 'archive/other.md']);
  });

  it('deletes a folder with everything in it, its index entries, positions and favourites', () => {
    writeLibraryFile('A/x/doc.md', 'a');
    writeLibraryFile('B/keep.md', 'b');
    fakeIndex(['A/x/doc.md', 'B/keep.md']);
    fakeRemember(['A/x/doc.md', 'B/keep.md']);
    deleteEntry('A');
    expect(libraryTree()).toEqual(['B/', 'B/keep.md']);
    expect(indexedPaths()).toEqual(['B/keep.md']);
    // A new document saved at the same path later must not inherit them.
    expect(rememberedPaths()).toEqual(['B/keep.md']);
  });

  it('carries positions and favourites along with moves', async () => {
    writeLibraryFile('A/doc.md', 'a');
    fakeIndex(['A/doc.md']);
    fakeRemember(['A/doc.md']);
    await moveEntry('A', 'Shelf');
    expect(rememberedPaths()).toEqual(['Shelf/A/doc.md']);
  });

  it('moves loose top-level documents into Unclassified', async () => {
    writeLibraryFile('loose.md', 'new');
    writeLibraryFile('Unclassified/loose.md', 'old');
    writeLibraryFile('photo.png', 'p');
    fakeIndex(['loose.md']);
    expect(await tidyLooseDocuments()).toBe(1);
    expect(libraryTree()).toEqual(['Unclassified/', 'Unclassified/loose 2.md', 'Unclassified/loose.md', 'photo.png']);
    expect(indexedPaths()).toEqual(['Unclassified/loose 2.md']);
  });
});

describe('zip archives', () => {
  const archive = () =>
    zipSync({
      'HLD/README.md': strToU8('# HLD'),
      'HLD/01-intro/01-start.md': strToU8('# Start'),
      'HLD/01-intro/img/d.png': strToU8('png'),
      'HLD/02-deep/03-deeper/x.md': strToU8('# X'),
      'HLD/02-deep/script.py': strToU8('print(1)'),
      'HLD/.DS_Store': strToU8('junk'),
      '__MACOSX/HLD/._README.md': strToU8('junk'),
      '../evil.md': strToU8('# Outside'),
    });

  it('unpacks into the chosen folder with its nesting kept exactly', () => {
    createFolder('', 'Courses');
    const result = importZipBytes(archive(), { into: 'Courses', archiveName: 'HLD (2)' });
    expect(result.folder).toBe('Courses/HLD');
    expect(libraryTree()).toEqual([
      'Courses/',
      'Courses/HLD/',
      'Courses/HLD/01-intro/',
      'Courses/HLD/01-intro/01-start.md',
      'Courses/HLD/01-intro/img/',
      'Courses/HLD/01-intro/img/d.png',
      'Courses/HLD/02-deep/',
      'Courses/HLD/02-deep/03-deeper/',
      'Courses/HLD/02-deep/03-deeper/x.md',
      'Courses/HLD/README.md',
    ]);
    expect(result.docs.sort()).toEqual(['Courses/HLD/01-intro/01-start.md', 'Courses/HLD/02-deep/03-deeper/x.md', 'Courses/HLD/README.md']);
    expect(result.skipped).toBe(4); // the script, .DS_Store, the __MACOSX entry and the ../ entry

    // The same archive again gets a folder of its own.
    expect(importZipBytes(archive(), { into: 'Courses', archiveName: 'HLD' }).folder).toBe('Courses/HLD 2');
  });

  it('refuses an archive with no documents, writing nothing', () => {
    expect(() => importZipBytes(zipSync({ 'a/b.png': strToU8('png') }), { into: '', archiveName: 'Pics' })).toThrow(ImportError);
    expect(libraryTree()).toEqual([]);
  });
});

describe('files opened in or shared to Seamark', () => {
  it('puts a single document into Unclassified', async () => {
    const result = await importIncoming(outsideFile('Meeting notes.md', '# Meeting').uri);
    expect(result.docs).toEqual(['Unclassified/Meeting notes.md']);
    const again = await importIncoming(outsideFile('Meeting notes.md', '# Meeting').uri);
    expect(again.docs).toEqual(['Unclassified/Meeting notes 2.md']);
  });

  it('recognises archives by their bytes, even without a .zip name', async () => {
    const named = await importIncoming(outsideFile('Notes.zip', zipSync({ 'a.md': strToU8('# A'), 'b/c.md': strToU8('# C') })).uri);
    expect(named.folder).toBe('Notes');
    const unnamed = await importIncoming(outsideFile('download', zipSync({ 'Kit/a.md': strToU8('# A') })).uri);
    expect(unnamed.folder).toBe('Kit');
    expect(libraryTree()).toEqual(['Kit/', 'Kit/a.md', 'Notes/', 'Notes/a.md', 'Notes/b/', 'Notes/b/c.md']);
  });

  it('reads extension-less text as Markdown and turns away binaries', async () => {
    expect((await importIncoming(outsideFile('notes', '# Plain text').uri)).docs).toEqual(['Unclassified/notes.md']);
    await expect(importIncoming(outsideFile('photo.bin', new Uint8Array([0x89, 0x50, 0x00, 0x01])).uri)).rejects.toThrow(ImportError);
    await expect(importIncoming(outsideFile('broken.zip', '# not a zip').uri)).rejects.toThrow(ImportError);
  });

  it('saves shared text as a new document and copies shared files', async () => {
    const file = outsideFile('shared.md', '# From another app');
    const result = await importShared([
      { value: '# Shared idea\n\nBody', contentUri: null, contentType: 'text', shareType: 'text' },
      { value: file.uri, contentUri: file.uri, contentType: 'file', contentMimeType: 'text/markdown', originalName: 'Shared file.md' },
    ] as never);
    expect(result.docs).toEqual(['Unclassified/Shared idea.md', 'Unclassified/Shared file.md']);
  });
});

describe('adding files from inside the app', () => {
  const pick = (files: { file: { uri: string }; name: string }[]) => {
    picker.next = { canceled: false, assets: files.map(({ file, name }) => ({ uri: file.uri, name })) };
  };

  it('adds what was picked: documents to Unclassified, archives as folders, the rest skipped', async () => {
    const md = outsideFile('picked-notes.md', '# Notes');
    const zip = outsideFile('picked-course.zip', zipSync({ 'Course/a.md': strToU8('# A'), 'Course/b/c.md': strToU8('# C') }));
    const pdf = outsideFile('picked-scan.pdf', new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0x01]));
    pick([
      { file: md, name: 'Notes.md' },
      { file: zip, name: 'Course.zip' },
      { file: pdf, name: 'scan.pdf' },
    ]);
    const stages: string[] = [];
    const result = await importFiles('', (label) => stages.push(label));
    expect(result?.docs.sort()).toEqual(['Course/a.md', 'Course/b/c.md', 'Unclassified/Notes.md']);
    expect(result?.skipped).toBe(1);
    // The overlay only appears once there is work to wait for, after the picker has closed.
    expect(stages).toEqual(['Adding 3 files…']);
    // The picker's cache copies are cleared away.
    expect([md.exists, zip.exists, pdf.exists]).toEqual([false, false, false]);
  });

  it('adds into the folder it was started from', async () => {
    createFolder('', 'Shelf');
    pick([{ file: outsideFile('picked.md', '# Hi'), name: 'Hi.md' }]);
    expect((await importFiles('Shelf'))?.docs).toEqual(['Shelf/Hi.md']);
    pick([{ file: outsideFile('kit.zip', zipSync({ 'Kit/a.md': strToU8('# A') })), name: 'Kit.zip' }]);
    expect((await importZipFile('Shelf'))?.folder).toBe('Shelf/Kit');
  });

  it('says why when nothing could be added, and stays quiet when the picker is cancelled', async () => {
    pick([{ file: outsideFile('photo.bin', new Uint8Array([0x89, 0x50, 0x00])), name: 'photo.png' }]);
    await expect(importFiles('')).rejects.toThrow(ImportError);
    pick([{ file: outsideFile('fake.zip', '# not a zip'), name: 'fake.zip' }]);
    await expect(importZipFile('')).rejects.toThrow('not a ZIP');
    picker.next = { canceled: true, assets: null };
    const stages: string[] = [];
    expect(await importFiles('', (label) => stages.push(label))).toBeNull();
    expect(stages).toEqual([]);
  });
});
