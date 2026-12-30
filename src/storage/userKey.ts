import type { Connection } from './schemas';

const STATE_KEY_PREFIX = 'state:';

export async function computeUserKey(connection: Connection): Promise<string> {
  const input = new TextEncoder().encode(`${connection.baseUrl}|${connection.token ?? 'anonymous'}`);
  const digest = await crypto.subtle.digest('SHA-256', input);
  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

export function getPrefixedStateKey(userKey: string, key: string): string {
  return `${STATE_KEY_PREFIX}${userKey}:${key}`;
}

export function parsePrefixedStateKey(storageKey: string): { userKey: string; key: string } | null {
  if (!storageKey.startsWith(STATE_KEY_PREFIX)) return null;
  const rest = storageKey.slice(STATE_KEY_PREFIX.length);
  const separator = rest.indexOf(':');
  if (separator === -1) return null;
  return { userKey: rest.slice(0, separator), key: rest.slice(separator + 1) };
}
