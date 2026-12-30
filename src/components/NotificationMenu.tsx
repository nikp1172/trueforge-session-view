import { AlertCircle, Bell, BellRing, Check, CheckCircle2, MessageCircleQuestion } from 'lucide-react';
import { useState } from 'react';
import { formatRelativeTime } from '../formatRelativeTime';
import { NOTIFICATION_LABELS } from '../hooks/useNotifications';
import type { DeckNotification } from '../storage/schemas';

interface NotificationMenuProps {
  notifications: DeckNotification[];
  onOpenSession: (sessionId: string) => void;
  onMarkAllRead: () => void;
}

const STATUS_META: Record<DeckNotification['status'], { icon: typeof CheckCircle2; color: string }> = {
  done: { icon: CheckCircle2, color: 'text-finished' },
  error: { icon: AlertCircle, color: 'text-failed' },
  paused: { icon: MessageCircleQuestion, color: 'text-paused' },
};

export function NotificationMenu({ notifications, onOpenSession, onMarkAllRead }: NotificationMenuProps) {
  const [open, setOpen] = useState(false);
  const [permission, setPermission] = useState(() => ('Notification' in window ? Notification.permission : 'denied'));
  const unreadCount = notifications.filter(({ read }) => !read).length;

  return (
    <div className="relative" onKeyDown={event => event.key === 'Escape' && setOpen(false)}>
      <button
        type="button"
        className="button button-quiet relative px-2.5"
        aria-label={`Notifications, ${unreadCount} unread`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Bell size={18} aria-hidden />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-4.5 rounded-full bg-running px-1 text-center text-xs font-medium text-canvas">
            {unreadCount}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <section
            aria-label="Notifications"
            className="absolute right-0 z-30 mt-2 w-96 overflow-hidden rounded-xl border border-line bg-panel shadow-xl"
          >
            <header className="flex items-center justify-between border-b border-line px-4 py-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">Notifications</h2>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-running/15 px-2 py-0.5 text-xs font-medium text-running">
                    {unreadCount} new
                  </span>
                )}
              </div>
              <button
                type="button"
                className="button button-quiet h-7 gap-1 px-2 text-xs"
                disabled={unreadCount === 0}
                onClick={onMarkAllRead}
              >
                <Check size={13} aria-hidden />
                Mark all seen
              </button>
            </header>
            <ul className="max-h-96 divide-y divide-line/60 overflow-y-auto">
              {notifications.length === 0 && (
                <li className="px-4 py-8 text-center text-sm text-muted">
                  You’ll be notified here when an agent finishes, fails, or needs input.
                </li>
              )}
              {notifications.map(({ id, sessionId, sessionTitle, status, createdAt, read }) => {
                const { icon: Icon, color } = STATUS_META[status];
                return (
                  <li key={id}>
                    <button
                      type="button"
                      className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-ink/5 ${
                        read ? '' : 'bg-running/5'
                      }`}
                      onClick={() => {
                        onOpenSession(sessionId);
                        setOpen(false);
                      }}
                    >
                      <Icon size={16} className={`mt-0.5 shrink-0 ${color}`} aria-hidden />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`truncate ${read ? 'text-muted' : 'font-medium text-ink'}`}>
                            {sessionTitle}
                          </span>
                          {!read && <span className="h-2 w-2 shrink-0 rounded-full bg-running" aria-label="Unseen" />}
                        </div>
                        <p className="mt-0.5 text-xs text-muted">
                          {NOTIFICATION_LABELS[status]} · {formatRelativeTime(createdAt)}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
            {permission === 'default' && (
              <footer className="flex items-center justify-between border-t border-line bg-canvas/50 px-4 py-2.5 text-xs">
                <span className="flex items-center gap-1.5 text-muted">
                  <BellRing size={13} aria-hidden />
                  Desktop alerts are off
                </span>
                <button
                  type="button"
                  className="cursor-pointer font-medium text-running hover:underline"
                  onClick={async () => setPermission(await Notification.requestPermission())}
                >
                  Enable
                </button>
              </footer>
            )}
          </section>
        </>
      )}
    </div>
  );
}
