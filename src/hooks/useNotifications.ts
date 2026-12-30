import { useCallback, useState } from 'react';
import { z } from 'zod';
import { useSharedStoredState } from '../storage/localStorage';
import { deckNotificationSchema, type DeckNotification } from '../storage/schemas';
import { getTitle, type Session } from '../trueforge/sessions';

const MAX_NOTIFICATIONS = 50;
const NO_NOTIFICATIONS: DeckNotification[] = [];
const notificationsSchema = z.array(deckNotificationSchema);

export const NOTIFICATION_LABELS: Record<DeckNotification['status'], string> = {
  done: 'Finished',
  error: 'Failed',
  paused: 'Needs your input',
};

function showBrowserNotification({ sessionId, sessionTitle, status }: DeckNotification, onOpen: () => void): void {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const browserNotification = new Notification(NOTIFICATION_LABELS[status], { body: sessionTitle, tag: sessionId });
  browserNotification.onclick = () => {
    window.focus();
    onOpen();
    browserNotification.close();
  };
}

export function useNotifications(onOpenSession: (sessionId: string) => void) {
  const [notifications, setNotifications] = useSharedStoredState(
    'notifications',
    notificationsSchema,
    NO_NOTIFICATIONS,
  );
  const [toasts, setToasts] = useState<DeckNotification[]>([]);

  const dismissToast = useCallback((id: string) => setToasts(current => current.filter(toast => toast.id !== id)), []);

  const notify = useCallback(
    (session: Session, status: DeckNotification['status'], alreadyVisible: boolean) => {
      const createdAt = Date.now();
      const notification: DeckNotification = {
        id: `${session.id}:${createdAt}`,
        sessionId: session.id,
        sessionTitle: getTitle(session),
        status,
        createdAt,
        read: alreadyVisible,
      };
      setNotifications(current => [notification, ...current].slice(0, MAX_NOTIFICATIONS));
      if (alreadyVisible) return;
      setToasts(current => [...current, notification]);
      showBrowserNotification(notification, () => onOpenSession(session.id));
    },
    [onOpenSession, setNotifications],
  );

  const markSessionRead = useCallback(
    (sessionId: string) => {
      setNotifications(current => current.map(item => (item.sessionId === sessionId ? { ...item, read: true } : item)));
      setToasts(current => current.filter(toast => toast.sessionId !== sessionId));
    },
    [setNotifications],
  );

  const markAllRead = useCallback(
    () => setNotifications(current => current.map(item => ({ ...item, read: true }))),
    [setNotifications],
  );

  return { notifications, toasts, notify, dismissToast, markSessionRead, markAllRead };
}
