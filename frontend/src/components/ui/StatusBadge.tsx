import { CheckCircle2, Circle, RotateCcw, Search } from 'lucide-react';
import { ISSUE_STATUS_META, type IssueStatus } from '@flowproof/shared';
import { cn } from '@/lib/cn';
import { Badge } from './Badge';

const statusStyles: Record<IssueStatus, string> = {
  OPEN: 'bg-status-open-bg text-status-open',
  UNDER_INVESTIGATION:
    'bg-status-investigating-bg text-status-investigating',
  RESOLVED: 'bg-status-resolved-bg text-status-resolved',
  REOPENED: 'bg-status-reopened-bg text-status-reopened',
};

function StatusIcon({ status }: { status: IssueStatus }) {
  const props = { size: 13, strokeWidth: 1.75 };
  switch (status) {
    case 'OPEN':
      return <Circle {...props} />;
    case 'UNDER_INVESTIGATION':
      return <Search {...props} />;
    case 'RESOLVED':
      return <CheckCircle2 {...props} />;
    case 'REOPENED':
      return <RotateCcw {...props} />;
  }
}

export function StatusBadge({
  status,
  className,
}: {
  status: IssueStatus;
  className?: string;
}) {
  return (
    <Badge
      icon={<StatusIcon status={status} />}
      className={cn(statusStyles[status], className)}
    >
      {ISSUE_STATUS_META[status].label}
    </Badge>
  );
}
