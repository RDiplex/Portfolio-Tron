import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build:single` regroupe tout le site dans un seul fichier HTML (aperçu partageable).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    mode === 'single'
      ? viteSingleFile()
      : // La description réservée à l'aperçu n'a rien à faire en ligne.
        { name: 'sans-apercu', transformIndexHtml: (html) => html.replace(/\s*<meta name="claude:search"[^>]*>/, '') },
  ],
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 900,
  },
}));
