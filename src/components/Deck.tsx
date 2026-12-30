import { ArrowLeft, Check, ExternalLink, LogOut, Maximize2, Minimize2, Plus, X } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { formatRelativeTime } from '../formatRelativeTime';
import { collapseTrueForgeSidebar, isExtensionEnvironment, openTrueForgeUrl } from '../extension/chrome';
import { NOTIFICATION_LABELS, useNotifications } from '../hooks/useNotifications';
import { useSessions } from '../hooks/useSessions';
import { useSharedStoredState, useStoredState } from '../storage/localStorage';
import type { Connection } from '../storage/schemas';
import { createClient, describeError, isAuthError } from '../trueforge/client';
import type { LaunchedTurn } from '../trueforge/launchAgent';
import { getStatus, getTitle, isActive, type Session, type TurnStatus } from '../trueforge/sessions';
import { NewAgentDialog } from './NewAgentDialog';
import { NotificationMenu } from './NotificationMenu';
import { SessionCard } from './SessionCard';
import { StatusBadge } from './StatusBadge';
import { ToastStack } from './ToastStack';

const SessionView = lazy(() => import('./SessionView'));

const NO_HIDDEN_IDS: string[] = [];
const hiddenIdsSchema = z.array(z.string());
const NO_OPEN_TABS: string[] = [];
const openTabIdsSchema = z.array(z.string());

interface DeckProps {
  connection: Connection;
  onDisconnect: () => void;
}

export function Deck({ connection, onDisconnect }: DeckProps) {
  const client = useMemo(() => createClient(connection), [connection]);
  const [openSessionId, setOpenSessionId] = useStoredState<string | null>('openSessionId', z.string().nullable(), null);
  const [openTabIds, setOpenTabIds] = useSharedStoredState('openTabIds', openTabIdsSchema, NO_OPEN_TABS);
  const [hiddenIds, setHiddenIds] = useSharedStoredState('hiddenSessionIds', hiddenIdsSchema, NO_HIDDEN_IDS);
  const [creating, setCreating] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [deckView, setDeckView] = useState<'tabs' | 'history' | 'hidden'>('tabs');
  const [stopError, setStopError] = useState<string | null>(null);

  const extensionMode = isExtensionEnvironment();

  useEffect(() => {
    if (!extensionMode) return;
    void collapseTrueForgeSidebar(connection.baseUrl);
  }, [connection.baseUrl, extensionMode]);

  const openSessionTab = useCallback(
    (sessionId: string, navigationMode: 'reuse-or-new-tab' | 'only-if-open' = 'reuse-or-new-tab') => {
      setOpenTabIds(current => (current.includes(sessionId) ? current : [...current, sessionId]));
      setOpenSessionId(sessionId);
      if (extensionMode) {
        void openTrueForgeUrl(`${connection.baseUrl}/sessions/${sessionId}`, connection.baseUrl, navigationMode).then(
          opened => {
            if (opened) window.setTimeout(() => void collapseTrueForgeSidebar(connection.baseUrl), 800);
          },
        );
      }
    },
    [connection.baseUrl, extensionMode, setOpenSessionId, setOpenTabIds],
  );

  const closeSessionTab = useCallback(
    (sessionId: string) => {
      setOpenTabIds(current => {
        const index = current.indexOf(sessionId);
        if (index === -1) return current;
        const next = current.filter(id => id !== sessionId);
        if (openSessionId === sessionId) {
          const fallback = next[Math.min(index, next.length - 1)] ?? null;
          setOpenSessionId(fallback);
          if (!fallback) setFullScreen(false);
        }
        return next;
      });
    },
    [openSessionId, setOpenSessionId, setOpenTabIds],
  );

  const { notifications, toasts, notify, dismissToast, markSessionRead, markAllRead } =
    useNotifications(openSessionTab);

  const handleTurnChange = useCallback(
    (session: Session, status: TurnStatus) => {
      if (status === 'running' || status === 'cancelled') return;
      notify(session, status, session.id === openSessionId && document.visibilityState === 'visible');
    },
    [notify, openSessionId],
  );
  const { sessions, error, refreshSessions, trackLaunchedTurn } = useSessions(client, handleTurnChange);

  useEffect(() => {
    if (openSessionId) markSessionRead(openSessionId);
  }, [markSessionRead, openSessionId]);

  const unreadNotifications = notifications.filter(({ read }) => !read);
  const unreadSessionIds = new Set(unreadNotifications.map(({ sessionId }) => sessionId));
  const unreadCount = unreadNotifications.length;
  useEffect(() => {
    document.title = unreadCount > 0 ? `(${unreadCount}) TrueForge Session View` : 'TrueForge Session View';
  }, [unreadCount]);

  const handleLaunched = (turn: LaunchedTurn) => {
    trackLaunchedTurn(turn);
    openSessionTab(turn.sessionId, 'only-if-open');
    setCreating(false);
  };

  const stopSession = async (sessionId: string) => {
    setStopError(null);
    try {
      await client.sessions.cancel(sessionId);
      await refreshSessions();
    } catch (cause) {
      setStopError(describeError(cause));
    }
  };

  const visibleSessions = sessions?.filter(session => isActive(session) || !hiddenIds.includes(session.id)) ?? [];
  const hiddenSessions = sessions?.filter(session => !isActive(session) && hiddenIds.includes(session.id)) ?? [];
  const openSession = extensionMode ? undefined : sessions?.find(session => session.id === openSessionId);
  const openTabs = openTabIds.flatMap(id => {
    const match = sessions?.find(session => session.id === id);
    return match ? [match] : [];
  });
  const isFullScreen = fullScreen && openSession !== undefined;
  const authExpired = isAuthError(error);
  const errorMessage = stopError ?? (error && describeError(error));

  const renderCard = (session: Session, action: 'close' | 'hide' | 'unhide') => (
    <SessionCard
      key={session.id}
      client={client}
      session={session}
      selected={session.id === openSessionId}
      compact={false}
      hasUnread={unreadSessionIds.has(session.id)}
      action={action}
      onOpen={() => openSessionTab(session.id)}
      onStop={() => void stopSession(session.id)}
      onAction={() => {
        if (action === 'close') {
          closeSessionTab(session.id);
        } else if (action === 'unhide') {
          setHiddenIds(current => current.filter(id => id !== session.id));
        } else {
          setHiddenIds(current => (current.includes(session.id) ? current : [...current, session.id]));
          closeSessionTab(session.id);
        }
      }}
    />
  );

  return (
    <div className="relative flex h-dvh flex-col">
      {!isFullScreen && (
        <header className="flex items-center gap-1 border-b border-line bg-panel px-4 py-2.5">
          {openSession ? (
            <button type="button" className="button button-quiet -ml-2" onClick={() => setOpenSessionId(null)}>
              <ArrowLeft size={16} aria-hidden />
              All agents
            </button>
          ) : (
            <h1 className="font-semibold">TrueForge Session View</h1>
          )}
          <div className="ml-auto flex items-center gap-1">
            {openSession && (
              <button
                type="button"
                className="button button-quiet px-2.5"
                aria-label="Full screen"
                title="Full screen"
                onClick={() => setFullScreen(true)}
              >
                <Maximize2 size={16} aria-hidden />
              </button>
            )}
            <a className="button button-quiet" href={connection.baseUrl} target="_blank" rel="noreferrer">
              <ExternalLink size={16} aria-hidden />
              <span className="max-sm:sr-only">TrueForge</span>
            </a>
            <NotificationMenu
              notifications={notifications}
              onOpenSession={openSessionTab}
              onMarkAllRead={markAllRead}
            />
            <button
              type="button"
              className="button button-quiet px-2.5"
              aria-label="Disconnect"
              title={`Disconnect from ${connection.baseUrl}`}
              onClick={onDisconnect}
            >
              <LogOut size={17} aria-hidden />
            </button>
            <button type="button" className="button button-primary ml-1" onClick={() => setCreating(true)}>
              <Plus size={16} aria-hidden />
              New agent
            </button>
          </div>
        </header>
      )}

      {!isFullScreen && errorMessage && (
        <div role="alert" className="flex items-center justify-between gap-3 border-b border-line px-4 py-2 text-sm text-failed">
          <span>{errorMessage}</span>
          {authExpired && (
            <a
              className="button button-primary h-7 shrink-0 px-2.5 text-xs"
              href={connection.baseUrl}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={13} aria-hidden />
              Sign in on TrueForge
            </a>
          )}
        </div>
      )}

      {!isFullScreen && openSession && openTabs.length > 0 && (
        <nav aria-label="Open tabs" className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-line bg-panel/50 px-3 py-2">
          {openTabs.map(tab => {
            const selected = tab.id === openSessionId;
            return (
              <div
                key={tab.id}
                className={`flex max-w-60 shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm ${
                  selected ? 'border-ink bg-panel text-ink' : 'border-line bg-canvas text-muted hover:border-muted hover:text-ink'
                }`}
              >
                <button
                  type="button"
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                  aria-current={selected ? 'page' : undefined}
                  onClick={() => setOpenSessionId(tab.id)}
                >
                  <StatusBadge status={getStatus(tab)} />
                  <span className="truncate font-medium">{getTitle(tab)}</span>
                </button>
                <button
                  type="button"
                  className="cursor-pointer rounded p-0.5 text-muted hover:bg-line/50 hover:text-ink"
                  aria-label={`Close tab ${getTitle(tab)}`}
                  title="Close tab"
                  onClick={() => closeSessionTab(tab.id)}
                >
                  <X size={14} aria-hidden />
                </button>
              </div>
            );
          })}
        </nav>
      )}

      {openSession ? (
        <main className="relative min-h-0 flex-1">
          {isFullScreen && (
            <button
              type="button"
              className="button button-quiet absolute top-2 right-3 z-50 border border-line bg-panel/90 px-2.5 shadow-sm backdrop-blur"
              aria-label="Exit full screen"
              title="Exit full screen"
              onClick={() => setFullScreen(false)}
            >
              <Minimize2 size={15} aria-hidden />
              Exit full screen
            </button>
          )}
          <Suspense fallback={<p className="p-6 text-sm text-muted">Loading session…</p>}>
            <SessionView key={openSession.id} connection={connection} session={openSession} />
          </Suspense>
        </main>
      ) : (
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-8 overflow-y-auto p-6">
          {unreadNotifications.length > 0 && (
            <section className="rounded-xl border border-running/30 bg-running/5 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <span className="h-2 w-2 rounded-full bg-running" aria-hidden />
                  Unseen updates ({unreadNotifications.length})
                </h2>
                <button
                  type="button"
                  className="button button-quiet h-7 gap-1 px-2 text-xs"
                  onClick={markAllRead}
                >
                  <Check size={13} aria-hidden />
                  Mark all seen
                </button>
              </div>
              <ul className="divide-y divide-line/60 overflow-hidden rounded-lg border border-line bg-panel">
                {unreadNotifications.map(({ id, sessionId, sessionTitle, status, createdAt }) => (
                  <li key={id}>
                    <button
                      type="button"
                      className="flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm hover:bg-ink/5"
                      onClick={() => openSessionTab(sessionId)}
                    >
                      <span className="truncate font-medium text-ink">{sessionTitle}</span>
                      <span className="shrink-0 text-xs text-muted">
                        {NOTIFICATION_LABELS[status]} · {formatRelativeTime(createdAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!sessions && !error && <p className="text-sm text-muted">Loading agents…</p>}
          {sessions && (
            <>
              <div role="tablist" aria-label="Session views" className="flex items-center gap-2 border-b border-line pb-3">
                <button
                  type="button"
                  role="tab"
                  aria-selected={deckView === 'tabs'}
                  className={`button h-8 px-3 text-sm ${
                    deckView === 'tabs' ? 'button-primary' : 'button-quiet text-muted'
                  }`}
                  onClick={() => setDeckView('tabs')}
                >
                  Open tabs ({openTabs.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={deckView === 'history'}
                  className={`button h-8 px-3 text-sm ${
                    deckView === 'history' ? 'button-primary' : 'button-quiet text-muted'
                  }`}
                  onClick={() => setDeckView('history')}
                >
                  History ({visibleSessions.length})
                </button>
                {hiddenSessions.length > 0 && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={deckView === 'hidden'}
                    className={`button h-8 px-3 text-sm ${
                      deckView === 'hidden' ? 'button-primary' : 'button-quiet text-muted'
                    }`}
                    onClick={() => setDeckView('hidden')}
                  >
                    Hidden ({hiddenSessions.length})
                  </button>
                )}
              </div>

              {deckView === 'tabs' &&
                (openTabs.length === 0 ? (
                  <div className="py-20 text-center">
                    <h2 className="text-lg font-semibold">No open tabs</h2>
                    <p className="mt-1 text-muted">Start a new agent or open a previous session from History.</p>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {openTabs.map(session => renderCard(session, 'close'))}
                  </div>
                ))}

              {deckView === 'history' &&
                (visibleSessions.length === 0 ? (
                  <div className="py-20 text-center">
                    <h2 className="text-lg font-semibold">No sessions yet</h2>
                    <p className="mt-1 text-muted">Start an agent and its progress shows up here.</p>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {visibleSessions.map(session => renderCard(session, 'hide'))}
                  </div>
                ))}

              {deckView === 'hidden' && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {hiddenSessions.map(session => renderCard(session, 'unhide'))}
                </div>
              )}
            </>
          )}
        </main>
      )}

      {creating && (
        <NewAgentDialog
          client={client}
          trueForgeUrl={connection.baseUrl}
          onLaunched={handleLaunched}
          onClose={() => setCreating(false)}
        />
      )}
      <ToastStack toasts={toasts} onOpenSession={openSessionTab} onDismiss={dismissToast} />
    </div>
  );
}
