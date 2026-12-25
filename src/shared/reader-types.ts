/**
 * Types shared by the native shell and the web renderer (the `'use dom'`
 * MarkdownView). Everything here must stay JSON-serialisable: it crosses the
 * WebView bridge as props and native-action arguments.
 */
import type { HighlightColor, TextQuote } from './annotations';

export type ThemeName = 'light' | 'sepia' | 'dark' | 'black';
export type ThemePreference = 'system' | ThemeName;
export type FontChoice = 'sans' | 'serif' | 'mono';
export type MarginChoice = 'compact' | 'normal' | 'roomy';
export type DiagramLayout = 'classic' | 'elk';
export type ViewMode = 'rendered' | 'source';

/** What the renderer needs to lay a document out. `theme` is already resolved (never "system"). */
export interface ReaderSettings {
  theme: ThemeName;
  font: FontChoice;
  fontSize: number;
  lineHeight: number;
  margins: MarginChoice;
  justify: boolean;
  codeWrap: boolean;
  diagramLayout: DiagramLayout;
  foldAnswers: boolean;
  showInfo: boolean;
}

export interface OutlineItem {
  id: string;
  text: string;
  level: number;
}

/** Where the reader is: a fraction of the page, plus the section and how far into it. */
export interface ProgressInfo {
  fraction: number;
  headingId: string | null;
  /** Pixels scrolled past the top of `headingId` (or from the top of the page). */
  offset: number;
}

export interface RestorePoint {
  headingId?: string | null;
  offset?: number;
  fraction?: number;
}

export interface NavLink {
  path: string;
  title: string;
}

export interface DocNav {
  prev?: NavLink | null;
  next?: NavLink | null;
}

export interface DiagramPayload {
  svg: string;
  title: string | null;
}

export interface FindResult {
  query: string;
  count: number;
  /** Zero-based index of the current match, -1 when there is none. */
  index: number;
}

export interface ImagePayload {
  src: string;
  alt: string;
}

/** A table opened full screen: its rendered HTML (already sanitised by the pipeline). */
export interface TablePayload {
  html: string;
  title: string | null;
}

/** The page copied out for printing (see dom/markdown/page-tools). */
export interface PageExport {
  html: string;
  css: string;
  lang: string;
}

/** The page's paragraphs for reading aloud, the one the reader is at, and their language (null when it isn't clear). */
export interface SpeechScript {
  blocks: string[];
  start: number;
  lang: string | null;
}

/** A flashcard shown in place of a document (the study screen). */
export interface CardFace {
  /** Changes with every card, so each starts at its top. */
  key: string;
  /** What is being asked: "Question", "Fill the gap". */
  prompt: string;
  /** Markdown. */
  front: string;
  back: string;
  revealed: boolean;
}

/** The reader selected text and chose a highlight colour, or "Note". */
export interface AnnotateRequest {
  quote: TextQuote;
  color: HighlightColor;
  /** Open the note editor for it straight away. */
  withNote: boolean;
}

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  theme: 'light',
  font: 'sans',
  fontSize: 17,
  lineHeight: 1.6,
  margins: 'normal',
  justify: false,
  codeWrap: false,
  diagramLayout: 'classic',
  foldAnswers: true,
  showInfo: true,
};
