const { randomBytes, createHash, createCipheriv, createDecipheriv, timingSafeEqual } = require('node:crypto');
const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret, defineString } = require('firebase-functions/params');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { createProviders } = require('./providers');

initializeApp();
const db = getFirestore();
const settings = defineSecret('WERNER_AGENDA_CONFIG');
const endpoint = defineString('WERNER_AGENDA_ENDPOINT');
const origin = 'https://lucaswernercabral.github.io';
const hub = origin + '/Werner/';
const slots = ['lucas-google', 'lucas-microsoft', 'amanda-google', 'amanda-microsoft'];
const random = () => randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('base64url');
const grants = db.collection('wernerAgendaGrants');
const beach = db.collection('wernerAgendaBeach');
const states = db.collection('wernerAgendaOAuth');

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

async function authorize(req, config) {
  const match = /^Bearer (\S+)$/.exec(req.get('authorization') || '');
  if (!match) return false;
  const claims = await getAuth().verifyIdToken(match[1], true).catch(() => null);
  return claims?.email_verified === true && claims.uid === config.ownerUid;
}

exports.wernerAgenda = onRequest({
  region: 'southamerica-east1', secrets: [settings], timeoutSeconds: 60
}, async (req, res) => {
  res.set({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' });
  const route = req.path;
  if (route === '/beach') {
    if (req.method !== 'POST') return res.sendStatus(405);
    try {
      const config = JSON.parse(settings.value());
      const provided = req.get('authorization');
      if (!/^[\w-]{43,}$/.test(config.beachKey || '') || !provided ||
          !timingSafeEqual(Buffer.from(hash(provided)), Buffer.from(hash('Bearer ' + config.beachKey)))) return res.sendStatus(403);
      const { id, start, end, type, removed, revision } = req.body || {};
      const types = { hospedagem: 'Hospedagem', bloqueio: 'Bloqueio', pre_reserva: 'Pré-reserva' };
      const day = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
        Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
      if (typeof id !== 'string' || !id || id.length > 200 || !Number.isSafeInteger(revision) || revision < 0 ||
          (removed !== true && (!Object.hasOwn(types, type) || !day(start) || !day(end) || end <= start))) return res.sendStatus(400);
      await db.runTransaction(async tx => {
        const ref = beach.doc(hash(id));
        const snapshot = await tx.get(ref);
        if ((snapshot.get('revision') ?? -1) >= revision) return;
        tx.set(ref, removed === true ? { revision, removed: true } :
          { revision, removed: false, start, end, title: 'Beach House · ' + types[type], allDay: true });
      });
      return res.sendStatus(204);
    } catch {
      return res.sendStatus(503);
    }
  }
  if (route !== '/callback') {
    if (req.get('Origin') !== origin) return res.sendStatus(403);
    res.set({ 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' });
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    if (req.method !== 'POST') return res.sendStatus(405);
  } else if (req.method !== 'GET') return res.sendStatus(405);

  try {
    const config = JSON.parse(settings.value());
    const key = Buffer.from(config.encryptionKey, 'base64');
    const redirect = endpoint.value().replace(/\/$/, '') + '/callback';
    const providers = createProviders(config, redirect);
    if (key.length !== 32 || !config.ownerUid) throw new Error('configuration');
    const provider = slot => providers[slot.split('-')[1]];

    if (route === '/callback') {
      const back = result => res.redirect(303, hub + '?agenda=' + result + '#/configuracoes');
      const { state, code } = req.query;
      if (typeof state !== 'string' || !/^[\w-]{43}$/.test(state)) return back('falhou');
      const ref = states.doc(hash(state));
      const pending = await db.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        if (snapshot.exists) tx.delete(ref);
        return snapshot.data();
      });
      if (!pending || pending.until.toMillis() <= Date.now() ||
          pending.owner !== config.ownerUid || !slots.includes(pending.slot) ||
          typeof code !== 'string' || req.query.error) return back('falhou');

      const slot = pending.slot;
      const api = provider(slot);
      const tokens = await api.exchange(code, pending.verifier);
      const identities = await api.identities(tokens.access_token);
      if (!identities.includes(config.accounts[slot].toLowerCase()) || !tokens.refresh_token) return back('conta');
      await db.runTransaction(async tx => {
        const ref = grants.doc(slot);
        const current = await tx.get(ref);
        if ((current.get('version') ?? null) !== pending.version) throw new Error('expired connection');
        tx.set(ref, { version: random(), token: encrypt(tokens.refresh_token, key, slot) });
      });
      return back('conectada');
    }

    if (!await authorize(req, config)) return res.sendStatus(403);
    const slot = req.body?.slot;
    if (route === '/connect' || route === '/disconnect') {
      if (!slots.includes(slot) || !config.accounts?.[slot]) return res.sendStatus(400);
      const grant = grants.doc(slot);
      if (route === '/disconnect') {
        await grant.set({ version: random() });
        return res.sendStatus(204);
      }
      const state = random(), verifier = random();
      const version = (await grant.get()).get('version') ?? null;
      await states.doc(hash(state)).create({
        slot, owner: config.ownerUid, verifier, version,
        until: Timestamp.fromMillis(Date.now() + 10 * 60_000)
      });
      return res.json({ url: provider(slot).authorization(state, hash(verifier), config.accounts[slot]) });
    }
    if (route !== '/events') return res.sendStatus(404);

    const { from, to } = req.body || {};
    const parse = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ? Date.parse(value) : NaN;
    const span = parse(to) - parse(from);
    if (!(span > 0 && span <= 125 * 86_400_000)) return res.sendStatus(400);
    const results = await Promise.all(slots.map(async slot => {
      const ref = grants.doc(slot);
      try {
        const saved = (await ref.get()).data();
        if (!saved?.token) return { slot, status: 'desconectada', events: [] };
        const api = provider(slot);
        const refresh = decrypt(saved.token, key, slot);
        const tokens = await api.refresh(refresh);
        if (tokens.refresh_token && tokens.refresh_token !== refresh) {
          await db.runTransaction(async tx => {
            const snapshot = await tx.get(ref);
            if (snapshot.get('version') === saved.version && snapshot.get('token') === saved.token) {
              tx.update(ref, { token: encrypt(tokens.refresh_token, key, slot) });
            }
          });
        }
        const events = await api.events(tokens.access_token, from, to);
        if ((await ref.get()).get('version') !== saved.version) return { slot, status: 'atualizando', events: [] };
        return { slot, status: 'conectada', events };
      } catch (error) {
        return { slot, status: error.code === 'invalid_grant' ? 'reconectar' : 'indisponível', events: [] };
      }
    }));
    try {
      if (config.beachKey) {
        const snapshot = await beach.where('end', '>=', new Date(Date.parse(from) - 86_400_000).toISOString().slice(0, 10)).get();
        const events = snapshot.docs.map(doc => doc.data()).filter(e => e.start <= to.slice(0, 10))
          .map(({ title, start, end, allDay }) => ({ title, start, end, allDay }));
        results.push({ slot: 'beach', status: 'conectada', events });
      } else results.push({ slot: 'beach', status: 'desconectada', events: [] });
    } catch {
      results.push({ slot: 'beach', status: 'indisponível', events: [] });
    }
    return res.json({ results });
  } catch {
    if (route === '/callback') return res.redirect(303, hub + '?agenda=falhou#/configuracoes');
    return res.status(503).json({ error: 'agenda_indisponivel' });
  }
});
