import * as Speech from 'expo-speech';
import { create } from 'zustand';

import { baseLanguage, chooseVoice } from '@/shared/language';
import type { SpeechScript } from '@/shared/reader-types';
import { speechChunks } from '@/shared/speech';

import { useSettings } from './settings';
import { toast } from './toast';

/**
 * Reading a document aloud with the phone's text-to-speech voice, one
 * paragraph at a time, so the reader can mark (and scroll to) the paragraph
 * being read and skip back and forth. Pausing stops the voice and remembers
 * the paragraph; playing again starts that paragraph over (Android's speech
 * engine cannot pause mid-sentence).
 *
 * A document in the phone's own language is read by the voice chosen in the
 * phone's settings; one in another language by a voice for that language. The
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
  voice: VoiceOptions;
  start(path: string, title: string, script: SpeechScript): Promise<void>;
  toggle(): void;
  next(): void;
  previous(): void;
  stop(): void;
  setRate(rate: number): void;
}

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

function phoneLanguage(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en';
  } catch {
    return 'en';
  }
}

/** The voice for a document's language: nothing to set when the phone's usual one will do. */
async function voiceFor(lang: string | null): Promise<VoiceOptions> {
  const phone = phoneLanguage();
  if (!lang || baseLanguage(lang) === baseLanguage(phone)) return {};
  const voices = await Speech.getAvailableVoicesAsync().catch(() => []);
  const voice = chooseVoice(lang, phone, voices);
  // Android's engine takes the bare language only ("pt", not "pt-BR"); the voice carries the region.
  if (voice) return { voice: voice.identifier, language: baseLanguage(lang) };
  // Some phones list their voices late, or not at all: only say so when there are others.
  if (voices.length) toast('This phone has no voice for this document’s language, so its usual one is reading.');
  return {};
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
  useSpeech.setState({ index: i, status: 'playing' });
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
            if (mine === run) useSpeech.getState().stop();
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
  voice: {},

  async start(path, title, { blocks, start, lang }) {
    // Stops whatever is being read; a second start (or a stop) while the voice is looked up wins.
    const mine = ++run;
    Speech.stop();
    const voice = await voiceFor(lang);
    if (mine !== run) return;
    const index = Math.max(0, Math.min(start, blocks.length - 1));
    set({ path, title, blocks, index, voice, rate: useSettings.getState().speechRate });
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
    set({ status: 'idle', path: null, blocks: [], index: 0 });
  },
  setRate(rate) {
    set({ rate });
    useSettings.getState().update({ speechRate: rate });
    if (get().status === 'playing') speakFrom(get().index);
  },
}));
