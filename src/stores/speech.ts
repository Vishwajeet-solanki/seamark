import * as Speech from 'expo-speech';
import { create } from 'zustand';

import { speechChunks } from '@/shared/speech';

/**
 * Reading a document aloud with the phone's text-to-speech voice, one
 * paragraph at a time, so the reader can mark (and scroll to) the paragraph
 * being read and skip back and forth. Pausing stops the voice and remembers
 * the paragraph; playing again starts that paragraph over (Android's speech
 * engine cannot pause mid-sentence).
 */

type Status = 'idle' | 'playing' | 'paused';

interface SpeechStore {
  /** The document being read, or null. */
  path: string | null;
  title: string;
  blocks: string[];
  index: number;
  status: Status;
  rate: number;
  start(path: string, title: string, blocks: string[], from: number): void;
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

  start(path, title, blocks, from) {
    set({ path, title, blocks, index: Math.max(0, Math.min(from, blocks.length - 1)) });
    speakFrom(get().index);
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
    if (get().status === 'playing') speakFrom(get().index);
  },
}));
