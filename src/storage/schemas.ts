import { z } from 'zod';

export const connectionSchema = z.object({
  baseUrl: z.string(),
  token: z.string().optional(),
});
export type Connection = z.infer<typeof connectionSchema>;

const turnStatusSchema = z.enum(['running', 'paused', 'done', 'cancelled', 'error']);

export const turnSnapshotsSchema = z.record(z.string(), z.object({ turnId: z.string(), status: turnStatusSchema }));
export type TurnSnapshots = z.infer<typeof turnSnapshotsSchema>;

export const deckNotificationSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  sessionTitle: z.string(),
  status: z.enum(['done', 'error', 'paused']),
  createdAt: z.number(),
  read: z.boolean(),
});
export type DeckNotification = z.infer<typeof deckNotificationSchema>;

export const launchPreferencesSchema = z.object({
  agentName: z.string().nullable(),
  modelName: z.string(),
});
export type LaunchPreferences = z.infer<typeof launchPreferencesSchema>;
