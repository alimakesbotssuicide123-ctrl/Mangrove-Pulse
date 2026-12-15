import type { ReportStatus } from '../types/report.ts';

interface ReportStatusBadgeProps {
  status: ReportStatus;
  label: string;
}

const STATUS_STYLES: Record<ReportStatus, string> = {
  open: 'bg-sky-50 text-sky-900 border-sky-200',
  responding: 'bg-amber-50 text-amber-950 border-amber-300',
  cleared: 'bg-emerald-50 text-emerald-950 border-emerald-200',
};

export function ReportStatusBadge({ status, label }: ReportStatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold leading-tight whitespace-nowrap ${STATUS_STYLES[status]}`}
    >
      {label}
    </span>
  );
}
