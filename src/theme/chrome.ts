import { DarkTheme, DefaultTheme, type Theme } from 'expo-router';
import { useColorScheme } from 'react-native';

import { BRAND, PALETTES } from '@/shared/palettes';
import type { ThemeName, ThemePreference } from '@/shared/reader-types';
import { useSettings } from '@/stores/settings';

/** Colours for native UI (lists, headers, sheets) — the "chrome" around documents. */
export interface Chrome {
  isDark: boolean;
  background: string;
  grouped: string;
  card: string;
  cardPressed: string;
  text: string;
  secondary: string;
  tertiary: string;
  separator: string;
  tint: string;
  tintSoft: string;
  beacon: string;
  danger: string;
}

export const LIGHT_CHROME: Chrome = {
  isDark: false,
  background: '#FFFFFF',
  grouped: '#F2F3F5',
  card: '#FFFFFF',
  cardPressed: '#EEF1F4',
  text: '#121518',
  secondary: '#5E6670',
  tertiary: '#8F969F',
  separator: 'rgba(60, 64, 72, 0.16)',
  tint: BRAND.seaLight,
  tintSoft: 'rgba(11, 111, 134, 0.10)',
  beacon: BRAND.beacon,
  danger: '#D1382E',
};

export const DARK_CHROME: Chrome = {
  isDark: true,
  background: '#000000',
  grouped: '#000000',
  card: '#16181C',
  cardPressed: '#22252B',
  text: '#F1F2F4',
  secondary: '#A3A9B2',
  tertiary: '#6E757E',
  separator: 'rgba(120, 126, 136, 0.28)',
  tint: BRAND.seaDark,
  tintSoft: 'rgba(92, 198, 218, 0.14)',
  beacon: BRAND.beacon,
  danger: '#FF6B5E',
};

export function isDarkTheme(theme: ThemePreference): boolean {
  return theme === 'dark' || theme === 'black';
}

/** The reader theme in force: the user's choice, or light/dark from the system. */
export function resolveTheme(preference: ThemePreference, scheme: string | null | undefined): ThemeName {
  if (preference !== 'system') return preference;
  return scheme === 'dark' ? 'dark' : 'light';
}

export function useReaderTheme(): ThemeName {
  const preference = useSettings((s) => s.theme);
  const scheme = useColorScheme();
  return resolveTheme(preference, scheme);
}

/** App chrome follows the reader theme's light/dark family (and the system when set to System). */
export function useChrome(): Chrome {
  const theme = useReaderTheme();
  return PALETTES[theme].isDark ? DARK_CHROME : LIGHT_CHROME;
}

/** Chrome for the reader screen itself: its header and backdrop match the page. */
export function readerChrome(theme: ThemeName): Chrome {
  const p = PALETTES[theme];
  const base = p.isDark ? DARK_CHROME : LIGHT_CHROME;
  return { ...base, background: p.bg, card: p.surface, text: p.text, secondary: p.muted, separator: p.border, tint: p.accent };
}

export function navigationTheme(chrome: Chrome): Theme {
  const base = chrome.isDark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    dark: chrome.isDark,
    colors: {
      ...base.colors,
      primary: chrome.tint,
      background: chrome.grouped,
      card: chrome.background,
      text: chrome.text,
      border: chrome.separator,
      notification: chrome.beacon,
    },
  };
}
