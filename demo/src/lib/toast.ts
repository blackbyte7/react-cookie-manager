import { createContext, use } from 'react';

export type Tone = 'success' | 'error' | 'info';
export type Notify = (tone: Tone, title: string, detail?: string) => void;

export const ToastContext = createContext<Notify | null>(null);

export function useToast(): Notify {
  const notify = use(ToastContext);
  if (!notify) throw new Error('useToast must be used inside <ToastProvider>');
  return notify;
}
