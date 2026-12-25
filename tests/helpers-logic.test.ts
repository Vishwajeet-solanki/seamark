import { describe, expect, it } from 'vitest';

import { BACKUP_FILE, makeManifest, parseManifest, remapRecords } from '@/shared/backup';
import { hashBytes, hashText } from '@/shared/hash';
import { insertCodeBlock, insertLink, newDocumentText, toggleLinePrefix, wrapSelection } from '@/shared/markdown-edit';
import { nextRate, rateLabel, speechChunks } from '@/shared/speech';
import { describeUpdate, hasChanges, planMirror, planUpdate } from '@/shared/sync-plan';
import { countTags, hasTag, tagKey } from '@/shared/tags';

describe('updating an import from its source', () => {
  it('adds, updates and removes what changed at the source, and leaves edits made here alone', () => {
    const imported = { 'a.md': 'a1', 'b.md': 'b1', 'c.md': 'c1', 'd.md': 'd1', 'e.md': 'e1' };
    const local = { 'a.md': 'a1', 'b.md': 'b-edited', 'c.md': 'c1', 'd.md': 'd-edited', 'e.md': null, 'new.md': null, 'mine.md': 'm' };
    const incoming = { 'a.md': 'a2', 'b.md': 'b2', 'e.md': 'e2', 'new.md': 'n1', 'mine.md': 'other' };
    const plan = planUpdate(imported, local, incoming);
    expect(plan).toEqual({
      add: ['e.md', 'new.md'], // new at the source, or deleted here but changed there
      update: ['a.md'], // changed there, untouched here
      remove: ['c.md'], // gone there, untouched here
      conflicts: ['b.md', 'mine.md'], // edited here and changed there / a different file in the way
      kept: ['d.md'], // gone there, but edited here
      unchanged: 0,
    });
    expect(hasChanges(plan)).toBe(true);
    expect(describeUpdate(plan)).toBe('2 new, 1 updated, 1 removed');
    expect(describeUpdate(plan, 2)).toBe('2 new, 3 updated, 1 removed');
  });

  it('does nothing when only Seamark changed things', () => {
    const plan = planUpdate({ 'a.md': 'a1' }, { 'a.md': 'mine' }, { 'a.md': 'a1' });
    expect(hasChanges(plan)).toBe(false);
    expect(describeUpdate(plan)).toBe('nothing changed');
  });

  it('mirrors a linked phone folder by size and time', () => {
    const before = { 'a.md': { size: 1, mtime: 1 }, 'b.md': { size: 2, mtime: 2 }, 'gone.md': { size: 3, mtime: 3 } };
    const now = { 'a.md': { size: 1, mtime: 1 }, 'b.md': { size: 2, mtime: 9 }, 'c.md': { size: 4, mtime: 4 } };
    expect(planMirror(before, now, () => true)).toEqual({ add: ['c.md'], change: ['b.md'], remove: ['gone.md'] });
    // A copy that went missing here is copied again.
    expect(planMirror(before, now, (p) => p !== 'a.md').add).toEqual(['a.md', 'c.md']);
  });
});

describe('fingerprints', () => {
  it('match for the same bytes, whether read as text or as a file', () => {
    expect(hashText('héllo\n')).toBe(hashBytes(new TextEncoder().encode('héllo\n')));
    expect(hashText('a')).not.toBe(hashText('b'));
    expect(hashText('')).toBe(hashText(''));
  });
});

describe('tags', () => {
  it('counts each tag once per document, whatever its spelling', () => {
    const counts = countTags([['Redis', 'caching'], ['#redis'], ['redis', 'Redis'], ['Queues']]);
    expect(counts).toEqual([
      { key: 'redis', count: 3, tag: 'redis' },
      { key: 'caching', count: 1, tag: 'caching' },
      { key: 'queues', count: 1, tag: 'Queues' },
    ]);
    expect(tagKey(' #Event  Sourcing ')).toBe('event sourcing');
    expect(hasTag(['Event sourcing'], 'event sourcing')).toBe(true);
  });
});

describe('reading aloud', () => {
  it('keeps short paragraphs whole and splits long ones at sentence ends', () => {
    expect(speechChunks('  One.   Two.  ')).toEqual(['One. Two.']);
    const long = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} is here.`).join(' ');
    const chunks = speechChunks(long, 200);
    expect(chunks.every((c) => c.length <= 200)).toBe(true);
    expect(chunks.every((c) => c.endsWith('.'))).toBe(true);
    expect(chunks.join(' ')).toBe(long);
    // One endless "sentence" still fits.
    expect(speechChunks('word '.repeat(300), 100).every((c) => c.length <= 100)).toBe(true);
  });

  it('cycles through speeds', () => {
    expect(nextRate(1)).toBe(1.25);
    expect(nextRate(1.75)).toBe(0.8);
    expect(rateLabel(1)).toBe('1×');
    expect(rateLabel(1.25)).toBe('1.25×');
  });
});

describe('editor formatting', () => {
  it('wraps and unwraps a selection, or inserts a placeholder', () => {
    expect(wrapSelection('make bold', { start: 5, end: 9 }, '**')).toEqual({ text: 'make **bold**', selection: { start: 7, end: 11 } });
    expect(wrapSelection('make **bold**', { start: 7, end: 11 }, '**')).toEqual({ text: 'make bold', selection: { start: 5, end: 9 } });
    expect(wrapSelection('x ', { start: 2, end: 2 }, '_')).toEqual({ text: 'x _text_', selection: { start: 3, end: 7 } });
  });

  it('toggles block prefixes on every selected line, replacing other kinds', () => {
    const text = 'one\ntwo\n\nthree';
    expect(toggleLinePrefix(text, { start: 0, end: 7 }, '- ').text).toBe('- one\n- two\n\nthree');
    expect(toggleLinePrefix('- one\n- two', { start: 0, end: 11 }, '- ').text).toBe('one\ntwo');
    expect(toggleLinePrefix('- one\n- two', { start: 0, end: 11 }, '1. ').text).toBe('1. one\n2. two');
    expect(toggleLinePrefix('## Title', { start: 4, end: 4 }, '> ').text).toBe('> Title');
    const caret = toggleLinePrefix('hello', { start: 2, end: 2 }, '## ');
    expect(caret).toEqual({ text: '## hello', selection: { start: 5, end: 5 } });
  });

  it('makes links and code blocks with the cursor where typing continues', () => {
    expect(insertLink('see docs', { start: 4, end: 8 })).toEqual({ text: 'see [docs](https://)', selection: { start: 11, end: 19 } });
    const block = insertCodeBlock('a\nb', { start: 2, end: 3 });
    expect(block.text).toBe('a\n```\nb\n```');
    expect(block.text.slice(block.selection.start, block.selection.end)).toBe('b');
    expect(newDocumentText('  My   note ')).toBe('# My note\n\n');
  });
});

describe('backups', () => {
  it('reads its own manifest back, dropping what is malformed', () => {
    const manifest = makeManifest(
      {
        favorites: [{ path: 'A/a.md', addedAt: 5 }],
        reading: [{ path: 'A/a.md', fraction: 0.4, headingId: 'x', offset: 10, openedAt: 6, finished: false }],
        highlights: [
          { id: 'h1', path: 'A/a.md', exact: 'word', prefix: '', suffix: '', start: 3, color: 'green', note: 'n', createdAt: 1, updatedAt: 2 },
        ],
        sources: [
          { path: 'A', kind: 'github', spec: { owner: 'o' }, revision: 'abc', files: {}, addedAt: 1, updatedAt: null },
          { path: 'L', kind: 'linked', spec: { uri: 'content://x' }, revision: null, files: {}, addedAt: 1, updatedAt: null },
        ],
        reviews: [],
        studyDays: [],
      },
      1,
      ['Later'],
      new Date('2026-12-08T00:00:00Z'),
    );
    const parsed = parseManifest(JSON.stringify({ ...manifest, favorites: [...manifest.favorites, { nope: 1 }] }))!;
    expect(parsed.favorites).toEqual([{ path: 'A/a.md', addedAt: 5 }]);
    expect(parsed.highlights[0]).toMatchObject({ id: 'h1', color: 'green', note: 'n' });
    expect(parsed.folders).toEqual(['Later']);
    expect(parseManifest('{"format":"other"}')).toBeNull();
    expect(parseManifest('not json')).toBeNull();
    expect(BACKUP_FILE).toBe('seamark-backup.json');

    // Restored files can land elsewhere ("A" was taken): records follow; linked folders don't come back.
    const moved = remapRecords(parsed, (p) => (p.startsWith('A') ? `A 2${p.slice(1)}` : null));
    expect(moved.favorites[0]!.path).toBe('A 2/a.md');
    expect(moved.sources.map((s) => s.path)).toEqual(['A 2']);
  });
});
