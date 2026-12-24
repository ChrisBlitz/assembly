export interface ToastInput {
  title: string;
  message?: string;
  tone?: 'success' | 'error' | 'info';
  actionLabel?: string;
  onAction?: () => void;
}
export type ToastItem = ToastInput & { id: number };

const listeners = new Set<(t: ToastItem) => void>();
let counter = 0;

export const toast = {
  show(input: ToastInput) {
    const item = { ...input, id: ++counter };
    listeners.forEach((l) => l(item));
  },
};

export function subscribeToasts(l: (t: ToastItem) => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
