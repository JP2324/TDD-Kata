import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  message: string;
  type: ToastType;
  durationMs: number;
}

export interface ToastContextValue {
  toasts: ToastItem[];
  showToast: (message: string, type?: ToastType, durationMs?: number) => string;
  dismissToast: (id: string) => void;
  pauseToast: (id: string) => void;
  resumeToast: (id: string) => void;
}

interface TimerRecord {
  timer: ReturnType<typeof setTimeout> | null;
  remaining: number;
  startedAt: number;
}

const DEFAULT_DURATION_MS = 4000;
const MAX_VISIBLE_TOASTS = 5;

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

let nextToastId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, TimerRecord>>(new Map());

  const clearTimer = useCallback((id: string) => {
    const record = timersRef.current.get(id);
    if (record?.timer) {
      clearTimeout(record.timer);
    }
    timersRef.current.delete(id);
  }, []);

  const dismissToast = useCallback(
    (id: string) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    },
    [clearTimer],
  );

  const scheduleDismiss = useCallback(
    (id: string, delayMs: number) => {
      if (delayMs <= 0) {
        return;
      }
      const timer = setTimeout(() => {
        dismissToast(id);
      }, delayMs);
      timersRef.current.set(id, {
        timer,
        remaining: delayMs,
        startedAt: Date.now(),
      });
    },
    [dismissToast],
  );

  const showToast = useCallback(
    (message: string, type: ToastType = 'info', durationMs = DEFAULT_DURATION_MS): string => {
      const id = `toast-${nextToastId++}`;
      const newToast: ToastItem = { id, message, type, durationMs };

      setToasts((prev) => {
        const next = [...prev, newToast];
        if (next.length > MAX_VISIBLE_TOASTS) {
          const removed = next.shift();
          if (removed) {
            clearTimer(removed.id);
          }
        }
        return next;
      });

      if (durationMs > 0) {
        scheduleDismiss(id, durationMs);
      }

      return id;
    },
    [clearTimer, scheduleDismiss],
  );

  const pauseToast = useCallback((id: string) => {
    const record = timersRef.current.get(id);
    if (!record || !record.timer) {
      return;
    }
    clearTimeout(record.timer);
    const elapsed = Date.now() - record.startedAt;
    record.timer = null;
    record.remaining = Math.max(0, record.remaining - elapsed);
  }, []);

  const resumeToast = useCallback(
    (id: string) => {
      const record = timersRef.current.get(id);
      if (!record || record.timer || record.remaining <= 0) {
        return;
      }
      scheduleDismiss(id, record.remaining);
    },
    [scheduleDismiss],
  );

  useEffect(() => {
    const map = timersRef.current;
    return () => {
      map.forEach((record) => {
        if (record.timer) {
          clearTimeout(record.timer);
        }
      });
      map.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({ toasts, showToast, dismissToast, pauseToast, resumeToast }),
    [toasts, showToast, dismissToast, pauseToast, resumeToast],
  );

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
