import {
  AlertTriangle,
  CircleAlert,
  Info,
  OctagonAlert,
} from 'lucide-react';
import { SEVERITY_META, type SeverityLevel } from '@flowproof/shared';
import { cn } from '@/lib/cn';
import { Badge } from './Badge';

const severityStyles: Record<SeverityLevel, string> = {
  CRITICAL: 'bg-severity-critical-bg text-severity-critical',
  HIGH: 'bg-severity-high-bg text-severity-high',
  MEDIUM: 'bg-severity-medium-bg text-severity-medium',
  LOW: 'bg-severity-low-bg text-severity-low',
};

function SeverityIcon({ severity }: { severity: SeverityLevel }) {
  const props = { size: 13, strokeWidth: 1.75 };
  switch (severity) {
    case 'CRITICAL':
      return <OctagonAlert {...props} />;
    case 'HIGH':
      return <AlertTriangle {...props} />;
    case 'MEDIUM':
      return <CircleAlert {...props} />;
    case 'LOW':
      return <Info {...props} />;
  }
}

export function SeverityBadge({
  severity,
  className,
}: {
  severity: SeverityLevel;
  className?: string;
}) {
  return (
    <Badge
      icon={<SeverityIcon severity={severity} />}
      className={cn(severityStyles[severity], className)}
    >
      {SEVERITY_META[severity].label}
    </Badge>
  );
}
