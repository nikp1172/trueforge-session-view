import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const DISK_STATE_PATH = '/api/disk-state';
export const USER_KEY_HEADER = 'x-agent-deck-user';

const DATA_DIR = process.env.AGENT_DECK_DATA_DIR || join(homedir(), '.agent-deck');
const USERS_DIR = join(DATA_DIR, 'users');

function ensureDirs(): void {
  mkdirSync(USERS_DIR, { recursive: true, mode: 0o700 });
}

function getUserStateFile(header: string | string[] | undefined): string | null {
  if (typeof header !== 'string' || !/^[a-f0-9]{16,64}$/i.test(header)) return null;
  return join(USERS_DIR, `${header.toLowerCase()}.json`);
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJsonFile(filePath: string, value: unknown): void {
  ensureDirs();
  writeFileSync(filePath, JSON.stringify(value, null, 2), { mode: 0o600 });
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function isAllowedHost(host: string | undefined): boolean {
  if (process.env.ALLOW_REMOTE_HOST === 'true') return true;
  return host !== undefined && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
}

export async function handleDiskState(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!isAllowedHost(req.headers.host)) {
    sendJson(res, 403, { error: { message: 'Disk state API only accepts requests from localhost' } });
    return;
  }

  const filePath = getUserStateFile(req.headers[USER_KEY_HEADER]);
  if (!filePath) {
    sendJson(res, 400, { error: { message: `Missing or invalid ${USER_KEY_HEADER} header` } });
    return;
  }

  const pathname = (req.url ?? '/').split('?')[0];

  if (req.method === 'GET' && pathname === '/state') {
    const state = readJsonFile<Record<string, unknown>>(filePath, {});
    sendJson(res, 200, { state });
    return;
  }

  if (req.method === 'PATCH' && pathname === '/state') {
    const raw = await readBody(req);
    const patch = JSON.parse(raw) as Record<string, unknown>;
    const current = readJsonFile<Record<string, unknown>>(filePath, {});
    writeJsonFile(filePath, { ...current, ...patch });
    sendJson(res, 200, { ok: true });
    return;
  }

  sendJson(res, 404, { error: { message: 'Not found' } });
}
