import { AlertOctagon, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { Severity } from '../types/report.ts';

interface SeverityBadgeProps {
  severity: Severity;
  label: string;
}

const STYLES: Record<
  Severity,
  { container: string; Icon: typeof CheckCircle2 }
> = {
  low: {
    container: 'bg-emerald-50 text-emerald-900 border border-emerald-200',
    Icon: CheckCircle2,
  },
  medium: {
    container: 'bg-amber-50 text-amber-900 border border-amber-200',
    Icon: AlertTriangle,
  },
  high: {
    container: 'bg-rose-50 text-rose-900 border border-rose-200',
    Icon: AlertOctagon,
  },
};

export function SeverityBadge({ severity, label }: SeverityBadgeProps) {
  const { container, Icon } = STYLES[severity] ?? STYLES.medium;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${container}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
