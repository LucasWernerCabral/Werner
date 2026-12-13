/**
 * Empacota a prévia como PWA instalável ("Adicionar à tela de início" no iPhone e no Android).
 * Entrada: preview/dist/index.html (gerado por build.mjs) + preview/pwa (ícones e fonte).
 * Saída:   preview/dist/pwa/ (pasta pronta para hospedar) e preview/dist/travessia-pwa.zip.
 * Uso:     node preview/build.mjs && node preview/pwa.mjs
 *
 * Para publicar: arraste a pasta preview/dist/pwa para https://app.netlify.com/drop
 * (com conta, para o site não expirar) ou use Cloudflare Pages / GitHub Pages. É preciso HTTPS.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const src = join(here, 'dist/index.html');
const assets = join(here, 'pwa');
const out = join(here, 'dist/pwa');

if (!existsSync(src)) throw new Error('Rode antes: node preview/build.mjs');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'icons'), { recursive: true });
mkdirSync(join(out, 'fonts'), { recursive: true });

for (const name of readdirSync(assets)) {
  if (name.endsWith('.png')) copyFileSync(join(assets, name), join(out, 'icons', name));
}
for (const name of ['PlusJakartaSans.ttf', 'OFL.txt']) copyFileSync(join(assets, 'fonts', name), join(out, 'fonts', name));

const THEME = '#FFFFFF';
const manifest = {
  name: 'Travessia — prévia',
  short_name: 'Travessia',
  description: 'Prévia de teste do Travessia: monte, compare e simule seu intercâmbio. Dados fictícios, nenhum valor é cobrado.',
  lang: 'pt-BR',
  dir: 'ltr',
  id: './',
  start_url: './',
  scope: './',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#FFFFFF',
  theme_color: THEME,
  categories: ['travel', 'education', 'finance'],
  icons: [
    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
writeFileSync(join(out, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));

let html = readFileSync(src, 'utf8');
// Fonte local (funciona offline depois de instalado) no lugar do Google Fonts.
html = html.replace(/<link rel="preconnect"[^>]*>\n?/g, '').replace(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>\n?/g, '');
const pwaHead = `<meta name="theme-color" content="${THEME}">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="Travessia">
<meta name="format-detection" content="telephone=no">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" type="image/png" sizes="32x32" href="icons/favicon-32.png">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<style>
@font-face{font-family:"Plus Jakarta Sans";src:url("fonts/PlusJakartaSans.ttf") format("truetype");font-weight:200 800;font-style:normal;font-display:swap}
@media (display-mode: standalone){html,body{overscroll-behavior:none}}
</style>`;
html = html.replace('<title>Travessia</title>', `<title>Travessia</title>\n${pwaHead}`);

const files = ['./', 'index.html', 'manifest.webmanifest', 'fonts/PlusJakartaSans.ttf', ...readdirSync(join(out, 'icons')).map((n) => `icons/${n}`)];
const version = createHash('sha256').update(html).digest('hex').slice(0, 10);
const sw = `// Service worker da prévia Travessia (${version}). Guarda o app para abrir sem internet.
const CACHE = 'travessia-${version}';
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // Página: tenta a rede (pega atualizações) e cai para a cópia guardada.
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put('index.html', copy));
      return res;
    }).catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});
`;
writeFileSync(join(out, 'sw.js'), sw);

const register = `<script>
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
}
</script>`;
html = html.replace('</body>', `${register}\n</body>`);
writeFileSync(join(out, 'index.html'), html);

// Netlify: o service worker e o manifesto nunca ficam presos em cache.
writeFileSync(join(out, '_headers'), `/sw.js\n  Cache-Control: no-cache\n/manifest.webmanifest\n  Cache-Control: no-cache\n`);

const zip = join(here, 'dist/travessia-pwa.zip');
rmSync(zip, { force: true });
execFileSync('zip', ['-qr', zip, '.'], { cwd: out });
console.log(`PWA gerada: ${relative(root, out)} (${files.length} arquivos em cache) e ${relative(root, zip)}`);
