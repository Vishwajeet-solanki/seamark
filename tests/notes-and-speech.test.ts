import { beforeEach, describe, expect, it, vi } from 'vitest';

import { countNotes, groupNotes, groupsAsMarkdown, noteFolders } from '@/shared/all-notes';
import type { Highlight } from '@/shared/annotations';
import { speechChunks } from '@/shared/speech';
import { sampleText } from '@/shared/voices';
import { useSettings } from '@/stores/settings';
import { AUTOMATIC, useSpeech } from '@/stores/speech';
import { useToast } from '@/stores/toast';

const { spoken, voices } = vi.hoisted(() => ({
  spoken: [] as { text: string; options: Record<string, unknown> }[],
  voices: { list: [] as { identifier: string; language: string; quality: string }[] },
}));

vi.mock('@/lib/db', async () => await import('./support/fake-db'));
vi.mock('react-native', () => ({ Platform: { OS: 'android' }, PixelRatio: { getFontScale: () => 1 } }));
vi.mock('expo-speech', () => ({
  stop: () => {},
  speak: (text: string, options: Record<string, unknown>) => spoken.push({ text, options }),
  getAvailableVoicesAsync: async () => voices.list,
}));

const note = (over: Partial<Highlight>): Highlight => ({
  id: Math.random().toString(36),
  path: 'Course/1-a.md',
  exact: 'words',
  prefix: '',
  suffix: '',
  start: 0,
  color: 'yellow',
  note: '',
  createdAt: 0,
  updatedAt: 0,
  ...over,
});

describe('all notes', () => {
  const titles = new Map([
    ['Course/1-a.md', 'Caching'],
    ['Course/10-b.md', 'Queues'],
    ['Diary/x.md', 'Café notes'],
  ]);
  const notes = [
    note({ path: 'Diary/x.md', exact: 'espresso', color: 'pink' }),
    note({ path: 'Course/10-b.md', exact: 'back pressure', note: 'Ask about this' }),
    note({ path: 'Course/1-a.md', exact: 'later', start: 90, color: 'blue' }),
    note({ path: 'Course/1-a.md', exact: 'sooner', start: 10 }),
    note({ path: 'Gone/old-file.md', exact: 'kept' }),
  ];
  const words = (filter: Parameters<typeof groupNotes>[2]) => groupNotes(notes, titles, filter).flatMap((g) => g.items.map((h) => h.exact));

  it('groups by document in book order, and keeps notes whose document is away', () => {
    const groups = groupNotes(notes, titles);
    expect(groups.map((g) => [g.title, g.where, g.here])).toEqual([
      ['Caching', 'Course', true],
      ['Queues', 'Course', true],
      ['Café notes', 'Diary', true],
      ['Old file', 'Gone', false],
    ]);
    expect(groups[0]!.items.map((h) => h.exact)).toEqual(['sooner', 'later']);
    expect(noteFolders(notes)).toEqual(['Course', 'Diary', 'Gone']);
    expect(countNotes(groups)).toBe(5);
  });

  it('filters by colour, folder, notes and words, whatever their case and accents', () => {
    expect(words({ colors: ['blue', 'pink'] })).toEqual(['later', 'espresso']);
    expect(words({ folder: 'Course' })).toEqual(['sooner', 'later', 'back pressure']);
    expect(words({ noted: true })).toEqual(['back pressure']);
    expect(words({ query: 'ASK pressure' })).toEqual(['back pressure']);
    expect(words({ query: 'cafe' })).toEqual(['espresso']);
    expect(words({ query: 'cafe', titles: false })).toEqual([]);
  });

  it('writes what is shown as one Markdown document', () => {
    expect(groupsAsMarkdown('Notes', groupNotes(notes, titles, { query: 'e', folder: 'Course' }))).toBe(
      '# Notes\n\n## Caching\n\n*Course*\n\n> sooner\n\n> later\n\n## Queues\n\n*Course*\n\n> back pressure\n\nAsk about this\n',
    );
  });
});

describe('reading aloud', () => {
  beforeEach(() => {
    spoken.length = 0;
    voices.list = [];
    useSpeech.getState().stop();
    useToast.setState({ current: null });
    useSettings.getState().update({ voices: {} });
    vi.spyOn(Intl, 'DateTimeFormat').mockReturnValue({ resolvedOptions: () => ({ locale: 'en-GB' }) } as Intl.DateTimeFormat);
  });

  const read = (lang: string | null) => useSpeech.getState().start('a.md', 'A', { blocks: ['One.', 'Two.'], start: 0, lang });

  it('remembers the speed', async () => {
    await read(null);
    useSpeech.getState().setRate(1.5);
    expect(useSettings.getState().speechRate).toBe(1.5);
    useSpeech.getState().stop();
    useSpeech.setState({ rate: 1 }); // the app was restarted
    await read(null);
    expect(spoken.at(-1)!.options.rate).toBe(1.5);
  });

  it('uses a voice for the document’s language, and the phone’s own otherwise', async () => {
    voices.list = [
      { identifier: 'de-low', language: 'de-DE', quality: 'Default' },
      { identifier: 'de-good', language: 'de-DE', quality: 'Enhanced' },
    ];
    await read('de');
    expect(spoken.at(-1)!.options).toMatchObject({ voice: 'de-good', language: 'de' });
    await read('en');
    expect(spoken.at(-1)!.options.voice).toBeUndefined();
    await read(null);
    expect(spoken.at(-1)!.options.voice).toBeUndefined();
    expect(useToast.getState().current).toBeNull();
    await read('fr');
    expect(spoken.at(-1)!.options.voice).toBeUndefined();
    expect(useToast.getState().current?.message).toContain('no voice for this document’s language');
  });

  it('reads in the voice picked for a language, while the phone still has it', async () => {
    voices.list = [
      { identifier: 'en-a', language: 'en-GB', quality: 'Default' },
      { identifier: 'de-a', language: 'de-DE', quality: 'Enhanced' },
      { identifier: 'de-b', language: 'de-DE', quality: 'Default' },
    ];
    const { setVoice } = useSpeech.getState();
    await setVoice('en', { id: 'en-a', name: 'A' });
    await setVoice('de', { id: 'de-b', name: 'B' });
    await read(null);
    expect(spoken.at(-1)!.options).toMatchObject({ voice: 'en-a', language: 'en' });
    await read('de-AT');
    expect(spoken.at(-1)!.options).toMatchObject({ voice: 'de-b', language: 'de' });

    voices.list = voices.list.filter((v) => v.identifier !== 'de-b');
    await read('de');
    expect(spoken.at(-1)!.options.voice).toBe('de-a');
    await setVoice('en', null);
    await read('en');
    expect(spoken.at(-1)!.options.voice).toBeUndefined();
  });

  it('carries on in a new voice from the same paragraph', async () => {
    voices.list = [{ identifier: 'en-a', language: 'en-GB', quality: 'Default' }];
    await read('en');
    useSpeech.getState().next();
    await useSpeech.getState().setVoice('en', { id: 'en-a', name: 'A' });
    expect(spoken.at(-1)).toMatchObject({ text: 'Two.', options: { voice: 'en-a' } });
    const count = spoken.length;
    await useSpeech.getState().setVoice('fr', { id: 'fr-a', name: 'F' });
    expect(spoken).toHaveLength(count);
  });

  it('goes back to the usual voice when the picked one cannot speak', async () => {
    voices.list = [{ identifier: 'en-a', language: 'en-GB', quality: 'Default' }];
    await useSpeech.getState().setVoice('en', { id: 'en-a', name: 'A' });
    await read('en');
    (spoken.at(-1)!.options.onError as () => void)();
    expect(spoken.at(-1)).toMatchObject({ text: 'One.' });
    expect(spoken.at(-1)!.options.voice).toBeUndefined();
    expect(useSpeech.getState().status).toBe('playing');
    expect(useToast.getState().current?.message).toContain('isn’t ready');
    (spoken.at(-1)!.options.onError as () => void)();
    expect(useSpeech.getState().status).toBe('idle');
  });

  it('tries a voice out, pausing the document being read', async () => {
    await read('en');
    const { preview } = useSpeech.getState();
    await preview('de', { id: 'de-a', name: 'A' });
    expect(useSpeech.getState()).toMatchObject({ status: 'paused', previewing: 'de-a' });
    expect(spoken.at(-1)).toMatchObject({ text: sampleText('de'), options: { voice: 'de-a', language: 'de' } });

    // Another one replaces it, and the first one ending late changes nothing.
    const first = spoken.at(-1)!.options.onDone as () => void;
    await preview('en', null);
    first();
    expect(useSpeech.getState().previewing).toBe(AUTOMATIC);
    expect(spoken.at(-1)!.options.voice).toBeUndefined();
    (spoken.at(-1)!.options.onDone as () => void)();
    expect(useSpeech.getState().previewing).toBeNull();

    // Pressed again, it stops. Playing the document stops it too.
    const count = spoken.length;
    await preview('en', null);
    await preview('en', null);
    expect(useSpeech.getState().previewing).toBeNull();
    expect(spoken).toHaveLength(count + 1);
    await preview('en', null);
    useSpeech.getState().toggle();
    expect(useSpeech.getState()).toMatchObject({ status: 'playing', previewing: null });
    expect(spoken.at(-1)!.text).toBe('One.');
  });

  it('splits long Chinese and Japanese text at its own full stops', () => {
    expect(speechChunks('今日は雨です。明日は晴れです。', 9)).toEqual(['今日は雨です。', '明日は晴れです。']);
  });
});
