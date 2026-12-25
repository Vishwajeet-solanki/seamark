import * as Speech from 'expo-speech';
import { create } from 'zustand';

import { baseLanguage, phoneLanguage } from '@/shared/language';
import type { SpeechScript } from '@/shared/reader-types';
import { speechChunks } from '@/shared/speech';
import { chooseVoice, sampleText, type ChosenVoice } from '@/shared/voices';

import { useSettings } from './settings';
import { toast } from './toast';

/**
 * Reading a document aloud with the phone's text-to-speech voice, one
 * paragraph at a time, so the reader can mark (and scroll to) the paragraph
 * being read and skip back and forth. Pausing stops the voice and remembers
 * the paragraph; playing again starts that paragraph over (Android's speech
 * engine cannot pause mid-sentence).
 *
 * Each language can have a voice picked for it in Seamark's settings. Without
 * one, a document in the phone's own language is read by the phone's usual
 * voice, and one in another language by the best voice for that language. The
 * speed is a setting, so it is the same next time.
 */

type Status = 'idle' | 'playing' | 'paused';

type VoiceOptions = Pick<Speech.SpeechOptions, 'voice' | 'language'>;

interface SpeechStore {
  /** The document being read, or null. */
  path: string | null;
  title: string;
  blocks: string[];
  index: number;
  status: Status;
  rate: number;
  /** The language of the document being read, when it is known. */
  lang: string | null;
  voice: VoiceOptions;
  /** The voice being tried out in settings: its id, or AUTOMATIC. */
  previewing: string | null;
  start(path: string, title: string, script: SpeechScript): Promise<void>;
  toggle(): void;
  next(): void;
  previous(): void;
  stop(): void;
  setRate(rate: number): void;
  /** Picks the voice for a language ("en"), or with null goes back to automatic. */
  setVoice(language: string, voice: ChosenVoice | null): Promise<void>;
  /** Says a sentence in a voice (null: the automatic one), or stops saying it. */
  preview(language: string, voice: ChosenVoice | null): Promise<void>;
  stopPreview(): void;
}

export const AUTOMATIC = 'automatic';

/** Marks the paragraph being read in the page (set by the reader showing `path`). */
let marker: ((index: number) => void) | null = null;
/** Each run of speech gets a number; callbacks from an older run are ignored. */
let run = 0;

export function attachSpeechMarker(fn: (index: number) => void): () => void {
  marker = fn;
  return () => {
    if (marker === fn) marker = null;
  };
}

interface VoiceChoice {
  options: VoiceOptions;
  /** The phone has voices, but none for this language. */
  missing: boolean;
}

/** The voice when none is picked: nothing to set when the phone's usual one will do. */
async function automaticVoice(lang: string | null): Promise<VoiceChoice> {
  const phone = phoneLanguage();
  if (!lang || baseLanguage(lang) === baseLanguage(phone)) return { options: {}, missing: false };
  const voices = await Speech.getAvailableVoicesAsync().catch(() => []);
  const voice = chooseVoice(lang, phone, voices);
  // Android's engine takes the bare language only ("pt", not "pt-BR"); the voice carries the region.
  if (voice) return { options: { voice: voice.identifier, language: baseLanguage(lang) }, missing: false };
  // Some phones list their voices late, or not at all: only say so when there are others.
  return { options: {}, missing: voices.length > 0 };
}

/** The voice for a document's language: the one picked for it, if the phone still has it. */
async function voiceFor(lang: string | null): Promise<VoiceChoice> {
  const language = baseLanguage(lang ?? phoneLanguage());
  const picked = useSettings.getState().voices[language];
  if (picked) {
    const voices = await Speech.getAvailableVoicesAsync().catch(() => []);
    if (voices.some((v) => v.identifier === picked.id)) return { options: { voice: picked.id, language }, missing: false };
  }
  return automaticVoice(lang);
}

function speakFrom(index: number) {
  const state = useSpeech.getState();
  let i = index;
  while (i < state.blocks.length && !speechChunks(state.blocks[i]!).length) i++;
  if (i >= state.blocks.length) {
    useSpeech.getState().stop();
    return;
  }
  const mine = ++run;
  Speech.stop();
  useSpeech.setState({ index: i, status: 'playing', previewing: null });
  marker?.(i);
  const chunks = speechChunks(state.blocks[i]!);
  chunks.forEach((chunk, n) => {
    const last = n === chunks.length - 1;
    Speech.speak(chunk, {
      ...state.voice,
      rate: state.rate,
      onDone: last
        ? () => {
            if (mine === run && useSpeech.getState().status === 'playing') speakFrom(i + 1);
          }
        : undefined,
      onError: last
        ? () => {
            if (mine !== run) return;
            if (!state.voice.voice) {
              useSpeech.getState().stop();
              return;
            }
            // Android also lists voices it has yet to download: the usual one reads instead.
            toast('That voice isn’t ready on this phone, so its usual one is reading.');
            useSpeech.setState({ voice: {} });
            speakFrom(i);
          }
        : undefined,
    });
  });
}

export const useSpeech = create<SpeechStore>((set, get) => ({
  path: null,
  title: '',
  blocks: [],
  index: 0,
  status: 'idle',
  rate: 1,
  lang: null,
  voice: {},
  previewing: null,

  async start(path, title, { blocks, start, lang }) {
    // Stops whatever is being read; a second start (or a stop) while the voice is looked up wins.
    const mine = ++run;
    Speech.stop();
    set({ previewing: null });
    const { options, missing } = await voiceFor(lang);
    if (mine !== run) return;
    if (missing) toast('This phone has no voice for this document’s language, so its usual one is reading.');
    const index = Math.max(0, Math.min(start, blocks.length - 1));
    set({ path, title, blocks, index, lang, voice: options, rate: useSettings.getState().speechRate });
    speakFrom(index);
  },
  toggle() {
    const { status, index } = get();
    if (status === 'playing') {
      run++;
      Speech.stop();
      set({ status: 'paused' });
    } else if (status === 'paused') {
      speakFrom(index);
    }
  },
  next() {
    if (get().status !== 'idle') speakFrom(get().index + 1);
  },
  previous() {
    if (get().status !== 'idle') speakFrom(Math.max(0, get().index - 1));
  },
  stop() {
    run++;
    Speech.stop();
    marker?.(-1);
    set({ status: 'idle', path: null, blocks: [], index: 0, previewing: null });
  },
  setRate(rate) {
    set({ rate });
    useSettings.getState().update({ speechRate: rate });
    if (get().status === 'playing') speakFrom(get().index);
  },

  async setVoice(language, voice) {
    const voices = { ...useSettings.getState().voices };
    if (voice) voices[language] = { id: voice.id, name: voice.name };
    else delete voices[language];
    useSettings.getState().update({ voices });

    // A document being read (or paused) in that language carries on in the new voice.
    const { path, lang } = get();
    if (!path || baseLanguage(lang ?? phoneLanguage()) !== language) return;
    const { options } = await voiceFor(lang);
    if (get().path !== path) return;
    set({ voice: options });
    if (get().status === 'playing') speakFrom(get().index);
  },
  async preview(language, voice) {
    const id = voice?.id ?? AUTOMATIC;
    if (get().previewing === id) {
      get().stopPreview();
      return;
    }
    // A document being read waits, paused, until it is played again.
    if (get().status === 'playing') get().toggle();
    const mine = ++run;
    Speech.stop();
    set({ previewing: id });
    const options = voice ? { voice: voice.id, language } : (await automaticVoice(language)).options;
    if (mine !== run) return;
    Speech.speak(sampleText(language), {
      ...options,
      rate: useSettings.getState().speechRate,
      onDone: () => {
        if (mine === run) set({ previewing: null });
      },
      onError: () => {
        if (mine !== run) return;
        set({ previewing: null });
        toast('That voice isn’t ready. Download it in your phone’s text-to-speech settings first.', 'error');
      },
    });
  },
  stopPreview() {
    if (get().previewing === null) return;
    run++;
    Speech.stop();
    set({ previewing: null });
  },
}));
