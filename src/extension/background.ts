import { z } from 'zod';
import {
  connectionSchema,
  deckNotificationSchema,
  turnSnapshotsSchema,
  type DeckNotification,
  type TurnSnapshots,
} from '../storage/schemas';
import { computeUserKey, getPrefixedStateKey } from '../storage/userKey';
import { createClient } from '../trueforge/client';
import { getTitle, listSessions } from '../trueforge/sessions';
import { getChromeApis, type ChromeExtensionApis } from './chrome';

const POLL_ALARM_NAME = 'poll-agent-sessions';
const POLL_PERIOD_IN_MINUTES = 0.5;
const MAX_NOTIFICATIONS = 50;

const NOTIFICATION_TITLES: Record<DeckNotification['status'], string> = {
  done: 'Finished',
  error: 'Failed',
  paused: 'Needs your input',
};

interface StoredDeckState {
  snapshots: TurnSnapshots;
  notifications: DeckNotification[];
}

async function readDeckState(
  apis: ChromeExtensionApis,
  snapshotsKey: string,
  notificationsKey: string,
): Promise<StoredDeckState> {
  const stored = await apis.storage.local.get([snapshotsKey, notificationsKey]);
  const snapshots = turnSnapshotsSchema.safeParse(stored[snapshotsKey]);
  const notifications = z.array(deckNotificationSchema).safeParse(stored[notificationsKey]);
  return {
    snapshots: snapshots.success ? snapshots.data : {},
    notifications: notifications.success ? notifications.data : [],
  };
}

function getActiveIds(snapshots: TurnSnapshots): string[] {
  return Object.entries(snapshots)
    .filter(([, { status }]) => status === 'running' || status === 'paused')
    .map(([sessionId]) => sessionId);
}

async function pollSessions(apis: ChromeExtensionApis): Promise<void> {
  const stored = await apis.storage.local.get(['connection']);
  const parsedConnection = connectionSchema.safeParse(stored.connection);
  if (!parsedConnection.success) return;
  const connection = parsedConnection.data;

  const userKey = await computeUserKey(connection);
  const snapshotsKey = getPrefixedStateKey(userKey, 'turnSnapshots');
  const notificationsKey = getPrefixedStateKey(userKey, 'notifications');

  const beforeFetch = await readDeckState(apis, snapshotsKey, notificationsKey);
  const { sessions, deletedIds } = await listSessions(createClient(connection), getActiveIds(beforeFetch.snapshots));
  // Read again: an open side panel may have recorded the same change during the request.
  const { snapshots, notifications: existingNotifications } = await readDeckState(apis, snapshotsKey, notificationsKey);
  const nextSnapshots: TurnSnapshots = { ...snapshots };
  for (const id of deletedIds) delete nextSnapshots[id];
  const createdNotifications: DeckNotification[] = [];

  for (const session of sessions) {
    const details = session.lastTurnDetails;
    if (!details) continue;
    const previous = snapshots[session.id];
    nextSnapshots[session.id] = { turnId: details.id, status: details.state.status };
    if (!previous) continue;
    const { status } = details.state;
    if (status !== 'done' && status !== 'error' && status !== 'paused') continue;
    if (previous.turnId === details.id && previous.status === status) continue;
    const createdAt = Date.now();
    createdNotifications.push({
      id: `${session.id}:${createdAt}`,
      sessionId: session.id,
      sessionTitle: getTitle(session),
      status,
      createdAt,
      read: false,
    });
  }

  if (JSON.stringify(nextSnapshots) !== JSON.stringify(snapshots)) {
    await apis.storage.local.set({ [snapshotsKey]: nextSnapshots });
  }
  if (createdNotifications.length === 0) return;

  const notifications = createdNotifications
    .reduce<DeckNotification[]>((current, notification) => [notification, ...current], existingNotifications)
    .slice(0, MAX_NOTIFICATIONS);
  await apis.storage.local.set({ [notificationsKey]: notifications });

  for (const notification of createdNotifications) {
    await apis.notifications.create(notification.id, {
      type: 'basic',
      iconUrl: 'icon.png',
      title: NOTIFICATION_TITLES[notification.status],
      message: notification.sessionTitle,
    });
  }
}

function schedulePolling(apis: ChromeExtensionApis): void {
  apis.alarms.create(POLL_ALARM_NAME, { periodInMinutes: POLL_PERIOD_IN_MINUTES });
}

const apis = getChromeApis();
if (apis) {
  const enableOpenPanelOnActionClick = () =>
    void apis.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);
  const runPoll = () => void pollSessions(apis).catch(() => undefined);

  apis.runtime.onInstalled.addListener(() => {
    enableOpenPanelOnActionClick();
    schedulePolling(apis);
    runPoll();
  });
  apis.runtime.onStartup.addListener(() => {
    enableOpenPanelOnActionClick();
    schedulePolling(apis);
  });
  apis.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === POLL_ALARM_NAME) runPoll();
  });
  apis.notifications.onClicked.addListener(notificationId => {
    void apis.notifications.clear(notificationId);
    void apis.tabs.create({ url: apis.runtime.getURL('sidepanel.html') });
  });
}
