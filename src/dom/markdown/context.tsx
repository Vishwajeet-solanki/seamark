import { createContext, useContext } from 'react';

import type { Embeds } from '@/shared/embeds';
import type { DiagramLayout, DiagramPayload, TablePayload, ThemeName } from '@/shared/reader-types';

/**
 * What the Markdown components need from the reader around them. Passed by
 * context, not props, so react-markdown's component map can stay a constant:
 * a new map on every render would remount the whole document.
 */
export interface ReaderContextValue {
  theme: ThemeName;
  diagramLayout: DiagramLayout;
  foldAnswers: boolean;
  /** Relative image paths in the document → data: URIs the native side read from disk. */
  assets: Record<string, string>;
  /** Notes this document embeds (`![[Note]]`), by the address of the embed. */
  embeds: Embeds;
  copy(text: string): void;
  expandDiagram(payload: DiagramPayload): void;
  /** Opens a wide table full screen. */
  expandTable(payload: TablePayload): void;
  /** A diagram finished drawing (the page height changed). */
  diagramDrawn(): void;
}

const noop = () => {};
const NONE = {};

export const ReaderContext = createContext<ReaderContextValue>({
  theme: 'light',
  diagramLayout: 'classic',
  foldAnswers: true,
  assets: NONE,
  embeds: NONE,
  copy: noop,
  expandDiagram: noop,
  expandTable: noop,
  diagramDrawn: noop,
});

export function useReader(): ReaderContextValue {
  return useContext(ReaderContext);
}

/**
 * Checklists that can be ticked. A context of its own, because it changes
 * with every tick and nothing but the boxes should draw again. Null where
 * boxes only show their state (documents outside the library, embeds).
 */
export interface TaskContextValue {
  /** Items ticked or cleared since the page got its Markdown, by line of the body. */
  changed: Readonly<Record<number, boolean>>;
  toggle(line: number, checked: boolean): void;
}

export const TaskContext = createContext<TaskContextValue | null>(null);
