import type { TrueForge } from '@truefoundry/trueforge-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { readStored, writeStored } from '../storage/localStorage';
import { turnSnapshotsSchema, type TurnSnapshots } from '../storage/schemas';
import type { LaunchedTurn } from '../trueforge/launchAgent';
import { listSessions, type Session, type TurnStatus } from '../trueforge/sessions';

const POLL_INTERVAL_MS = 3000;
const SNAPSHOTS_KEY = 'turnSnapshots';

function readSnapshots(): TurnSnapshots {
  return readStored(SNAPSHOTS_KEY, turnSnapshotsSchema, {});
}

function getActiveIds(snapshots: TurnSnapshots): string[] {
  return Object.entries(snapshots)
    .filter(([, { status }]) => status === 'running' || status === 'paused')
    .map(([sessionId]) => sessionId);
}

function toSnapshots(sessions: Session[]): TurnSnapshots {
  return Object.fromEntries(
    sessions.flatMap(({ id, lastTurnDetails }) =>
      lastTurnDetails ? [[id, { turnId: lastTurnDetails.id, status: lastTurnDetails.state.status }]] : [],
    ),
  );
}

/**
 * Polls sessions and reports turn changes. Snapshots persist in localStorage, so changes
 * that happened while the app was closed are reported on the next load.
 */
export function useSessions(client: TrueForge, onTurnChange: (session: Session, status: TurnStatus) => void) {
  const queryClient = useQueryClient();

  const { data, error } = useQuery({
    queryKey: ['sessions'],
    queryFn: () => listSessions(client, getActiveIds(readSnapshots())),
    refetchInterval: POLL_INTERVAL_MS,
    refetchIntervalInBackground: true,
  });

  useEffect(() => {
    if (!data) return;
    const previous = readSnapshots();
    const current = toSnapshots(data.sessions);
    const unlistedActiveIds = getActiveIds(previous).filter(id => !current[id] && !data.deletedIds.includes(id));
    const unlisted = Object.fromEntries(Object.entries(previous).filter(([id]) => unlistedActiveIds.includes(id)));
    writeStored(SNAPSHOTS_KEY, { ...unlisted, ...current });

    for (const session of data.sessions) {
      const before = previous[session.id];
      const after = current[session.id];
      if (before && after && (before.turnId !== after.turnId || before.status !== after.status)) {
        onTurnChange(session, after.status);
      }
    }
  }, [data, onTurnChange]);

  const refreshSessions = useCallback(() => queryClient.invalidateQueries({ queryKey: ['sessions'] }), [queryClient]);

  const trackLaunchedTurn = useCallback(
    ({ sessionId, turnId }: LaunchedTurn) => {
      writeStored<TurnSnapshots>(SNAPSHOTS_KEY, { ...readSnapshots(), [sessionId]: { turnId, status: 'running' } });
      void refreshSessions();
    },
    [refreshSessions],
  );

  return { sessions: data?.sessions, error, refreshSessions, trackLaunchedTurn };
}
