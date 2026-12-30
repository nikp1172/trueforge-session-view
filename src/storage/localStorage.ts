import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import type { ZodType } from 'zod';
import { connectionSchema, type Connection } from './schemas';

const DISK_STATE_API = '/api/disk-state/state';
const USER_KEY_HEADER = 'x-agent-deck-user';
const CONNECTION_STORAGE_KEY = 'agent-deck.connection';
const CHANNEL_NAME = 'agent-deck-disk-state';

let memoryStore: Record<string, unknown> = {};
let activeUserKey: string | null = null;
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;

async function computeUserKey(connection: Connection): Promise<string> {
  const input = new TextEncoder().encode(`${connection.baseUrl}|${connection.token ?? 'anonymous'}`);
  const digest = await crypto.subtle.digest('SHA-256', input);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

export function readBrowserConnection(): Connection | null {
  const raw = localStorage.getItem(CONNECTION_STORAGE_KEY);
  if (!raw) return null;
  try {
    return connectionSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function hydrateUserDiskState(connection: Connection): Promise<void> {
  activeUserKey = await computeUserKey(connection);
  try {
    const response = await fetch(DISK_STATE_API, {
      headers: { [USER_KEY_HEADER]: activeUserKey },
    });
    if (!response.ok) {
      memoryStore = {};
      return;
    }
    const payload = (await response.json()) as { state?: Record<string, unknown> };
    memoryStore = payload.state ?? {};
  } catch {
    memoryStore = {};
  }
}

export async function connectUser(connection: Connection): Promise<void> {
  localStorage.setItem(CONNECTION_STORAGE_KEY, JSON.stringify(connection));
  await hydrateUserDiskState(connection);
  channel?.postMessage({ key: 'connection' });
}

export function disconnectUser(): void {
  localStorage.removeItem(CONNECTION_STORAGE_KEY);
  activeUserKey = null;
  memoryStore = {};
  channel?.postMessage({ key: 'connection' });
}

export function readStored<T>(key: string, schema: ZodType<T>, fallback: T): T {
  if (!(key in memoryStore)) return fallback;
  const parsed = schema.safeParse(memoryStore[key]);
  return parsed.success ? parsed.data : fallback;
}

export function writeStored<T>(key: string, value: T): void {
  memoryStore = { ...memoryStore, [key]: value };
  channel?.postMessage({ key, value });
  if (!activeUserKey) return;
  void fetch(DISK_STATE_API, {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
      [USER_KEY_HEADER]: activeUserKey,
    },
    body: JSON.stringify({ [key]: value }),
  });
}

export function useStoredState<T>(
  key: string,
  schema: ZodType<T>,
  fallback: T,
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState(() => readStored(key, schema, fallback));
  useEffect(() => writeStored(key, value), [key, value]);
  return [value, setValue];
}

export function subscribeToOtherTabs(key: string, onChange: () => void): () => void {
  if (!channel) return () => {};
  const handleMessage = (event: MessageEvent<{ key: string; value?: unknown }>) => {
    if (event.data?.key !== key) return;
    if ('value' in event.data) {
      memoryStore = { ...memoryStore, [key]: event.data.value };
    }
    onChange();
  };
  channel.addEventListener('message', handleMessage);
  return () => channel.removeEventListener('message', handleMessage);
}

/** `schema` and `fallback` must be stable references. */
export function useSharedStoredState<T>(
  key: string,
  schema: ZodType<T>,
  fallback: T,
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useStoredState(key, schema, fallback);
  useEffect(
    () => subscribeToOtherTabs(key, () => setValue(readStored(key, schema, fallback))),
    [key, schema, fallback, setValue],
  );
  return [value, setValue];
}
