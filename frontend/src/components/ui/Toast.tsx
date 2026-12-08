'use client';

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from 'react';
import { CheckCircle2, Info, OctagonAlert, X } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ToastType = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}

interface ToastContextValue {
  addToast: (type: ToastType, message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const addToast = useCallback(
    (type: ToastType, message: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, type, message }]);
      if (type !== 'error') {
        setTimeout(() => removeToast(id), 4500);
      }
    },
    [removeToast],
  );

  return (
    <ToastContext.Provider value={{ addToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.type === 'error' ? 'alert' : 'status'}
            className={cn(
              'flex items-start gap-2.5 rounded-card border bg-surface-raised p-3 text-[13px] shadow-floating',
              toast.type === 'error'
                ? 'border-status-open text-status-open'
                : toast.type === 'success'
                  ? 'border-status-resolved text-status-resolved'
                  : 'border-border text-text',
            )}
          >
            <span className="mt-0.5 shrink-0" aria-hidden="true">
              {toast.type === 'error' ? (
                <OctagonAlert size={16} strokeWidth={1.75} />
              ) : toast.type === 'success' ? (
                <CheckCircle2 size={16} strokeWidth={1.75} />
              ) : (
                <Info size={16} strokeWidth={1.75} />
              )}
            </span>
            <p className="flex-1 text-text">{toast.message}</p>
            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-control p-0.5 text-muted hover:text-text"
            >
              <X size={14} strokeWidth={1.75} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return ctx;
}
