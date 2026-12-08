import { create } from 'zustand';

export interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface ToastStore {
  current: Toast | null;
  show(message: string, tone?: Toast['tone']): void;
  dismiss(id: number): void;
}

let seq = 0;

export const useToast = create<ToastStore>((set, get) => ({
  current: null,
  show(message, tone = 'info') {
    const id = ++seq;
    set({ current: { id, message, tone } });
    setTimeout(() => get().dismiss(id), tone === 'error' ? 4200 : 2400);
  },
  dismiss(id) {
    if (get().current?.id === id) set({ current: null });
  },
}));

/** Show a short message from anywhere (outside React too). */
export function toast(message: string, tone: Toast['tone'] = 'info') {
  useToast.getState().show(message, tone);
}
