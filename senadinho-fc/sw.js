/* Senadinho FC: guarda o portal no aparelho para abrir sem sinal */
const VERSAO = 'sfc-4d461f1be8';
const BASE = ['./', './index.html', './app.js', './app.css', './dados.json', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './favicon.png'];
const EXTRA = ["https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js", "https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700&family=Big+Shoulders+Display:wght@700;800;900&family=IBM+Plex+Mono:wght@500&display=swap"];
self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(VERSAO).then(async (c) => {
    await c.addAll(BASE);
    for (const u of EXTRA) { try { await c.add(new Request(u, { mode: 'no-cors' })); } catch (e) { /* pega depois */ } }
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (ev) => {
  ev.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('sfc-') && k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/* página, código e dados: tenta a rede primeiro (até 4 s) e cai no que está guardado */
const PRIMEIRO_REDE = /\/(index\.html|app\.js|app\.css|dados\.json)?$/;
async function redePrimeiro(req) {
  const c = await caches.open(VERSAO);
  try {
    const r = await Promise.race([fetch(req), new Promise((_, n) => setTimeout(() => n(new Error('lento')), 4000))]);
    if (r && r.ok) c.put(req, r.clone());
    return r;
  } catch (e) {
    return (await c.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? c.match('./index.html') : Response.error());
  }
}
/* bibliotecas, fontes, ícones e arquivos: usa o guardado e atualiza por trás */
async function guardadoPrimeiro(req) {
  const c = await caches.open(VERSAO);
  const g = await c.match(req);
  const rede = fetch(req).then((r) => { if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; }).catch(() => null);
  return g || (await rede) || Response.error();
}
self.addEventListener('fetch', (ev) => {
  const req = ev.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  const mesmo = u.origin === self.location.origin;
  if (mesmo && (req.mode === 'navigate' || PRIMEIRO_REDE.test(u.pathname))) { ev.respondWith(redePrimeiro(req)); return; }
  if (mesmo || /^(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(u.hostname)) ev.respondWith(guardadoPrimeiro(req));
});
