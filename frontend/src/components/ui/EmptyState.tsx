import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-card border border-dashed border-border bg-surface px-6 py-10 text-center',
        className,
      )}
    >
      <div className="mb-3 rounded-full bg-bg p-3 text-muted" aria-hidden="true">
        {icon}
      </div>
      <h3 className="text-[16px] font-semibold text-text">{title}</h3>
      <p className="mt-1 max-w-md text-[13px] text-muted">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
