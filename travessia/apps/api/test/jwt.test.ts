import assert from 'node:assert/strict';
import { createSign, generateKeyPairSync } from 'node:crypto';
import { describe, it } from 'node:test';
import { createJwtVerifier, signHs256 } from '../src/auth/jwt';

const now = Date.UTC(2026, 9, 10, 12);
const claims = { sub: '00000000-0000-4000-8000-00000000000a', exp: now / 1000 + 600, role: 'authenticated' };

describe('JWT do Supabase', () => {
  it('aceita HS256 válido e recusa assinatura, expiração e papel errados', async () => {
    const verify = createJwtVerifier({ hsSecret: 'segredo', now: () => now });
    assert.equal((await verify(signHs256(claims, 'segredo'))).sub, claims.sub);
    await assert.rejects(verify(signHs256(claims, 'outro')), /Assinatura inválida/);
    await assert.rejects(verify(signHs256({ ...claims, exp: now / 1000 - 1 }, 'segredo')), /expirada/);
    await assert.rejects(verify(signHs256({ ...claims, role: 'service_role' }, 'segredo')), /Papel/);
    await assert.rejects(verify('a.b'), /malformado/);
  });

  it('aceita ES256 com chave do JWKS', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'ES256' };
    const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const body = `${enc({ alg: 'ES256', kid: 'k1', typ: 'JWT' })}.${enc(claims)}`;
    const sig = createSign('sha256').update(body).sign({ key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    let fetches = 0;
    const verify = createJwtVerifier({
      jwksUrl: 'https://exemplo.supabase.co/auth/v1/.well-known/jwks.json',
      now: () => now,
      fetchImpl: (async () => {
        fetches++;
        return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
      }) as typeof fetch,
    });
    assert.equal((await verify(`${body}.${sig}`)).sub, claims.sub);
    assert.equal((await verify(`${body}.${sig}`)).sub, claims.sub);
    assert.equal(fetches, 1, 'JWKS fica em cache');
    await assert.rejects(verify(`${body}.${sig.slice(0, -4)}AAAA`), /Assinatura inválida/);
  });
});
