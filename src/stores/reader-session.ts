import { create } from 'zustand';

import type { DiagramPayload, FindResult, ImagePayload, OutlineItem, TablePayload, ViewMode } from '@/shared/reader-types';

/**
 * State shared between the reader and the sheets it opens (contents,
 * appearance, notes, the full-screen viewer). Sheets are separate routes, so
 * they talk to the reader through here rather than through props.
 */
interface DocSession {
  title: string;
  outline: OutlineItem[];
  activeId: string | null;
  fraction: number;
  minutes: number;
}

export type ScrollTarget = 'heading' | 'highlight';

interface ReaderSessionStore {
  /** The document in the reader on top of the stack. */
  focused: string | null;
  docs: Record<string, DocSession>;
  mode: ViewMode;
  find: FindResult & { open: boolean };
  /** A heading (contents sheet) or highlight (notes sheet) the reader should scroll to. */
  scrollRequest: { path: string; id: string; kind: ScrollTarget; nonce: number } | null;
  diagram: DiagramPayload | null;
  image: ImagePayload | null;
  table: TablePayload | null;
  /** Highlights whose words the reader couldn't find in the document, by document. */
  missing: Record<string, string[]>;
  /** Goes up when highlights or notes change, so open lists re-read them. */
  notesVersion: number;

  focus(path: string, minutes: number, title: string): void;
  setOutline(path: string, outline: OutlineItem[]): void;
  setPosition(path: string, fraction: number, activeId: string | null): void;
  requestScroll(id: string, kind?: ScrollTarget): void;
  setMode(mode: ViewMode): void;
  setFind(patch: Partial<ReaderSessionStore['find']>): void;
  showDiagram(payload: DiagramPayload): void;
  showImage(payload: ImagePayload): void;
  showTable(payload: TablePayload): void;
  setMissing(path: string, ids: string[]): void;
  notesChanged(): void;
}

const EMPTY: DocSession = { title: '', outline: [], activeId: null, fraction: 0, minutes: 0 };

export const useReaderSession = create<ReaderSessionStore>((set, get) => ({
  focused: null,
  docs: {},
  mode: 'rendered',
  find: { open: false, query: '', count: 0, index: -1 },
  scrollRequest: null,
  diagram: null,
  image: null,
  table: null,
  missing: {},
  notesVersion: 0,

  focus(path, minutes, title) {
    const docs = get().docs;
    set({
      focused: path,
      mode: 'rendered',
      find: { open: false, query: '', count: 0, index: -1 },
      docs: { ...docs, [path]: { ...(docs[path] ?? EMPTY), minutes, title } },
    });
  },
  setOutline(path, outline) {
    const docs = get().docs;
    set({ docs: { ...docs, [path]: { ...(docs[path] ?? EMPTY), outline } } });
  },
  setPosition(path, fraction, activeId) {
    const docs = get().docs;
    const current = docs[path] ?? EMPTY;
    if (current.fraction === fraction && current.activeId === activeId) return;
    set({ docs: { ...docs, [path]: { ...current, fraction, activeId } } });
  },
  requestScroll(id, kind = 'heading') {
    const path = get().focused;
    if (path) set({ scrollRequest: { path, id, kind, nonce: Date.now() } });
  },
  setMode(mode) {
    set({ mode });
  },
  setFind(patch) {
    set({ find: { ...get().find, ...patch } });
  },
  showDiagram(payload) {
    set({ diagram: payload, image: null, table: null });
  },
  showImage(payload) {
    set({ image: payload, diagram: null, table: null });
  },
  showTable(payload) {
    set({ table: payload, diagram: null, image: null });
  },
  setMissing(path, ids) {
    const before = get().missing[path] ?? [];
    if (before.length === ids.length && before.every((id, i) => id === ids[i])) return;
    set({ missing: { ...get().missing, [path]: ids } });
  },
  notesChanged() {
    set({ notesVersion: get().notesVersion + 1 });
  },
}));

export function useFocusedDoc(): DocSession {
  return useReaderSession((s) => (s.focused ? (s.docs[s.focused] ?? EMPTY) : EMPTY));
}
