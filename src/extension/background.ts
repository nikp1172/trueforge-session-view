import { z } from 'zod';
import {
  connectionSchema,
  deckNotificationSchema,
  turnSnapshotsSchema,
  type Connection,
  type DeckNotification,
  type TurnSnapshots,
} from '../storage/schemas';
import { computeUserKey, getPrefixedStateKey } from '../storage/userKey';
import { getChromeApis, type ChromeExtensionApis } from './chrome';

const POLL_ALARM_NAME = 'poll-agent-sessions';
const POLL_PERIOD_IN_MINUTES = 0.5;
const MAX_NOTIFICATIONS = 50;
const SESSION_LIST_LIMIT = 25;

const NOTIFICATION_TITLES: Record<DeckNotification['status'], string> = {
  done: 'Finished',
  error: 'Failed',
  paused: 'Needs your input',
};

const workerSessionSchema = z.object({
  id: z.string(),
  title: z.string().nullable().optional(),
  lastTurnDetails: z
    .object({
      id: z.string(),
      state: z.object({
        status: z.enum(['running', 'paused', 'done', 'cancelled', 'error']),
      }),
    })
    .nullable()
    .optional(),
});
type WorkerSession = z.infer<typeof workerSessionSchema>;

const sessionListSchema = z.object({ data: z.array(workerSessionSchema) });
const sessionEnvelopeSchema = z.object({ data: workerSessionSchema });

function createAuthorizationHeaders(connection: Connection): Record<string, string> | undefined {
  return connection.token ? { Authorization: `Bearer ${connection.token}` } : undefined;
}

async function fetchSessionList(connection: Connection): Promise<WorkerSession[]> {
  const response = await fetch(
    `${connection.baseUrl}/api/v1/sessions?limit=${SESSION_LIST_LIMIT}&createdByMe=true`,
    { headers: createAuthorizationHeaders(connection) },
  );
  if (!response.ok) return [];
  return sessionListSchema.parse(await response.json()).data;
}

async function fetchTrackedSession(connection: Connection, sessionId: string): Promise<WorkerSession | null> {
  const response = await fetch(`${connection.baseUrl}/api/v1/sessions/${sessionId}`, {
    headers: createAuthorizationHeaders(connection),
  });
  if (!response.ok) return null;
  return sessionEnvelopeSchema.parse(await response.json()).data;
}

async function fetchSessionsToCheck(connection: Connection, snapshots: TurnSnapshots): Promise<WorkerSession[]> {
  const recentSessions = await fetchSessionList(connection);
  const recentIds = new Set(recentSessions.map(session => session.id));
  const trackedActiveIds = Object.entries(snapshots)
    .filter(([, snapshot]) => snapshot.status === 'running' || snapshot.status === 'paused')
    .map(([sessionId]) => sessionId)
    .filter(sessionId => !recentIds.has(sessionId));
  const trackedSessions = await Promise.all(
    trackedActiveIds.map(sessionId => fetchTrackedSession(connection, sessionId)),
  );
  return [...recentSessions, ...trackedSessions.filter(session => session !== null)];
}

async function pollSessions(apis: ChromeExtensionApis): Promise<void> {
  const all = await apis.storage.local.get(null);
  const parsedConnection = connectionSchema.safeParse(all.connection);
  if (!parsedConnection.success) return;
  const connection = parsedConnection.data;

  const userKey = await computeUserKey(connection);
  const snapshotsKey = getPrefixedStateKey(userKey, 'turnSnapshots');
  const notificationsKey = getPrefixedStateKey(userKey, 'notifications');

  const parsedSnapshots = turnSnapshotsSchema.safeParse(all[snapshotsKey]);
  const snapshots: TurnSnapshots = parsedSnapshots.success ? parsedSnapshots.data : {};
  const parsedNotifications = z.array(deckNotificationSchema).safeParse(all[notificationsKey]);
  const existingNotifications: DeckNotification[] = parsedNotifications.success ? parsedNotifications.data : [];

  const sessions = await fetchSessionsToCheck(connection, snapshots);
  const nextSnapshots: TurnSnapshots = { ...snapshots };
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
      sessionTitle: session.title ?? 'Untitled session',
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
