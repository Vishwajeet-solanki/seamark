import { create } from 'zustand';

/** A full-screen "working on it" state for imports and other long, blocking tasks. */
interface BusyStore {
  label: string | null;
  start(label: string): void;
  update(label: string): void;
  stop(): void;
}

export const useBusy = create<BusyStore>((set) => ({
  label: null,
  start: (label) => set({ label }),
  update: (label) => set((s) => (s.label === null ? s : { label })),
  stop: () => set({ label: null }),
}));
