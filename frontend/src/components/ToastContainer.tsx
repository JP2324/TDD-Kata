import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { type ToastType, useToast } from '../context/ToastContext';

const STYLE_BY_TYPE: Record<ToastType, string> = {
  success: 'border-success-600/20 bg-white text-neutral-900',
  error: 'border-danger-600/25 bg-white text-neutral-900',
  info: 'border-brand-600/20 bg-white text-neutral-900',
};

const ICON_COLOR_BY_TYPE: Record<ToastType, string> = {
  success: 'text-success-600',
  error: 'text-danger-600',
  info: 'text-brand-600',
};

function ToastIcon({ type }: { type: ToastType }) {
  const cls = `h-5 w-5 shrink-0 ${ICON_COLOR_BY_TYPE[type]}`;
  if (type === 'success') {
    return <CheckCircle2 className={cls} aria-hidden="true" />;
  }
  if (type === 'error') {
    return <AlertCircle className={cls} aria-hidden="true" />;
  }
  return <Info className={cls} aria-hidden="true" />;
}

/**
 * Pre-mounted accessible toast region (`aria-live="polite"`) that announces new
 * notifications without stealing keyboard focus and pauses timers on hover/focus.
 */
export function ToastContainer() {
  const { toasts, dismissToast, pauseToast, resumeToast } = useToast();

  return (
    <div
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2.5 sm:w-full"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          onMouseEnter={() => pauseToast(toast.id)}
          onMouseLeave={() => resumeToast(toast.id)}
          onFocus={() => pauseToast(toast.id)}
          onBlur={() => resumeToast(toast.id)}
          className={`pointer-events-auto flex items-start gap-3 rounded-[var(--radius-card)] border px-4 py-3 shadow-[var(--shadow-card-hover)] ${STYLE_BY_TYPE[toast.type]}`}
        >
          <ToastIcon type={toast.type} />
          <p className="flex-1 text-sm font-medium leading-snug">{toast.message}</p>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-md text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-800"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
