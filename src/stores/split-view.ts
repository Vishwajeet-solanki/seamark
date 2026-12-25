import { create } from 'zustand';

import { isInside } from '@/shared/library-rules';

/**
 * Two panes on wide screens (tablets, unfolded foldables): the library on the
 * left, the document being read on the right. `active` says whether the
 * library is currently laid out that way; `selected` is what the right pane
 * shows.
 */
export interface PaneDoc {
  path: string;
  anchor?: string;
  q?: string;
  highlight?: string;
  /** A new value re-opens the same document (a second tap reloads it). */
  nonce: number;
}

interface SplitViewStore {
  active: boolean;
  selected: PaneDoc | null;
  setActive(active: boolean): void;
  select(path: string, options?: { anchor?: string; q?: string; highlight?: string }): void;
  clear(): void;
  /** The open document, or a folder above it, was renamed or moved: keep reading it where it is now. */
  followRename(from: string, to: string): void;
  /** The open document, or a folder above it, was deleted: close the pane. */
  forget(path: string): void;
}

export const useSplitView = create<SplitViewStore>((set) => ({
  active: false,
  selected: null,
  setActive(active) {
    set({ active });
  },
  select(path, options = {}) {
    set({ selected: { path, anchor: options.anchor, q: options.q, highlight: options.highlight, nonce: Date.now() } });
  },
  clear() {
    set({ selected: null });
  },
  followRename(from, to) {
    set((s) => {
      const open = s.selected;
      if (!open || !isInside(open.path, from)) return s;
      // No anchor or search: the document reopens where the reader had got to (its position moved with it).
      return { selected: { path: `${to}${open.path.slice(from.length)}`, nonce: open.nonce } };
    });
  },
  forget(path) {
    set((s) => (s.selected && isInside(s.selected.path, path) ? { selected: null } : s));
  },
}));
