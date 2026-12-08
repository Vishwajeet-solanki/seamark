import { create } from 'zustand';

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
  /** A new value re-opens the same document (a second tap reloads it). */
  nonce: number;
}

interface SplitViewStore {
  active: boolean;
  selected: PaneDoc | null;
  setActive(active: boolean): void;
  select(path: string, options?: { anchor?: string; q?: string }): void;
  clear(): void;
}

export const useSplitView = create<SplitViewStore>((set) => ({
  active: false,
  selected: null,
  setActive(active) {
    set({ active });
  },
  select(path, options = {}) {
    set({ selected: { path, anchor: options.anchor, q: options.q, nonce: Date.now() } });
  },
  clear() {
    set({ selected: null });
  },
}));
