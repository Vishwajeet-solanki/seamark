import { PixelRatio } from 'react-native';
import { create } from 'zustand';

import { getKv, setKv } from '@/lib/db';
import { DEFAULT_BACKUP_EVERY } from '@/shared/backup-reminder';
import type { DiagramLayout, FontChoice, MarginChoice, ThemePreference } from '@/shared/reader-types';
import type { ChosenVoice } from '@/shared/voices';

/** Reading preferences, saved in the database and read synchronously at launch (no theme flash). */
export interface AppSettings {
  theme: ThemePreference;
  font: FontChoice;
  fontSize: number;
  lineHeight: number;
  margins: MarginChoice;
  justify: boolean;
  codeWrap: boolean;
  diagramLayout: DiagramLayout;
  foldAnswers: boolean;
  showInfo: boolean;
  keepAwake: boolean;
  /** Ask for the phone's fingerprint, face or PIN when Seamark opens. */
  appLock: boolean;
  /** Seconds away from Seamark before it locks again (0: every time). */
  lockAfter: number;
  /** How fast documents are read aloud (1 is the voice's own speed). */
  speechRate: number;
  /** The voices picked for reading aloud, by language ("en"). Any other language is automatic. */
  voices: Record<string, ChosenVoice>;
  /** New flashcards a day, on top of the ones that are due. */
  newPerDay: number;
  /** Whether highlights become flashcards too. */
  studyHighlights: boolean;
  /** Days between backup reminders (0: never). */
  backupEvery: number;
}

export const NEW_PER_DAY = [5, 10, 20, 40] as const;

export const LOCK_AFTER = [0, 60, 300, 900] as const;

export const FONT_SIZE = { min: 13, max: 26 } as const;
export const LINE_HEIGHT = { min: 1.3, max: 2.0 } as const;

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export function defaultSettings(): AppSettings {
  let scale = 1;
  try {
    scale = PixelRatio.getFontScale();
  } catch {
    // not available on every platform
  }
  return {
    theme: 'system',
    font: 'sans',
    fontSize: clamp(Math.round(17 * scale), 15, 24),
    lineHeight: 1.6,
    margins: 'normal',
    justify: false,
    codeWrap: false,
    diagramLayout: 'classic',
    foldAnswers: true,
    showInfo: true,
    keepAwake: true,
    appLock: false,
    lockAfter: 60,
    speechRate: 1,
    voices: {},
    newPerDay: 10,
    studyHighlights: true,
    backupEvery: DEFAULT_BACKUP_EVERY,
  };
}

function load(): AppSettings {
  try {
    return { ...defaultSettings(), ...(getKv<Partial<AppSettings>>('settings') ?? {}) };
  } catch {
    return defaultSettings();
  }
}

interface SettingsStore extends AppSettings {
  update(patch: Partial<AppSettings>): void;
  reset(): void;
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;

function persist(state: AppSettings) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const {
      theme,
      font,
      fontSize,
      lineHeight,
      margins,
      justify,
      codeWrap,
      diagramLayout,
      foldAnswers,
      showInfo,
      keepAwake,
      appLock,
      lockAfter,
      speechRate,
      voices,
      newPerDay,
      studyHighlights,
      backupEvery,
    } = state;
    try {
      setKv('settings', {
        theme,
        font,
        fontSize,
        lineHeight,
        margins,
        justify,
        codeWrap,
        diagramLayout,
        foldAnswers,
        showInfo,
        keepAwake,
        appLock,
        lockAfter,
        speechRate,
        voices,
        newPerDay,
        studyHighlights,
        backupEvery,
      });
    } catch {
      // the next change will try again
    }
  }, 250);
}

export const useSettings = create<SettingsStore>((set, get) => ({
  ...load(),
  update(patch) {
    const next = { ...patch };
    if (next.fontSize !== undefined) next.fontSize = clamp(Math.round(next.fontSize), FONT_SIZE.min, FONT_SIZE.max);
    if (next.lineHeight !== undefined) next.lineHeight = clamp(Math.round(next.lineHeight * 20) / 20, LINE_HEIGHT.min, LINE_HEIGHT.max);
    set(next);
    persist(get());
  },
  reset() {
    // "Reset reading settings" is about reading: the lock, studying and backup reminders stay as they are.
    const { appLock, lockAfter, newPerDay, studyHighlights, backupEvery } = get();
    set({ ...defaultSettings(), appLock, lockAfter, newPerDay, studyHighlights, backupEvery });
    persist(get());
  },
}));
