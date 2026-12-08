import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, helperText, id, className, ...props },
  ref,
) {
  const inputId = id ?? (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

  return (
    <div className="flex flex-col gap-1">
      {label ? (
        <label
          htmlFor={inputId}
          className="text-[13px] font-medium leading-5 text-text"
        >
          {label}
        </label>
      ) : null}
      <input
        ref={ref}
        id={inputId}
        aria-invalid={Boolean(error)}
        className={cn(
          'h-9 w-full rounded-control border bg-surface px-3 text-[14px] text-text placeholder:text-faint transition-colors duration-150',
          error ? 'border-status-open' : 'border-border focus:border-brand-600',
          className,
        )}
        {...props}
      />
      {error ? (
        <p role="alert" className="text-[12px] text-status-open">
          {error}
        </p>
      ) : helperText ? (
        <p className="text-[12px] text-muted">{helperText}</p>
      ) : null}
    </div>
  );
});
