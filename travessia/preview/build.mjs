/**
 * Gera a PRÉVIA WEB do app (um único HTML) sem depender do Metro/Expo:
 * - lê as rotas de apps/app/app (mesmo código do app);
 * - troca módulos nativos por shims (preview/shims);
 * - empacota com esbuild e embute o JavaScript no HTML.
 * Uso: node preview/build.mjs  →  preview/dist/index.html
 */
import { build } from 'esbuild';
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const appDir = join(root, 'apps/app/app');
const genDir = join(here, '.generated');
const outDir = join(here, 'dist');
const shims = join(here, 'shims');

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : name.endsWith('.tsx') ? [full] : [];
  });
}

const files = walk(appDir).sort();
mkdirSync(genDir, { recursive: true });
const imports = files.map((f, i) => `import * as m${i} from ${JSON.stringify(relative(genDir, f).replace(/\\/g, '/').replace(/\.tsx$/, ''))};`);
const entries = files.map((f, i) => `  { file: ${JSON.stringify(relative(appDir, f).replace(/\\/g, '/'))}, module: m${i} },`);
writeFileSync(
  join(genDir, 'routes.ts'),
  `// Gerado por preview/build.mjs\n${imports.join('\n')}\n\nexport const routes = [\n${entries.join('\n')}\n];\n`,
);

const result = await build({
  entryPoints: [join(here, 'entry.tsx')],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  jsx: 'automatic',
  minify: true,
  legalComments: 'none',
  define: {
    'process.env.NODE_ENV': '"production"',
    'process.env.EXPO_PUBLIC_DATA_MODE': '"demo"',
    'process.env.EXPO_PUBLIC_API_URL': 'undefined',
    'process.env.EXPO_PUBLIC_SUPABASE_URL': 'undefined',
    'process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY': 'undefined',
  },
  alias: {
    'react-native': join(shims, 'react-native.tsx'),
    'react-native-svg': join(shims, 'react-native-svg.tsx'),
    'expo-router': join(shims, 'expo-router.tsx'),
    'react-native-safe-area-context': join(shims, 'misc.tsx'),
    'expo-status-bar': join(shims, 'misc.tsx'),
    'expo-font': join(shims, 'misc.tsx'),
    'expo-clipboard': join(shims, 'misc.tsx'),
    '@expo-google-fonts/plus-jakarta-sans': join(shims, 'misc.tsx'),
    '@react-native-async-storage/async-storage': join(shims, 'misc.tsx'),
    'expo-secure-store': join(shims, 'misc.tsx'),
    'expo-local-authentication': join(shims, 'misc.tsx'),
  },
  nodePaths: [join(root, 'node_modules')],
  tsconfigRaw: '{}',
  logLevel: 'warning',
});

const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
// Estilos da moldura: coluna de app no celular, "aparelho" centralizado no desktop. Tema claro, como o app nativo.
const frameCss = `
:root{--page:#EEF2F7;--app:#FFFFFF;--ink:#0E1A2B}
html{box-sizing:border-box;height:100%}
body{height:100%;margin:0;background:var(--page);color:var(--ink);font-family:"Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
#root{height:100%;display:flex;flex-direction:column;background:var(--app)}
@media (min-width:720px){
  body{display:flex;align-items:center;justify-content:center}
  #root{width:430px;height:min(920px,calc(100% - 32px));border-radius:28px;box-shadow:0 24px 60px rgba(14,26,43,.16),0 0 0 1px rgba(14,26,43,.06);overflow:hidden;position:relative;transform:translateZ(0)}
}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;
const head = `<title>Travessia</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>${frameCss}</style>`;
const bodyHtml = `<div id="root"></div>
<script>${js}</script>`;

// Página completa (abrir localmente) e fragmento para publicar como artifact (o host envolve com doctype/head/body).
const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${head}
</head>
<body>
${bodyHtml}
</body>
</html>
`;
const fragment = `${head}\n${bodyHtml}\n`;
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'index.html'), html);
writeFileSync(join(outDir, 'artifact.html'), fragment);
console.log(`prévia gerada: ${relative(root, join(outDir, 'index.html'))} (${(html.length / 1024).toFixed(0)} KB, ${files.length} rotas)`);
