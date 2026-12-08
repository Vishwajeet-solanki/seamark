import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import {
  checkMove,
  followRenames,
  homeForSingleDoc,
  isInside,
  looseRootDocs,
  UNCLASSIFIED,
  withRename,
} from '@/shared/library-rules';
import { safeRelativePath } from '@/shared/paths';
import { looksLikeZip, planZipImport } from '@/shared/zip-plan';

describe('organising the library', () => {
  it('sends lone documents to Unclassified unless added inside a folder', () => {
    expect(homeForSingleDoc('')).toBe(UNCLASSIFIED);
    expect(homeForSingleDoc(null)).toBe(UNCLASSIFIED);
    expect(homeForSingleDoc('Courses/HLD')).toBe('Courses/HLD');
  });

  it('finds loose documents at the top level', () => {
    expect(
      looseRootDocs([
        { name: 'notes.md', isDirectory: false },
        { name: 'Courses', isDirectory: true },
        { name: 'photo.png', isDirectory: false },
        { name: 'todo.markdown', isDirectory: false },
      ]),
    ).toEqual(['notes.md', 'todo.markdown']);
  });

  it('allows sensible moves only', () => {
    expect(checkMove('A/doc.md', false, 'B')).toEqual({ ok: true });
    expect(checkMove('A/doc.md', false, 'A')).toMatchObject({ ok: false });
    expect(checkMove('A/doc.md', false, '')).toMatchObject({ ok: false, reason: 'Documents live in folders.' });
    expect(checkMove('A', true, 'A/B')).toMatchObject({ ok: false, reason: 'A folder can’t go inside itself.' });
    expect(checkMove('A', true, 'A')).toMatchObject({ ok: false });
    expect(checkMove('A/B', true, '')).toEqual({ ok: true });
    expect(checkMove('A/B', true, 'C/D')).toEqual({ ok: true });
    expect(isInside('AB/c', 'A')).toBe(false);
  });

  it('follows renames and moves of an entry or a folder above it', () => {
    let renamed: Record<string, string> = {};
    renamed = withRename(renamed, 'Notes', 'Work/Notes'); // moved into Work
    expect(followRenames(renamed, 'Notes')).toBe('Work/Notes');
    expect(followRenames(renamed, 'Notes/2026/jan.md')).toBe('Work/Notes/2026/jan.md');
    expect(followRenames(renamed, 'NotesX')).toBe('NotesX');

    renamed = withRename(renamed, 'Work/Notes', 'Work/Journal'); // then renamed
    expect(followRenames(renamed, 'Notes/2026')).toBe('Work/Journal/2026');

    renamed = withRename(renamed, 'Work/Journal', 'Notes'); // and moved back
    expect(followRenames(renamed, 'Notes')).toBe('Notes');
    expect(followRenames(renamed, 'Work/Journal/a.md')).toBe('Notes/a.md');
  });
});

describe('zip archives keep their folders', () => {
  it('uses a single wrapper folder as the new folder, keeping nesting', () => {
    const plan = planZipImport(['Notes/a.md', 'Notes/b/c.md', 'Notes/b/d/e.md', 'Notes/img/x.png'], {
      archiveName: 'Notes (1)',
      keepWrapperName: true,
    });
    expect(plan.folderName).toBe('Notes');
    expect(plan.files.map((f) => f.path)).toEqual(['a.md', 'b/c.md', 'b/d/e.md', 'img/x.png']);
    expect(plan.docCount).toBe(3);
  });

  it('wraps several top-level entries in a folder named after the archive', () => {
    const plan = planZipImport(['README.md', 'guide/intro.md', 'guide/deep/more.md'], {
      archiveName: 'Handbook',
      keepWrapperName: true,
    });
    expect(plan.folderName).toBe('Handbook');
    expect(plan.files.map((f) => f.path)).toEqual(['README.md', 'guide/intro.md', 'guide/deep/more.md']);
  });

  it('names downloads by the given name and can keep only a sub-folder', () => {
    const plan = planZipImport(['repo-main/README.md', 'repo-main/docs/a.md', 'repo-main/docs/x/b.md'], {
      archiveName: 'repo – docs',
      keepWrapperName: false,
      subdir: 'docs',
    });
    expect(plan.folderName).toBe('repo – docs');
    expect(plan.files.map((f) => f.path)).toEqual(['a.md', 'x/b.md']);
  });

  it('recognises archives by their bytes, whatever they are called', () => {
    const bytes = zipSync({ 'a/b.md': strToU8('# Hi') });
    expect(looksLikeZip(bytes)).toBe(true);
    expect(looksLikeZip(strToU8('# Not a zip'))).toBe(false);
  });

  it('plans a real nested archive end to end', () => {
    const contents = {
      'Course/course.md': strToU8('# Course'),
      'Course/01-intro/module.md': strToU8('# Module'),
      'Course/01-intro/01-start.md': strToU8('# Start'),
      'Course/02-deep/01-dive/01-x.md': strToU8('# X'),
      'Course/.DS_Store': strToU8('junk'),
      '__MACOSX/Course/._course.md': strToU8('junk'),
    };
    expect(looksLikeZip(zipSync(contents))).toBe(true);
    // What the importer keeps: safe paths only (no dotfiles, no macOS resource forks).
    const names = Object.keys(contents).filter((name) => safeRelativePath(name));
    const plan = planZipImport(names, { archiveName: 'Course', keepWrapperName: true });
    expect(plan.folderName).toBe('Course');
    expect(plan.files.map((f) => f.path).sort()).toEqual(['01-intro/01-start.md', '01-intro/module.md', '02-deep/01-dive/01-x.md', 'course.md']);
  });
});
