import { create } from 'zustand';

import { indexLibrary, type IndexOptions, type IndexReport } from '@/lib/indexer';
import { withRename } from '@/shared/library-rules';

import { useSplitView } from './split-view';

/**
 * The library's heartbeat. `version` goes up whenever the index changes, and
 * every list that reads the database re-reads when it does.
 */
interface LibraryStore {
  version: number;
  indexing: boolean;
  progress: { done: number; total: number } | null;
  lastReport: IndexReport | null;
  /** Paths renamed or moved during this session (old → new), so open screens can follow them. */
  renamed: Record<string, string>;
  /** Documents whose text changed in the app (edited, updated from their source): an open reader reloads. */
  revisions: Record<string, number>;
  recordRename(from: string, to: string): void;
  /** Re-scan the library folder (and linked phone folders) and update the index. */
  refresh(options?: IndexOptions): Promise<IndexReport>;
  /** Something changed the database directly (favourites, renames): re-read lists. */
  touch(): void;
  /** These documents' text changed: re-read lists and any reader showing them. */
  docsChanged(paths: string[]): void;
}

export const useLibrary = create<LibraryStore>((set) => ({
  version: 0,
  indexing: false,
  progress: null,
  lastReport: null,
  renamed: {},
  revisions: {},
  recordRename(from, to) {
    set((s) => ({ renamed: withRename(s.renamed, from, to), version: s.version + 1 }));
    // The reading pane (wide screens) follows a renamed or moved document, so edits and highlights land on it.
    useSplitView.getState().followRename(from, to);
  },
  docsChanged(paths) {
    set((s) => {
      const revisions = { ...s.revisions };
      for (const path of paths) revisions[path] = (revisions[path] ?? 0) + 1;
      return { revisions, version: s.version + 1 };
    });
  },
  async refresh(options) {
    set({ indexing: true });
    try {
      const report = await indexLibrary((done, total) => set({ progress: { done, total } }), options);
      set((s) => ({ lastReport: report, version: s.version + 1 }));
      return report;
    } finally {
      set({ indexing: false, progress: null });
    }
  },
  touch() {
    set((s) => ({ version: s.version + 1 }));
  },
}));
