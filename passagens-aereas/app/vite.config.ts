import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Modos de build:
//  - padrão (npm run build): app em arquivos separados, para hospedar (Vercel, servidor) com Supabase ou demonstração;
//  - previa (npm run previa): um HTML único em modo demonstração, para o painel do GitHub Pages (público);
//  - privada (npm run previa:privada): igual à prévia, com os contatos de .env.privada.local, para a versão no Claude;
//  - app (npm run app): um HTML único ligado ao Supabase (login de verdade), para o GitHub Pages.
export default defineConfig(({ mode }) => {
  const arquivoUnico = mode === 'previa' || mode === 'privada' || mode === 'app';
  return {
    base: './',
    plugins: [react(), ...(arquivoUnico ? [viteSingleFile()] : [])],
    build: { outDir: arquivoUnico ? `dist-${mode}` : 'dist', emptyOutDir: true },
    server: { fs: { allow: ['..'] } },
    test: { environment: 'jsdom' },
  };
});
