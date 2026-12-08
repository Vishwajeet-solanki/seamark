import type { ThemeName } from './reader-types';

/**
 * Reader colours, shared by native chrome (so the screen behind the WebView
 * never flashes a different colour) and the renderer.
 *
 * Mermaid colours are plain hex on purpose: Mermaid derives shades with a
 * colour library (khroma) that cannot parse color-mix() or CSS variables.
 */
export interface MermaidColors {
  text: string;
  ground: string;
  surface: string;
  fill: string;
  fill2: string;
  edge: string;
  quiet: string;
  warm: string;
  warmEdge: string;
  line: string;
}

export interface Palette {
  isDark: boolean;
  bg: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
  mermaid: MermaidColors;
}

export const PALETTES: Record<ThemeName, Palette> = {
  light: {
    isDark: false,
    bg: '#FFFFFF',
    surface: '#F5F7F9',
    text: '#1C2127',
    muted: '#5B6570',
    border: '#D8DEE4',
    accent: '#0B6F86',
    mermaid: {
      text: '#1C2127',
      ground: '#FFFFFF',
      surface: '#F5F7F9',
      fill: '#E4F3F6',
      fill2: '#CBE7EE',
      edge: '#2A8599',
      quiet: '#9CCDD8',
      warm: '#FFF3D6',
      warmEdge: '#C98A12',
      line: '#5B6570',
    },
  },
  sepia: {
    isDark: false,
    bg: '#F6EEDD',
    surface: '#EEE3CB',
    text: '#3F3021',
    muted: '#76634C',
    border: '#DACBAA',
    accent: '#8A4A12',
    mermaid: {
      text: '#3F3021',
      ground: '#F6EEDD',
      surface: '#EEE3CB',
      fill: '#EADCBF',
      fill2: '#E0CEA9',
      edge: '#8C6A3F',
      quiet: '#C9B48E',
      warm: '#F4E1B5',
      warmEdge: '#A8721F',
      line: '#6E5B45',
    },
  },
  dark: {
    isDark: true,
    bg: '#15171B',
    surface: '#1F2329',
    text: '#E4E6E9',
    muted: '#9AA1AA',
    border: '#30353D',
    accent: '#5CC6DA',
    mermaid: {
      text: '#E4E6E9',
      ground: '#15171B',
      surface: '#1F2329',
      fill: '#123540',
      fill2: '#18485A',
      edge: '#4FB4C9',
      quiet: '#2D5F6B',
      warm: '#3A2E12',
      warmEdge: '#D9A63A',
      line: '#9AA1AA',
    },
  },
  black: {
    isDark: true,
    bg: '#000000',
    surface: '#111316',
    text: '#D9DCE0',
    muted: '#8C9198',
    border: '#25282D',
    accent: '#5CC6DA',
    mermaid: {
      text: '#D9DCE0',
      ground: '#000000',
      surface: '#111316',
      fill: '#0C2A31',
      fill2: '#113A45',
      edge: '#4FB4C9',
      quiet: '#24505B',
      warm: '#2E2410',
      warmEdge: '#D9A63A',
      line: '#8C9198',
    },
  },
};

/** Seamark's brand colours, used by native chrome. */
export const BRAND = {
  sea: '#0B5F78',
  seaLight: '#0B6F86',
  seaDark: '#5CC6DA',
  beacon: '#F5A524',
} as const;
