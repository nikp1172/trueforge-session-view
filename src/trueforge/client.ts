import { TrueForge, TrueForgeError } from '@truefoundry/trueforge-sdk';
import type { TrueForgeServerConfig } from '@truefoundry/trueforge-ui';
import { PROXY_PATH, TARGET_HEADER } from '../../proxy/constants';
import { isExtensionEnvironment } from '../extension/chrome';
import type { Connection } from '../storage/schemas';

export const DEFAULT_BASE_URL = 'https://internal-ai.kernel-ctl-aws-euwest1.external.truefoundry.tech/trueforge';

function createProxyFetch(baseUrl: string): typeof fetch {
  return (input, init) => {
    const request = new Request(input, init);
    request.headers.set(TARGET_HEADER, baseUrl);
    return fetch(request);
  };
}

function createCookieFetch(): typeof fetch {
  return (input, init) => fetch(input, { ...init, credentials: 'include' });
}

function connectionOptions({ baseUrl, token }: Connection) {
  if (isExtensionEnvironment()) {
    return {
      baseUrl,
      fetch: createCookieFetch(),
      ...(token ? { token } : {}),
    };
  }
  return {
    baseUrl: `${window.location.origin}${PROXY_PATH}`,
    fetch: createProxyFetch(baseUrl),
    ...(token ? { token } : {}),
  };
}

export function createClient(connection: Connection): TrueForge {
  return new TrueForge(connectionOptions(connection));
}

export function createUiServerConfig(connection: Connection): TrueForgeServerConfig {
  return { type: 'trueforge', ...connectionOptions(connection) };
}

export async function verifyConnection(connection: Connection): Promise<void> {
  await createClient(connection).sessions.list({ limit: 1 }, { maxRetries: 0, timeoutInSeconds: 15 });
}

export function isAuthError(error: unknown): boolean {
  return error instanceof TrueForgeError && (error.statusCode === 401 || error.statusCode === 403);
}

export function describeError(error: unknown): string {
  if (error instanceof TrueForgeError) {
    if (error.statusCode === 401) {
      return isExtensionEnvironment()
        ? 'Sign in to TrueForge in this browser, or check your token.'
        : 'TrueForge rejected the token.';
    }
    if (error.statusCode === 403) return 'This token does not have access.';
    if (error.statusCode === 502) return 'Could not reach TrueForge at that URL.';
  }
  return error instanceof Error ? error.message : 'Something went wrong.';
}
