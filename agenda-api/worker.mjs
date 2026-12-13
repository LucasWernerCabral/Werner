import { Buffer } from 'node:buffer';
import { randomBytes, createHash, createCipheriv, createDecipheriv, timingSafeEqual } from 'node:crypto';
import { createProviders } from './providers.mjs';

const origin = 'https://lucaswernercabral.github.io';
const hub = origin + '/Werner/';
const slots = ['lucas-google', 'lucas-microsoft', 'amanda-google', 'amanda-microsoft'];
const random = () => randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('base64url');
function encrypt(value, key, slot) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(slot));
  return Buffer.concat([iv, cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()]).toString('base64');
}

function decrypt(value, key, slot) {
  const bytes = Buffer.from(value, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(slot));
  cipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString('utf8');
}

async function authorize(request, config, env) {
  const match = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(request.headers.get('Authorization') || '');
  if (!match || match[1].length > 8192) return false;
  const token = match[1];
  let claims;
  try {
    claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  } catch {
    return false;
  }
  if (claims.aud !== env.FIREBASE_PROJECT_ID ||
      claims.iss !== 'https://securetoken.google.com/' + env.FIREBASE_PROJECT_ID ||
      claims.sub !== config.ownerUid || claims.email_verified !== true ||
      !Number.isFinite(claims.auth_time)) return false;

  // The claims above are only a prefilter. Firebase validates the original signed token.
  const endpoint = new URL('https://identitytoolkit.googleapis.com/v1/accounts:lookup');
  endpoint.searchParams.set('key', env.FIREBASE_WEB_API_KEY);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: token }),
    redirect: 'error',
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) return false;
  const { users } = await response.json();
  const user = users?.[0];
  return user?.localId === config.ownerUid && user.emailVerified === true &&
    user.disabled !== true && Number(user.validSince || 0) <= claims.auth_time;
}

const beachTypes = { hospedagem: 'Hospedagem', bloqueio: 'Bloqueio', pre_reserva: 'Pré-reserva' };

function validDay(value) {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

async function receiveBooking(request, config, sql, respond) {
  const provided = request.headers.get('Authorization');
  if (!/^[\w-]{43,}$/.test(config.beachKey || '') || !provided ||
      !timingSafeEqual(Buffer.from(hash(provided)), Buffer.from(hash('Bearer ' + config.beachKey)))) return respond(403);
  const { id, start, end, type, removed, revision } = await request.json();
  if (typeof id !== 'string' || !id || id.length > 200 || !Number.isSafeInteger(revision) || revision < 0 ||
      (removed !== true && (!Object.hasOwn(beachTypes, type) || !validDay(start) || !validDay(end) || end <= start))) {
    return respond(400);
  }
  const canceled = removed === true;
  await sql(
    'INSERT INTO beach (id, revision, start, end, title) VALUES (?, ?, ?, ?, ?) ' +
    'ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, start=excluded.start, end=excluded.end, title=excluded.title ' +
    'WHERE excluded.revision > beach.revision',
    hash(id), revision, canceled ? null : start, canceled ? null : end,
    canceled ? null : 'Beach House · ' + beachTypes[type]
  ).run();
  return respond(204);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const route = url.pathname;
    const cors = route !== '/callback' && route !== '/beach';
    const headers = new Headers({
      'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex'
    });
    const respond = (status, data) => {
      const response = new Headers(headers);
      if (data !== undefined) response.set('Content-Type', 'application/json');
      return new Response(data === undefined ? null : JSON.stringify(data), { status, headers: response });
    };
    const back = result => new Response(null, {
      status: 303, headers: { ...Object.fromEntries(headers), Location: hub + '?agenda=' + result + '#/configuracoes' }
    });
    if (cors) {
      if (request.headers.get('Origin') !== origin) return respond(403);
      headers.set('Access-Control-Allow-Origin', origin);
      headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
      headers.set('Vary', 'Origin');
      if (request.method === 'OPTIONS') return respond(204);
    }
    if (request.method !== (route === '/callback' ? 'GET' : 'POST')) return respond(405);
    const sql = (query, ...values) => env.AGENDA.prepare(query).bind(...values);

    try {
      const config = JSON.parse(env.WERNER_AGENDA_CONFIG);
      if (route === '/beach') return await receiveBooking(request, config, sql, respond);

      const key = Buffer.from(config.encryptionKey, 'base64');
      const redirect = env.WERNER_AGENDA_ENDPOINT.replace(/\/$/, '') + '/callback';
      const providers = createProviders(config, redirect);
      if (key.length !== 32 || !config.ownerUid) throw new Error('configuration');
      const provider = slot => providers[slot.split('-')[1]];

      if (route === '/callback') {
        const state = url.searchParams.get('state');
        const code = url.searchParams.get('code');
        if (!state || !/^[\w-]{43}$/.test(state)) return back('falhou');
        const pending = await sql('DELETE FROM oauth_state WHERE id=? RETURNING slot, verifier, version, expires', hash(state)).first();
        if (!pending || pending.expires <= Date.now() || !code || url.searchParams.has('error')) return back('falhou');
        const { slot } = pending;
        const api = provider(slot);
        const tokens = await api.exchange(code, pending.verifier);
        const identities = await api.identities(tokens.access_token);
        if (!identities.includes(config.accounts[slot].toLowerCase()) || !tokens.refresh_token) return back('conta');
        const updated = await sql(
          'UPDATE grant_store SET version=?, token=? WHERE slot=? AND version=?',
          random(), encrypt(tokens.refresh_token, key, slot), slot, pending.version
        ).run();
        return back(updated.meta.changes === 1 ? 'conectada' : 'falhou');
      }

      if (!await authorize(request, config, env)) return respond(403);
      const body = await request.json().catch(() => null);
      const slot = body?.slot;
      if (route === '/connect' || route === '/disconnect') {
        if (!slots.includes(slot) || !config.accounts?.[slot]) return respond(400);
        if (route === '/disconnect') {
          await sql('UPDATE grant_store SET version=?, token=NULL WHERE slot=?', random(), slot).run();
          return respond(204);
        }
        const state = random(), verifier = random(), now = Date.now();
        await env.AGENDA.batch([
          sql('DELETE FROM oauth_state WHERE expires<=?', now),
          sql('INSERT INTO oauth_state (id, slot, verifier, expires, version) ' +
            'SELECT ?, slot, ?, ?, version FROM grant_store WHERE slot=?', hash(state), verifier, now + 600_000, slot)
        ]);
        return respond(200, { url: provider(slot).authorization(state, hash(verifier), config.accounts[slot]) });
      }
      if (route !== '/events') return respond(404);
      const { from, to } = body || {};
      const parse = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ? Date.parse(value) : NaN;
      const span = parse(to) - parse(from);
      if (!(span > 0 && span <= 125 * 86_400_000)) return respond(400);

      const { results: savedGrants } = await sql('SELECT slot, version, token FROM grant_store').all();
      const results = await Promise.all(savedGrants.map(async saved => {
        const { slot } = saved;
        try {
          if (!saved.token) return { slot, status: 'desconectada', events: [] };
          const api = provider(slot);
          const refresh = decrypt(saved.token, key, slot);
          const tokens = await api.refresh(refresh);
          if (tokens.refresh_token && tokens.refresh_token !== refresh) {
            await sql('UPDATE grant_store SET token=? WHERE slot=? AND version=? AND token=?',
              encrypt(tokens.refresh_token, key, slot), slot, saved.version, saved.token).run();
          }
          const events = await api.events(tokens.access_token, from, to);
          return { slot, status: 'conectada', events };
        } catch (error) {
          return { slot, status: error.code === 'invalid_grant' ? 'reconectar' : 'indisponível', events: [] };
        }
      }));
      const { results: currentGrants } = await sql('SELECT slot, version FROM grant_store').all();
      const current = new Map(currentGrants.map(grant => [grant.slot, grant.version]));
      const previous = new Map(savedGrants.map(grant => [grant.slot, grant.version]));
      const stableResults = results.map(result => current.get(result.slot) === previous.get(result.slot) ?
        result : { slot: result.slot, status: 'atualizando', events: [] });

      try {
        if (config.beachKey) {
          const earliest = new Date(Date.parse(from) - 86_400_000).toISOString().slice(0, 10);
          const { results: bookings } = await sql('SELECT start, end, title FROM beach WHERE end>=? AND start<=?',
            earliest, to.slice(0, 10)).all();
          stableResults.push({ slot: 'beach', status: 'conectada', events: bookings.map(booking => ({ ...booking, allDay: true })) });
        } else stableResults.push({ slot: 'beach', status: 'desconectada', events: [] });
      } catch {
        stableResults.push({ slot: 'beach', status: 'indisponível', events: [] });
      }
      return respond(200, { results: stableResults });
    } catch {
      if (route === '/callback') return back('falhou');
      return respond(503, { error: 'agenda_indisponivel' });
    }
  }
};
