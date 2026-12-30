import { TrueForgeApi, type TrueForge } from '@truefoundry/trueforge-sdk';

export type Session = TrueForgeApi.Session;
export type TurnStatus = TrueForgeApi.TurnStatus;

export function getStatus(session: Session): TurnStatus | null {
  return session.lastTurnDetails?.state.status ?? null;
}

export function isActive(session: Session): boolean {
  const status = getStatus(session);
  return status === 'running' || status === 'paused';
}

export function getTitle(session: Session): string {
  return session.title ?? 'Untitled session';
}

export function getAgentLabel({ agent }: Session): string {
  if (agent.type === 'reference') return agent.name ?? 'Saved agent';
  return 'name' in agent.spec.model ? agent.spec.model.name : 'Auto model';
}

export interface SessionListing {
  sessions: Session[];
  deletedIds: string[];
}

/** Lists recent sessions, plus any `trackedIds` that have dropped off the first page. */
export async function listSessions(client: TrueForge, trackedIds: string[]): Promise<SessionListing> {
  const page = await client.sessions.list({ limit: 25, createdByMe: true });
  const recentIds = new Set(page.data.map(session => session.id));
  const missingIds = trackedIds.filter(id => !recentIds.has(id));
  const deletedIds: string[] = [];

  const missingSessions = await Promise.all(
    missingIds.map(async id => {
      try {
        return (await client.sessions.get(id)).data;
      } catch (error) {
        if (!(error instanceof TrueForgeApi.NotFoundError)) throw error;
        deletedIds.push(id);
        return null;
      }
    }),
  );

  return {
    sessions: [...page.data, ...missingSessions.filter(session => session !== null)],
    deletedIds,
  };
}
