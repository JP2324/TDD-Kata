import { forwardRef, type InputHTMLAttributes, type ReactNode, useId } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string | null;
  rightAdornment?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { id, label, hint, error, rightAdornment, className = '', ...props },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;

  const describedByIds: string[] = [];
  if (hint && !error) {
    describedByIds.push(hintId);
  }
  if (error) {
    describedByIds.push(errorId);
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-sm font-medium text-neutral-800">
        {label}
      </label>
      <div className="relative">
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={describedByIds.length > 0 ? describedByIds.join(' ') : undefined}
          className={[
            'block w-full rounded-[var(--radius-control)] border bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-500 transition-colors',
            error
              ? 'border-danger-600 bg-danger-50/40 focus:border-danger-600'
              : 'border-neutral-300 hover:border-neutral-400 focus:border-brand-600',
            rightAdornment ? 'pr-11' : '',
            className,
          ]
            .filter(Boolean)
            .join(' ')}
          {...props}
        />
        {rightAdornment && (
          <div className="absolute inset-y-0 right-0 flex items-center pr-2">{rightAdornment}</div>
        )}
      </div>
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
