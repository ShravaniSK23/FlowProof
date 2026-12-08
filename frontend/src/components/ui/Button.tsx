import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
export type ButtonSize = 'md' | 'sm';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-brand-600 text-white hover:bg-brand-700 border border-transparent',
  secondary:
    'bg-surface text-text border border-border hover:bg-bg',
  ghost:
    'bg-transparent text-text border border-transparent hover:bg-bg',
  destructive:
    'bg-status-open text-white border border-transparent hover:opacity-90',
};

const sizeClasses: Record<ButtonSize, string> = {
  md: 'h-9 px-3.5 text-[14px] font-medium',
  sm: 'h-7 px-2.5 text-[13px] font-medium',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-control transition-colors duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-50',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    />
  );
}
