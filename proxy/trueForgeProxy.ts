import { request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { Connect, Plugin } from 'vite';
import { PROXY_PATH, TARGET_HEADER } from './constants';
import { DISK_STATE_PATH, handleDiskState } from './diskState';

const STRIPPED_REQUEST_HEADERS = [TARGET_HEADER, 'host', 'connection', 'cookie', 'origin', 'referer'];

function parseTarget(header: string | string[] | undefined): URL | null {
  if (typeof header !== 'string' || !URL.canParse(header)) return null;
  const target = new URL(header);
  return target.protocol === 'http:' || target.protocol === 'https:' ? target : null;
}

function sendError(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: { message } }));
}

function isAllowedHost(host: string | undefined): boolean {
  if (process.env.ALLOW_REMOTE_HOST === 'true') return true;
  return host !== undefined && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
}

function forwardToTrueForge(req: IncomingMessage, res: ServerResponse): void {
  // Blocks DNS rebinding, where another site's domain is pointed at this machine.
  if (!isAllowedHost(req.headers.host)) {
    sendError(res, 403, 'The TrueForge proxy only accepts requests from localhost');
    return;
  }

  // Requiring a custom header stops other websites from using this proxy: they would need a CORS preflight.
  const target = parseTarget(req.headers[TARGET_HEADER]);
  if (!target) {
    sendError(res, 400, `Missing or invalid ${TARGET_HEADER} header`);
    return;
  }

  const headers = { ...req.headers };
  for (const name of STRIPPED_REQUEST_HEADERS) delete headers[name];

  const send = target.protocol === 'https:' ? httpsRequest : httpRequest;
  const upstream = send(
    {
      protocol: target.protocol,
      hostname: target.hostname.replace(/^\[|\]$/g, ''),
      port: target.port,
      path: `${target.pathname.replace(/\/$/, '')}${req.url ?? '/'}`,
      method: req.method,
      headers,
    },
    upstreamResponse => {
      const responseHeaders = { ...upstreamResponse.headers };
      delete responseHeaders['set-cookie'];
      delete responseHeaders.connection;
      res.writeHead(upstreamResponse.statusCode ?? 502, responseHeaders);
      res.flushHeaders();
      upstreamResponse.pipe(res);
      upstreamResponse.on('error', () => res.destroy());
    },
  );

  upstream.on('error', () => {
    if (res.headersSent) res.destroy();
    else sendError(res, 502, `Could not reach ${target.origin}`);
  });
  res.on('close', () => upstream.destroy());
  req.pipe(upstream);
}

function mountProxy(middlewares: Connect.Server): void {
  middlewares.use(DISK_STATE_PATH, (req, res) => {
    void handleDiskState(req, res);
  });
  middlewares.use(PROXY_PATH, forwardToTrueForge);
}

export function trueForgeProxy(): Plugin {
  return {
    name: 'trueforge-proxy',
    configureServer: server => mountProxy(server.middlewares),
    configurePreviewServer: server => mountProxy(server.middlewares),
  };
}
