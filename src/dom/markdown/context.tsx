import { createContext, useContext } from 'react';

import type { DiagramLayout, DiagramPayload, TablePayload, ThemeName } from '@/shared/reader-types';

/**
 * What the Markdown components need from the reader around them. Passed by
 * context, not props, so react-markdown's component map can stay a constant:
 * a new map on every render would remount the whole document.
 */
export interface ReaderContextValue {
  theme: ThemeName;
  diagramLayout: DiagramLayout;
  /** Relative image paths in the document → data: URIs the native side read from disk. */
  assets: Record<string, string>;
  copy(text: string): void;
  expandDiagram(payload: DiagramPayload): void;
  /** Opens a wide table full screen. */
  expandTable(payload: TablePayload): void;
  /** A diagram finished drawing (the page height changed). */
  diagramDrawn(): void;
}

const noop = () => {};

export const ReaderContext = createContext<ReaderContextValue>({
  theme: 'light',
  diagramLayout: 'classic',
  assets: {},
  copy: noop,
  expandDiagram: noop,
  expandTable: noop,
  diagramDrawn: noop,
});

export function useReader(): ReaderContextValue {
  return useContext(ReaderContext);
}
