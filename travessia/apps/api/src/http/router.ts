/**
 * Roteador HTTP mínimo sobre node:http: rotas declarativas, JSON, erros de domínio, CORS,
 * cabeçalhos de segurança e limite de requisições. Sem dependências externas.
 */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isDomainError, type DomainError } from '@travessia/shared';
import { AuthError } from '../auth/jwt';

export interface AuthUser {
  id: string;
  email?: string;
}

export interface Ctx {
  method: string;
  path: string;
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
  /** Corpo como chegou (para conferir assinaturas de webhook). */
  rawBody: string;
  headers: IncomingMessage['headers'];
  user: AuthUser | null;
  ip: string;
  requestId: string;
}

export type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface Route {
  method: Method;
  path: string;
  /** Exige usuário autenticado (padrão: true). */
  auth?: boolean;
  status?: number;
  handler: (ctx: Ctx & { user: AuthUser }) => Promise<unknown>;
}

interface CompiledRoute extends Route {
  regex: RegExp;
  keys: string[];
}

export interface HandlerOptions {
  routes: Route[];
  authenticate: (authorization: string | undefined, req: IncomingMessage) => Promise<AuthUser | null>;
  corsOrigins: string[];
  rateLimitPerMin: number;
  log?: (entry: Record<string, unknown>) => void;
  maxBodyBytes?: number;
  /** Só true atrás de um proxy confiável (que reescreve X-Forwarded-For). Sem isso, o IP vem da conexão. */
  trustProxy?: boolean;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function compile(route: Route): CompiledRoute {
  const keys: string[] = [];
  const pattern = route.path.replace(/\//g, '\\/').replace(/:(\w+)/g, (_, k: string) => {
    keys.push(k);
    return '([^/]+)';
  });
  return { ...route, regex: new RegExp(`^${pattern}$`), keys };
}

async function readBody(req: IncomingMessage, limit: number): Promise<{ body: unknown; raw: string }> {
  if (req.method === 'GET' || req.method === 'DELETE') return { body: undefined, raw: '' };
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Requisição grande demais.');
    chunks.push(chunk as Buffer);
  }
  if (!size) return { body: {}, raw: '' };
  const type = req.headers['content-type'] ?? '';
  if (!type.includes('application/json')) throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Envie JSON.');
  const raw = Buffer.concat(chunks).toString('utf8');
  try {
    return { body: JSON.parse(raw), raw };
  } catch {
    throw new HttpError(400, 'BAD_JSON', 'JSON inválido.');
  }
}

function send(res: ServerResponse, status: number, payload: unknown) {
  if (status === 204 || payload === undefined) {
    res.writeHead(status === 200 ? 204 : status);
    res.end();
    return;
  }
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

/** Janela fixa por minuto, por chave (IP ou usuário). */
function rateLimiter(perMinute: number) {
  const hits = new Map<string, { window: number; count: number }>();
  return (key: string): boolean => {
    const window = Math.floor(Date.now() / 60_000);
    const cur = hits.get(key);
    if (!cur || cur.window !== window) {
      hits.set(key, { window, count: 1 });
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.window !== window) hits.delete(k);
      return true;
    }
    cur.count += 1;
    return cur.count <= perMinute;
  };
}

export function createHandler(opts: HandlerOptions) {
  const routes = opts.routes.map(compile);
  const allow = rateLimiter(opts.rateLimitPerMin);
  const limit = opts.maxBodyBytes ?? 1_000_000;
  const log = opts.log ?? ((e) => (e.level === 'error' ? console.error : console.log)(JSON.stringify(e)));

  return async function handle(req: IncomingMessage, res: ServerResponse) {
    const started = Date.now();
    const requestId = randomUUID();
    const url = new URL(req.url ?? '/', 'http://localhost');
    const origin = req.headers.origin;
    // X-Forwarded-For pode ser forjado por quem chama: só vale atrás de proxy confiável (senão burlaria o limite por IP)
    const encaminhado = opts.trustProxy ? (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() : undefined;
    const ip = encaminhado || req.socket.remoteAddress || 'desconhecido';

    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    if (origin && opts.corsOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '600');
    }

    let status = 500;
    let userId: string | undefined;
    try {
      if (req.method === 'OPTIONS') {
        status = 204;
        send(res, 204, undefined);
        return;
      }
      if (!allow(`ip:${ip}`)) throw new HttpError(429, 'RATE_LIMITED', 'Muitas requisições. Aguarde um minuto.');

      const match = routes
        .filter((r) => r.method === req.method)
        .map((r) => ({ r, m: r.regex.exec(url.pathname) }))
        .find((x) => x.m);
      if (!match) {
        const exists = routes.some((r) => r.regex.test(url.pathname));
        throw exists ? new HttpError(405, 'METHOD_NOT_ALLOWED', 'Método não permitido.') : new HttpError(404, 'ROUTE_NOT_FOUND', 'Rota não encontrada.');
      }
      const { r, m } = match;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m?.[i + 1] ?? '')]));
      const query = Object.fromEntries(url.searchParams.entries());

      let user: AuthUser | null = null;
      try {
        user = await opts.authenticate(req.headers.authorization, req);
      } catch (e) {
        if (r.auth !== false) throw e;
      }
      if (r.auth !== false && !user) throw new HttpError(401, 'UNAUTHENTICATED', 'Entre na sua conta para continuar.');
      userId = user?.id;
      if (user && !allow(`user:${user.id}`)) throw new HttpError(429, 'RATE_LIMITED', 'Muitas requisições. Aguarde um minuto.');

      const { body, raw } = await readBody(req, limit);
      const result = await r.handler({ method: r.method, path: url.pathname, params, query, body, rawBody: raw, headers: req.headers, user: user as AuthUser, ip, requestId });
      status = result === undefined ? 204 : r.status ?? 200;
      send(res, status, result);
    } catch (e) {
      if (isDomainError(e)) {
        const err = e as DomainError;
        status = err.status;
        send(res, status, { error: { code: err.code, message: err.message, details: err.details } });
      } else if (e instanceof AuthError) {
        status = 401;
        send(res, status, { error: { code: 'UNAUTHENTICATED', message: e.message } });
      } else if (e instanceof HttpError) {
        status = e.status;
        send(res, status, { error: { code: e.code, message: e.message } });
      } else {
        status = 500;
        log({ level: 'error', requestId, error: e instanceof Error ? e.stack : String(e) });
        send(res, status, { error: { code: 'INTERNAL', message: 'Erro interno. Tente novamente.' } });
      }
    } finally {
      log({ level: 'info', requestId, method: req.method, path: url.pathname, status, ms: Date.now() - started, userId });
    }
  };
}
