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
    // sem papel (ex.: token forjado só com sub/exp) ou papel anon: recusado
    const { role: _semPapel, ...semPapel } = claims;
    await assert.rejects(verify(signHs256(semPapel as typeof claims, 'segredo')), /Papel/);
    await assert.rejects(verify(signHs256({ ...claims, role: 'anon' }, 'segredo')), /Papel/);
    // público diferente de "authenticated": recusado; o público certo passa
    await assert.rejects(verify(signHs256({ ...claims, aud: 'outro-app' }, 'segredo')), /público/);
    assert.equal((await verify(signHs256({ ...claims, aud: 'authenticated' }, 'segredo'))).sub, claims.sub);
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

describe('limite por IP', () => {
  it('ignora X-Forwarded-For sem proxy confiável (não dá para burlar o limite trocando o cabeçalho)', async () => {
    const { createHandler } = await import('../src/http/router');
    const { createServer } = await import('node:http');
    const handler = createHandler({
      routes: [{ method: 'GET', path: '/ping', auth: false, handler: async () => ({ ok: true }) }],
      authenticate: async () => null, corsOrigins: [], rateLimitPerMin: 3, log: () => {},
    });
    const server = createServer((req, res) => void handler(req, res));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const { port } = server.address() as import('node:net').AddressInfo;
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await fetch(`http://127.0.0.1:${port}/ping`, { headers: { 'x-forwarded-for': `10.0.0.${i}` } })).status);
    server.close();
    assert.deepEqual(codes, [200, 200, 200, 429, 429]);
  });
});
