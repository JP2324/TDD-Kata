import { forwardRef, type ReactNode, type SelectHTMLAttributes, useId } from 'react';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { id, label, hint, error, className = '', children, ...props },
  ref,
) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const hintId = `${selectId}-hint`;
  const errorId = `${selectId}-error`;

  const describedByIds: string[] = [];
  if (hint && !error) {
    describedByIds.push(hintId);
  }
  if (error) {
    describedByIds.push(errorId);
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={selectId} className="block text-sm font-medium text-neutral-800">
        {label}
      </label>
      <select
        ref={ref}
        id={selectId}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={describedByIds.length > 0 ? describedByIds.join(' ') : undefined}
        className={[
          'block w-full rounded-[var(--radius-control)] border bg-white px-3.5 py-2.5 text-sm text-neutral-900 transition-colors',
          error
            ? 'border-danger-600 bg-danger-50/40 focus:border-danger-600'
            : 'border-neutral-300 hover:border-neutral-400 focus:border-brand-600',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...props}
      >
        {children}
      </select>
      {error ? (
        <p id={errorId} className="text-xs font-medium text-danger-700" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-neutral-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
