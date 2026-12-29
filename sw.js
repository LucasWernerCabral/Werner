/* Guarda o painel e os apps para abrir sem internet. Troque VERSAO quando quiser forçar a atualização. */
const VERSAO = 'painel-2026-12-28-hospedagens';
const ESSENCIAIS = ['./', 'index.html', 'projetos.js', 'excluir.js', 'nuvem.js', 'manifest.webmanifest', 'risco/', 'risco/manifest.webmanifest', 'beach-house/', 'beach-house/controle/', 'cardapio/',
  'icons/painel-64.png', 'icons/painel-180.png', 'icons/painel-192.png', 'icons/risco-64.png', 'icons/risco-180.png', 'icons/risco-192.png'];
const EXTERNOS = /^(cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)$/;
ESSENCIAIS.push('travessia/', 'travessia/manifest.webmanifest', 'travessia/icons/icon-192.png', 'travessia/icons/apple-touch-icon.png', 'travessia/fonts/PlusJakartaSans.ttf');
ESSENCIAIS.push('passagens-aereas/', 'passagens-aereas/app/', 'passagens-aereas/demo/');
ESSENCIAIS.push('werner-invest/demo/');
self.addEventListener('install', e => {
  /* cada página é guardada por conta própria: se uma for excluída do site, as outras continuam sendo guardadas */
  e.waitUntil(caches.open(VERSAO).then(c => Promise.all(ESSENCIAIS.map(u => c.add(u).catch(() => { })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const proprio = u.origin === self.location.origin, externo = EXTERNOS.test(u.hostname);
  if (!proprio && !externo) return;
  const guardar = res => { if (res && (res.ok || res.type === 'opaque')) { const cp = res.clone(); caches.open(VERSAO).then(c => c.put(r, cp)); } return res; };
  if (proprio && (r.mode === 'navigate' || /(\.html|\.js|\.json|\.webmanifest|\/)$/.test(u.pathname))) {
    /* páginas e listas: internet primeiro, para pegar a versão nova; sem internet, a guardada */
    e.respondWith(fetch(r).then(guardar).catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || caches.match('./'))));
    return;
  }
  /* bibliotecas, fontes e ícones: a guardada primeiro */
  e.respondWith(caches.match(r).then(m => m || fetch(r).then(guardar)));
});
