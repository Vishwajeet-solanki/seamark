import fs from 'node:fs';
import nodePath from 'node:path';

import { strToU8, zipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Review } from '@/shared/study';

import { current } from './support/node-sqlite';

/**
 * Managing files and folders, with the real database over real files: what is
 * on disk, what the index lists, and what belongs to each document (its
 * highlights, position, favourite, flashcards, draft) must stay in step
 * whatever is done, and whatever things are called.
 */

vi.mock('expo-sqlite', () => import('./support/node-sqlite'));
vi.mock('expo-file-system', () => import('./support/fake-file-system'));
const phone = vi.hoisted(() => ({ os: 'android' }));
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return phone.os;
    },
  },
}));
vi.mock('expo-clipboard', () => ({ getStringAsync: async () => '' }));
vi.mock('expo-document-picker', () => ({ getDocumentAsync: async () => ({ canceled: true, assets: null }) }));

type Db = typeof import('@/lib/db');
type LibraryFs = typeof import('@/lib/library-fs');
let disk: typeof import('./support/fake-file-system');
let db: Db;
let files: LibraryFs;
let library: typeof import('@/lib/library');
let index: () => Promise<unknown>;
let write: (path: string, content: string) => void;

// Starts the app afresh on an empty phone.
async function start(os: 'android' | 'ios') {
  phone.os = os;
  vi.resetModules();
  // Through the mock, so it is the same stand-in disk the app's code writes to.
  disk = (await import('expo-file-system')) as unknown as typeof disk;
  disk.resetFakeFileSystem();
  if (os === 'ios') {
    // The library is the Documents folder itself, on a disk that writes accents its own way.
    fs.rmdirSync(disk.LIBRARY_ROOT);
    disk.phoneQuirks.accentsApart = true;
  }
  current.db = null;
  db = await import('@/lib/db');
  files = await import('@/lib/library-fs');
  library = await import('@/lib/library');
  index = (await import('@/lib/indexer')).indexLibrary;
  write = (await import('@/lib/import/common')).writeLibraryFile;
}

beforeEach(() => start('android'));

const review = (path: string, card: string): Review => ({
  path,
  card,
  due: 5,
  stability: 3,
  difficulty: 5,
  reps: 1,
  lapses: 0,
  last: 1,
  introduced: 1,
  suspended: false,
  updatedAt: 1,
});

/** Gives a document one of everything that is kept about it. */
function remember(path: string, id: string) {
  db.addHighlight(path, { exact: id, prefix: '', suffix: '', start: 0 }, 'yellow', `note ${id}`);
  db.setFavorite(path, true);
  db.markOpened(path);
  db.putReview(review(path, id));
  db.saveDraft({ path, text: `draft ${id}`, base: 'b', updatedAt: 1 });
}

function kept(path: string) {
  return {
    highlights: db.highlightsFor(path).map((h) => h.exact),
    favourite: db.isFavorite(path),
    opened: !!db.getReading(path),
    cards: db.reviewsUnder(path).map((r) => r.card),
    draft: db.getDraft(path)?.text ?? null,
  };
}

const everything = (id: string) => ({ highlights: [id], favourite: true, opened: true, cards: [id], draft: `draft ${id}` });

const root = () => (phone.os === 'ios' ? nodePath.dirname(disk.LIBRARY_ROOT) : disk.LIBRARY_ROOT);
const text = (path: string) => fs.readFileSync(nodePath.join(root(), phone.os === 'ios' ? path.normalize('NFD') : path), 'utf8');

// Everything in the library, folders with a "/" at the end, named the way the app names it.
function tree(): string[] {
  const walk = (dir: string, prefix: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
      const path = `${prefix}${d.name}`;
      return d.isDirectory() ? [`${path}/`, ...walk(nodePath.join(dir, d.name), `${path}/`)] : [path];
    });
  return walk(root(), '')
    .map((p) => (phone.os === 'ios' ? p.normalize('NFC') : p))
    .sort();
}

const docsOnDisk = () => tree().filter((p) => /\.md$/.test(p));
const foldersOnDisk = () => tree().flatMap((p) => (p.endsWith('/') ? [p.slice(0, -1)] : []));

/** The same numbers on every run, so a failure can be repeated. */
function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const NAMES = [
  'Notes',
  'Reading list',
  '100% done_now',
  'a_b%c',
  'C# tips',
  'What now?',
  'Café crème',
  '日本語ノート',
  'हिन्दी नोट्स',
  '📚 Books 👩‍💻',
  "It's “quoted”",
  '01 - Intro',
  'v1.2.3',
  '.hidden',
  'Re: plan / draft',
  'SQLite',
  'x'.repeat(140),
  '한국어 문서 '.repeat(20),
];

// Seamark may refuse, saying why; anything else that goes wrong is a fault.
function unlessRefused(run: () => void): boolean {
  try {
    run();
    return true;
  } catch (err) {
    expect((err as Error).message).toMatch(/already there|too long for your phone/);
    return false;
  }
}

describe('whatever is done to files and folders', () => {
  const runs = (['android', 'ios'] as const).flatMap((os) => [1, 2, 3, 4, 5, 6].map((seed) => ({ os, seed })));
  it.each(runs)('keeps every document, and everything about it ($os, run $seed)', async ({ os, seed }) => {
    await start(os);
    const next = random(seed);
    const pick = <T,>(list: T[]): T => list[Math.floor(next() * list.length)]!;
    const alive = new Set<string>();
    let made = 0;

    const check = async () => {
      await index();
      const onDisk = docsOnDisk();
      expect(onDisk.map((p) => /# (doc-\d+)/.exec(text(p))![1]).sort()).toEqual([...alive].sort());
      expect(db.allDocs().map((d) => d.path).sort()).toEqual(onDisk);
      for (const path of onDisk) expect({ path, ...kept(path) }).toEqual({ path, ...everything(/# (doc-\d+)/.exec(text(path))![1]!) });
      expect(db.allHighlights()).toHaveLength(alive.size);
      expect(db.reviewsUnder()).toHaveLength(alive.size);
      // Every folder is there to be opened, from the top down.
      const listed: string[] = [];
      const open = (folder: string) => {
        for (const entry of library.listFolder(folder)) {
          if (entry.kind !== 'folder') continue;
          listed.push(entry.path);
          open(entry.path);
        }
      };
      open('');
      expect(listed.sort()).toEqual(foldersOnDisk().sort());
      expect(files.allFolders().map((f) => f.path).sort()).toEqual(listed);
    };

    for (let step = 0; step < 90; step++) {
      const folders = foldersOnDisk();
      const docs = docsOnDisk();
      const roll = next();
      if (roll < 0.22 || !folders.length) {
        const parent = folders.length && next() < 0.7 ? pick(folders) : '';
        const name = pick(NAMES);
        unlessRefused(() => files.createFolder(parent, name));
      } else if (roll < 0.5) {
        const id = `doc-${++made}`;
        const folder = pick(folders);
        const path = `${folder}/${files.freeChildName(folder, `${pick(NAMES)}.md`)}`;
        if (unlessRefused(() => write(path, `# ${id}\n\nSome words.`))) {
          alive.add(id);
          await index();
          remember(path, id);
        }
      } else if (roll < 0.72) {
        const from = pick([...folders, ...docs]);
        const to = pick(next() < 0.2 ? [''] : folders);
        // Refused moves (into itself, to where it is, a document at the top) must change nothing.
        await files.moveEntry(from, to).catch(() => null);
      } else if (roll < 0.94) {
        const from = pick([...folders, ...docs]);
        const isDoc = docs.includes(from);
        const name = isDoc ? `${pick(NAMES)}.md` : pick(NAMES);
        unlessRefused(() => files.renameEntry(from, name));
      } else {
        const target = pick(docs.length && next() < 0.7 ? docs : folders);
        const gone = docs.filter((p) => p === target || p.startsWith(`${target}/`)).map((p) => /# (doc-\d+)/.exec(text(p))![1]!);
        files.deleteEntry(target);
        for (const id of gone) alive.delete(id);
      }
      if (step % 6 === 5) await check();
    }
    await check();
    expect(made).toBeGreaterThan(8);
  });
});

describe('accented names on an iPhone', () => {
  const NAMES_THERE = ['Café.md', '한국어 노트.md', 'がぎぐ.md', 'Tiếng Việt.md'];

  it('keep what belongs to a document when it is renamed, moved or linked to', async () => {
    await start('ios');
    for (const name of NAMES_THERE) {
      write('A/plain.md', '# x');
      await index();
      remember('A/plain.md', name);
      const renamed = files.renameEntry('A/plain.md', name);
      await index();
      expect(kept(renamed)).toEqual(everything(name));
      const moved = await files.moveEntry(renamed, files.createFolder('', 'Séoul'));
      await index();
      expect(db.allDocs().map((d) => d.path)).toContain(moved);
      expect(kept(moved)).toEqual(everything(name));
      const { resolveLink } = await import('@/shared/links');
      expect(resolveLink(encodeURI(name), `${moved}-beside.md`, library.linkContext())).toMatchObject({ kind: 'doc', path: moved });
    }
  });

  it('are put right, once, in a library from before', async () => {
    await start('ios');
    db.getDb().runSync("DELETE FROM kv WHERE key = 'composedPaths'");
    write('A/Café.md', '# x');
    const old = 'A/Café.md'.normalize('NFD');
    remember(old, 'kept');
    const files2 = { ['Café.md'.normalize('NFD')]: { size: 1, mtime: 1 } };
    db.saveSource({ path: old, kind: 'url', spec: {}, revision: null, files: files2, addedAt: 1, checkedAt: null, updatedAt: null });

    vi.resetModules();
    db = await import('@/lib/db');
    expect(kept('A/Café.md')).toEqual(everything('kept'));
    expect(kept(old).highlights).toEqual([]);
    expect(Object.keys(db.getSource('A/Café.md')!.files)).toEqual(['Café.md']);
  });
});

describe('folders with similar names', () => {
  const row = (path: string) => ({
    path,
    folder: path.slice(0, path.lastIndexOf('/')),
    book: path.slice(0, path.indexOf('/')),
    name: path.slice(path.lastIndexOf('/') + 1),
    size: 1,
    mtime: 1,
    meta: { title: path, description: '', tags: [], slug: null, date: null, headings: [], words: 1, minutes: 1, diagrams: 0, text: 'words' },
  });

  it('are never mixed up, not even when only capitals tell them apart', () => {
    const paths = ['notes/a.md', 'Notes/a.md', 'notes 2/a.md', 'n_tes/a.md', 'notes%/a.md', 'notes/sub/b.md'];
    db.upsertDocs(paths.map(row) as Parameters<Db['upsertDocs']>[0]);
    for (const p of paths) remember(p, p);

    expect(db.docsUnder('notes').map((d) => d.path).sort()).toEqual(['notes/a.md', 'notes/sub/b.md']);
    expect(db.docsUnder('n_tes').map((d) => d.path)).toEqual(['n_tes/a.md']);
    expect(db.reviewsUnder('Notes').map((r) => r.path)).toEqual(['Notes/a.md']);
    expect(db.searchDocs('words', 60, 'notes').map((h) => h.path).sort()).toEqual(['notes/a.md', 'notes/sub/b.md']);

    db.renamePaths('notes', 'Moved');
    expect(db.allDocs().map((d) => d.path).sort()).toEqual(['Moved/a.md', 'Moved/sub/b.md', 'Notes/a.md', 'n_tes/a.md', 'notes 2/a.md', 'notes%/a.md']);
    expect(kept('Notes/a.md')).toEqual(everything('Notes/a.md'));
    expect(kept('Moved/a.md')).toEqual(everything('notes/a.md'));
  });

  it('can take the place of something that disappeared outside the app', async () => {
    write('Work/plan.md', '# old plan');
    write('Drafts/plan.md', '# new plan');
    await index();
    remember('Drafts/plan.md', 'new');
    db.markOpened('Work/plan.md');
    db.setFavorite('Work/plan.md', true);
    // Deleted in the Files app; what is known about it is kept in case it comes back.
    fs.rmSync(nodePath.join(disk.LIBRARY_ROOT, 'Work/plan.md'));

    expect(await files.moveEntry('Drafts/plan.md', 'Work')).toBe('Work/plan.md');
    await index();
    expect(db.allDocs().map((d) => d.path)).toEqual(['Work/plan.md']);
    expect(kept('Work/plan.md')).toEqual(everything('new'));
    expect(db.searchDocs('plan').map((h) => h.path)).toEqual(['Work/plan.md']);
  });

  it('are forgotten altogether when deleted, and nothing beside them is', async () => {
    write('Work/a.md', '# a');
    write('Work 2/a.md', '# b');
    await index();
    // Too big to index, or gone from the phone already: its notes still belong to the folder.
    for (const path of ['Work/a.md', 'Work/huge.md', 'Work 2/a.md']) remember(path, path);
    files.deleteEntry('Work');
    expect(db.allHighlights().map((h) => h.path)).toEqual(['Work 2/a.md']);
    expect(db.reviewsUnder().map((r) => r.path)).toEqual(['Work 2/a.md']);
    expect(db.getDraft('Work/huge.md')).toBeNull();
    expect(kept('Work 2/a.md')).toEqual(everything('Work 2/a.md'));
  });

  it('moves what is kept about a document the index has not read', async () => {
    write('A/big.md', '# big');
    db.markOpened('A/big.md');
    db.setFavorite('A/big.md', true);
    files.createFolder('', 'B');
    await files.moveEntry('A/big.md', 'B');
    expect(db.isFavorite('B/big.md')).toBe(true);
    expect(db.getReading('B/big.md')).not.toBeNull();
    expect(db.getReading('A/big.md')).toBeNull();
  });
});

describe('names', () => {
  it('stay exactly as they are when something is moved', async () => {
    // As the Files app or an archive may bring them: characters Seamark would not type itself.
    disk.rawFolder('In');
    const names = ['What is TTL?.md', 'Plan: part 1.md', `${'long title '.repeat(18)}end.md`];
    for (const name of names) fs.writeFileSync(nodePath.join(disk.LIBRARY_ROOT, 'In', name), '# x');
    files.createFolder('', 'Out');
    for (const name of names) expect(await files.moveEntry(`In/${name}`, 'Out')).toBe(`Out/${name}`);
    await index();
    expect(db.allDocs()).toHaveLength(names.length);
  });

  it('that are too long are shortened without losing the extension', async () => {
    files.createFolder('', 'A');
    write('A/a.md', '# a');
    const path = files.renameEntry('A/a.md', `${'यह एक बहुत लंबा नाम है '.repeat(12)}.md`);
    expect(path).toMatch(/\.md$/);
    expect(strToU8(path.slice(2)).length).toBeLessThanOrEqual(255);
    await index();
    expect(db.allDocs()).toHaveLength(1);
  });

  it('are refused when they would put what is inside out of reach', async () => {
    await start('ios');
    let folder = '';
    for (let i = 0; i < 6; i++) folder = files.createFolder(folder, `${i} ${'x'.repeat(100)}`);
    write(`${folder}/deep.md`, '# deep');
    await index();
    const before = tree();
    // The rename itself would work; the document inside could then never be opened again.
    expect(() => files.renameEntry(folder.split('/')[0]!, '한국어 '.repeat(30))).toThrow(/too long for your phone/);
    expect(tree()).toEqual(before);
    expect(text(`${folder}/deep.md`)).toBe('# deep');
    // Nor an empty folder.
    files.deleteEntry(`${folder}/deep.md`);
    expect(() => files.renameEntry(folder.split('/')[0]!, '한국어 '.repeat(30))).toThrow(/too long for your phone/);
  });

  it('that are only taken by something hidden from view are still explained', () => {
    files.createFolder('', 'SQLite');
    expect(library.listFolder('').map((e) => e.path)).toEqual(['SQLite']);
    expect(() => files.renameEntry('SQLite', 'SQLite')).not.toThrow();
  });
});

describe('links between documents', () => {
  it('still open after the document they point to moves to another folder', async () => {
    write('Courses/intro.md', 'See [caching](../Systems/caching.md) and [read me](../Systems/README.md).');
    write('Systems/caching.md', '# Caching');
    write('Systems/README.md', '# Systems');
    files.createFolder('', 'Archive');
    await index();
    const { resolveLink } = await import('@/shared/links');
    const go = (href: string) => resolveLink(href, 'Courses/intro.md', library.linkContext());
    expect(go('../Systems/caching.md#top')).toEqual({ kind: 'doc', path: 'Systems/caching.md', anchor: 'top' });

    await files.moveEntry('Systems/caching.md', 'Archive');
    expect(go('../Systems/caching.md#top')).toEqual({ kind: 'doc', path: 'Archive/caching.md', anchor: 'top' });

    // Not a guess: with two of that name, or a name every folder has, there is no telling which.
    write('Elsewhere/caching.md', '# Another');
    await files.moveEntry('Systems/README.md', 'Archive');
    await index();
    expect(go('../Systems/caching.md').kind).toBe('unresolved');
    expect(go('../Systems/README.md').kind).toBe('unresolved');
  });
});

describe('pictures', () => {
  it('still show after their document moves to another folder', async () => {
    write('Course/a.md', '![one](images/flow%20chart.png) ![[shot.png]] ![two](images/both.png)');
    write('Course/images/flow chart.png', 'flow');
    write('Course/images/shot.png', 'shot');
    write('Course/images/both.png', 'first');
    files.createFolder('', 'Archive');
    const { loadImageAssets } = await import('@/lib/assets');
    const shown = async (path: string) => Object.keys(await loadImageAssets(text(path), path)).sort();
    expect(await shown('Course/a.md')).toHaveLength(3);

    const moved = await files.moveEntry('Course/a.md', 'Archive');
    expect(await shown(moved)).toHaveLength(3);
    // Two pictures fit what is written: showing the wrong one would be worse than none.
    write('Other/images/both.png', 'second');
    expect(await shown(moved)).toHaveLength(2);
  });
});

describe('archives and backups', () => {
  it('bring back empty folders too', async () => {
    write('Work/a.md', '# a');
    files.createFolder('Work', 'Later');
    files.createFolder('Work/Later', 'Much later');
    files.createFolder('', 'Ideas');
    await index();
    const { exportArchive } = await import('@/lib/export');
    const { importZipBytes } = await import('@/lib/import/zip');
    const archive = await exportArchive('');
    const bytes = await archive.file.bytes();
    const before = tree();
    for (const top of ['Work', 'Ideas']) files.deleteEntry(top);
    expect(tree()).toEqual([]);
    importZipBytes(bytes, { into: '', archiveName: 'x' });
    expect(tree()).toEqual(before);
  });

  it('leave nothing half-made behind when unpacking fails', async () => {
    const { importZipBytes } = await import('@/lib/import/zip');
    // A file and a folder of the same name can't both be written.
    const bytes = zipSync({ 'Pack/a.md': strToU8('# a'), 'Pack/b.md': strToU8('# b'), 'Pack/b.md/c.md': strToU8('# c') });
    expect(() => importZipBytes(bytes, { into: '', archiveName: 'Pack' })).toThrow();
    expect(tree()).toEqual([]);
  });
});
