import { type Notify, type Tone, ToastContext } from '../lib/toast';
import { CircleCheck, CircleExclamationPoint, Info, X } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface Toast {
  id: number;
  tone: Tone;
  title: string;
  detail?: string | undefined;
}

const ICONS = { success: CircleCheck, error: CircleExclamationPoint, info: Info } as const;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<number, number>());
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
  }, []);

  const notify = useCallback<Notify>(
    (tone, title, detail) => {
      const id = nextId.current++;
      setToasts((list) => [...list.slice(-3), { id, tone, title, detail }]);
      timers.current.set(
        id,
        window.setTimeout(
          () => {
            dismiss(id);
          },
          tone === 'error' ? 7000 : 4000,
        ),
      );
    },
    [dismiss],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const t of map.values()) window.clearTimeout(t);
      map.clear();
    };
  }, []);

  const value = useMemo(() => notify, [notify]);

  return (
    <ToastContext value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => {
          const Icon = ICONS[t.tone];
          return (
            <div key={t.id} className={`toast toast-${t.tone}`}>
              <Icon aria-hidden size={18} />
              <div>
                <strong>{t.title}</strong>
                {t.detail && <p>{t.detail}</p>}
              </div>
              <button
                className="icon-btn"
                onClick={() => {
                  dismiss(t.id);
                }}
                aria-label="Dismiss notification"
              >
                <X size={16} aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext>
  );
}
