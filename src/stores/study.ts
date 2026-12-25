import { create } from 'zustand';

/** Goes up when a card is answered, taken out or put back, so open screens count again. */
interface StudyStore {
  version: number;
  changed(): void;
}

export const useStudy = create<StudyStore>((set) => ({
  version: 0,
  changed() {
    set((s) => ({ version: s.version + 1 }));
  },
}));
