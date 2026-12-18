/**
 * Verificação de JWT do Supabase Auth sem dependências:
 * - HS256 com o segredo do projeto;
 * - ES256/RS256 com as chaves públicas do JWKS do projeto (/auth/v1/.well-known/jwks.json).
 */
import { createHmac, createPublicKey, timingSafeEqual, verify, type KeyObject } from 'node:crypto';

export interface JwtClaims {
  sub: string;
  email?: string;
  role?: string;
  exp: number;
  aud?: string | string[];
}

export class AuthError extends Error {}

const b64urlDecode = (part: string) => Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

interface Jwk extends JsonWebKey {
  kid?: string;
  alg?: string;
}

export interface JwtVerifierOptions {
  hsSecret?: string;
  jwksUrl?: string;
  /** Para testes: relógio controlado. */
  now?: () => number;
  fetchImpl?: typeof fetch;
}

export function createJwtVerifier(opts: JwtVerifierOptions) {
  let jwks: { keys: Map<string, KeyObject>; fetchedAt: number } | null = null;
  const now = opts.now ?? (() => Date.now());

  async function keyFor(kid: string | undefined): Promise<KeyObject> {
    if (!opts.jwksUrl) throw new AuthError('Token assimétrico sem JWKS configurado');
    const stale = !jwks || now() - jwks.fetchedAt > 10 * 60_000;
    if (stale || (kid && !jwks?.keys.has(kid))) {
      const res = await (opts.fetchImpl ?? fetch)(opts.jwksUrl);
      if (!res.ok) throw new AuthError('Não foi possível obter as chaves do Auth');
      const body = (await res.json()) as { keys: Jwk[] };
      jwks = {
        fetchedAt: now(),
        keys: new Map(
          body.keys.map((k, i) => [k.kid ?? String(i), createPublicKey({ key: k, format: 'jwk' } as Parameters<typeof createPublicKey>[0])]),
        ),
      };
    }
    const key = kid ? jwks?.keys.get(kid) : jwks?.keys.values().next().value;
    if (!key) throw new AuthError('Chave do token desconhecida');
    return key;
  }

  return async function verifyJwt(token: string): Promise<JwtClaims> {
    const parts = token.split('.');
    if (parts.length !== 3) throw new AuthError('Token malformado');
    const [h, p, s] = parts as [string, string, string];
    let header: { alg?: string; kid?: string };
    let claims: JwtClaims;
    try {
      header = JSON.parse(b64urlDecode(h).toString('utf8'));
      claims = JSON.parse(b64urlDecode(p).toString('utf8'));
    } catch {
      throw new AuthError('Token malformado');
    }
    const signed = Buffer.from(`${h}.${p}`);
    const signature = b64urlDecode(s);

    if (header.alg === 'HS256') {
      if (!opts.hsSecret) throw new AuthError('Algoritmo não aceito');
      const expected = createHmac('sha256', opts.hsSecret).update(signed).digest();
      if (expected.length !== signature.length || !timingSafeEqual(expected, signature)) throw new AuthError('Assinatura inválida');
    } else if (header.alg === 'ES256' || header.alg === 'RS256') {
      const key = await keyFor(header.kid);
      const ok =
        header.alg === 'ES256'
          ? verify('sha256', signed, { key, dsaEncoding: 'ieee-p1363' }, signature)
          : verify('sha256', signed, key, signature);
      if (!ok) throw new AuthError('Assinatura inválida');
    } else {
      throw new AuthError('Algoritmo não aceito');
    }

    if (!claims.sub || typeof claims.exp !== 'number') throw new AuthError('Token sem usuário');
    if (claims.exp * 1000 < now()) throw new AuthError('Sessão expirada');
    // só tokens de usuário logado: sem papel, anon ou service_role são recusados
    if (claims.role !== 'authenticated') throw new AuthError('Papel do token não aceito');
    if (claims.aud !== undefined) {
      const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
      if (!aud.includes('authenticated')) throw new AuthError('Token emitido para outro público');
    }
    return claims;
  };
}

/** Gera um token HS256 (usado nos testes). */
export function signHs256(claims: JwtClaims, secret: string): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc(claims)}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}
