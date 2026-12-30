import type { TrueForge } from '@truefoundry/trueforge-sdk';
import { useQuery } from '@tanstack/react-query';
import { BellDot, Eye, EyeOff, Square, X } from 'lucide-react';
import { formatRelativeTime } from '../formatRelativeTime';
import { getRecentSteps } from '../trueforge/activity';
import { getAgentLabel, getStatus, getTitle, isActive, type Session } from '../trueforge/sessions';
import { StatusBadge } from './StatusBadge';

const ACTIVITY_INTERVAL_MS = 3000;

interface SessionCardProps {
  client: TrueForge;
  session: Session;
  selected: boolean;
  compact: boolean;
  hasUnread?: boolean;
  action?: 'close' | 'hide' | 'unhide';
  onOpen: () => void;
  onStop: () => void;
  onAction: () => void;
}

export function SessionCard({
  client,
  session,
  selected,
  compact,
  hasUnread = false,
  action = 'hide',
  onOpen,
  onStop,
  onAction,
}: SessionCardProps) {
  const active = isActive(session);
  const status = getStatus(session);
  const { data: steps = [] } = useQuery({
    queryKey: ['steps', session.id, session.lastTurnDetails?.id, status],
    queryFn: () => getRecentSteps(client, session.id),
    enabled: status !== null,
    refetchInterval: status === 'running' ? ACTIVITY_INTERVAL_MS : false,
    staleTime: status === 'running' ? 0 : Infinity,
    placeholderData: previous => previous,
  });
  const visibleSteps = compact ? steps.slice(0, 1) : steps;
  const { totalTurns, totalCostInUsd } = session.metrics;

  const actionLabel = active ? 'Stop' : action === 'close' ? 'Close tab' : action === 'unhide' ? 'Unhide' : 'Hide';

  return (
    <article
      className={`relative flex min-w-0 flex-col gap-2 overflow-hidden rounded-lg border bg-panel p-4 hover:border-muted ${
        selected ? 'border-ink' : 'border-line'
      } ${compact ? 'w-72 shrink-0' : 'min-h-44'}`}
    >
      <div className="flex h-7 items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <StatusBadge status={status} />
          {hasUnread && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-running px-2 py-0.5 text-xs font-semibold text-canvas shadow-sm"
              title="Unseen update"
              aria-label="Unseen update"
            >
              <BellDot size={14} aria-hidden />
              Unseen
            </span>
          )}
        </div>
        <button
          type="button"
          className="button button-quiet relative z-10 h-7 px-2"
          aria-label={`${actionLabel} ${getTitle(session)}`}
          title={actionLabel}
          onClick={active ? onStop : onAction}
        >
          {active ? (
            <Square size={12} fill="currentColor" aria-hidden />
          ) : action === 'close' ? (
            <X size={14} aria-hidden />
          ) : action === 'unhide' ? (
            <Eye size={14} aria-hidden />
          ) : (
            <EyeOff size={14} aria-hidden />
          )}
        </button>
      </div>
      <h3 className="font-medium">
        <button
          type="button"
          className="w-full cursor-pointer text-left after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-running"
          aria-current={selected}
          onClick={onOpen}
        >
          <span className={compact ? 'block truncate' : 'line-clamp-2 wrap-anywhere'}>{getTitle(session)}</span>
        </button>
      </h3>
      <ol className="min-h-5 min-w-0 space-y-1 text-sm text-muted">
        {visibleSteps.map((step, index) => (
          <li key={step.id} className={`truncate ${index === 0 ? 'text-ink' : ''}`}>
            {step.text}
          </li>
        ))}
      </ol>
      {!compact && (
        <p className="mt-auto flex gap-3 pt-2 text-xs text-muted">
          <span className="truncate">{getAgentLabel(session)}</span>
          <span className="ml-auto shrink-0">
            {totalTurns} {totalTurns === 1 ? 'turn' : 'turns'}
          </span>
          {totalCostInUsd !== undefined && <span className="shrink-0">${totalCostInUsd.toFixed(2)}</span>}
          <time className="shrink-0" dateTime={session.updatedAt}>
            {formatRelativeTime(new Date(session.updatedAt).getTime())}
          </time>
        </p>
      )}
    </article>
  );
}
