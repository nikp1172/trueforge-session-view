import { Ban, CircleAlert, CircleCheck, CircleDashed, CirclePause, LoaderCircle, type LucideIcon } from 'lucide-react';
import type { TurnStatus } from '../trueforge/sessions';

const STATUS_DISPLAY: Record<TurnStatus, { label: string; icon: LucideIcon; className: string }> = {
  running: { label: 'Running', icon: LoaderCircle, className: 'text-running' },
  paused: { label: 'Needs input', icon: CirclePause, className: 'text-paused' },
  done: { label: 'Finished', icon: CircleCheck, className: 'text-done' },
  error: { label: 'Failed', icon: CircleAlert, className: 'text-failed' },
  cancelled: { label: 'Stopped', icon: Ban, className: 'text-muted' },
};

export function StatusBadge({ status }: { status: TurnStatus | null }) {
  const { label, icon: Icon, className } = status
    ? STATUS_DISPLAY[status]
    : { label: 'Not started', icon: CircleDashed, className: 'text-muted' };
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${className}`}>
      <Icon size={15} aria-hidden className={status === 'running' ? 'motion-safe:animate-spin' : ''} />
      {label}
    </span>
  );
}
