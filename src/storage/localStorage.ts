import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import type { ZodType } from 'zod';
import { getChromeApis, type ChromeStorageChange } from '../extension/chrome';
import { connectionSchema, type Connection } from './schemas';
import { computeUserKey, getPrefixedStateKey, parsePrefixedStateKey } from './userKey';

const DISK_STATE_API = '/api/disk-state/state';
const USER_KEY_HEADER = 'x-agent-deck-user';
const CONNECTION_STORAGE_KEY = 'agent-deck.connection';
const CONNECTION_KEY = 'connection';
const CHANNEL_NAME = 'agent-deck-disk-state';

let memoryStore: Record<string, unknown> = {};
let activeUserKey: string | null = null;
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;

function parseStoredConnection(value: unknown): Connection | null {
  const parsed = connectionSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function readBrowserConnection(): Connection | null {
  const raw = localStorage.getItem(CONNECTION_STORAGE_KEY);
  if (!raw) return null;
  try {
    return connectionSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function hydrateUserDiskState(connection: Connection): Promise<void> {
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

async function hydrateExtensionState(): Promise<Connection | null> {
  const apis = getChromeApis();
  if (!apis) return null;
  const all = await apis.storage.local.get(null);
  const connection = parseStoredConnection(all[CONNECTION_KEY]);
  if (!connection) {
    activeUserKey = null;
    memoryStore = {};
    return null;
  }
  activeUserKey = await computeUserKey(connection);
  memoryStore = {};
  for (const [storageKey, value] of Object.entries(all)) {
    const parsed = parsePrefixedStateKey(storageKey);
    if (parsed && parsed.userKey === activeUserKey) {
      memoryStore[parsed.key] = value;
    }
  }
  return connection;
}

export async function hydrateStoredConnection(): Promise<Connection | null> {
  if (getChromeApis()) return hydrateExtensionState();
  const saved = readBrowserConnection();
  if (saved) await hydrateUserDiskState(saved);
  return saved;
}

export async function connectUser(connection: Connection): Promise<void> {
  const apis = getChromeApis();
  if (apis) {
    await apis.storage.local.set({ [CONNECTION_KEY]: connection });
    await hydrateExtensionState();
  } else {
    localStorage.setItem(CONNECTION_STORAGE_KEY, JSON.stringify(connection));
    await hydrateUserDiskState(connection);
  }
  channel?.postMessage({ key: 'connection' });
}

export function disconnectUser(): void {
  const apis = getChromeApis();
  if (apis) {
    void apis.storage.local.remove([CONNECTION_KEY]);
  } else {
    localStorage.removeItem(CONNECTION_STORAGE_KEY);
  }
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
  if (key in memoryStore && JSON.stringify(memoryStore[key]) === JSON.stringify(value)) return;
  memoryStore = { ...memoryStore, [key]: value };
  if (!activeUserKey) return;
  const apis = getChromeApis();
  if (apis) {
    void apis.storage.local.set({ [getPrefixedStateKey(activeUserKey, key)]: value });
    return;
  }
  channel?.postMessage({ key, value });
  void fetch(DISK_STATE_API, {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
      [USER_KEY_HEADER]: activeUserKey,
    },
    body: JSON.stringify({ [key]: value }),
  });
}

export function clearStored(): void {
  memoryStore = {};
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
  const [value, setValue] = useState(() => readStored(key, schema, fallback));
  useEffect(() => writeStored(key, value), [key, value]);
  useEffect(
    () => subscribeToOtherTabs(key, () => setValue(readStored(key, schema, fallback))),
    [key, schema, fallback, setValue],
  );
  return [value, setValue];
}

function handleExtensionStorageChange(changes: Record<string, ChromeStorageChange>): void {
  for (const [storageKey, change] of Object.entries(changes)) {
    if (storageKey === CONNECTION_KEY) {
      channel?.postMessage({ key: 'connection' });
      continue;
    }
    const parsed = parsePrefixedStateKey(storageKey);
    if (!parsed || !activeUserKey || parsed.userKey !== activeUserKey) continue;
    if (change.newValue === undefined) {
      const next = { ...memoryStore };
      delete next[parsed.key];
      memoryStore = next;
      channel?.postMessage({ key: parsed.key });
    } else {
      memoryStore = { ...memoryStore, [parsed.key]: change.newValue };
      channel?.postMessage({ key: parsed.key, value: change.newValue });
    }
  }
}

getChromeApis()?.storage.onChanged.addListener(handleExtensionStorageChange);
