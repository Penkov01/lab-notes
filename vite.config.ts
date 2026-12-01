import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { bg } from './src/i18n/bg.ts';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig(({ command, isPreview }) => {
  // GitHub Pages serves the app from https://<user>.github.io/lab-notes/ (the build and
  // `vite preview` use that path; the dev server stays at the root).
  const base = command === 'build' || isPreview ? (process.env.BASE_PATH ?? '/lab-notes/') : '/';

  return {
    base,
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __APP_BUILD__: JSON.stringify((process.env.BUILD_ID ?? 'local').slice(0, 7)),
    },
    plugins: [
      react(),
      VitePWA({
        // Ask before activating a new version ("Има нова версия - Обнови").
        registerType: 'prompt',
        // Registered from React (src/components/PwaStatus.tsx).
        injectRegister: false,
        includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
        manifest: {
          id: base,
          name: bg.app.title,
          short_name: bg.pwa.shortName,
          description: bg.pwa.description,
          lang: 'bg',
          dir: 'ltr',
          start_url: base,
          scope: base,
          display: 'standalone',
          background_color: '#f5f6f8',
          theme_color: '#ffffff',
          categories: ['productivity', 'medical'],
          icons: [
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // Everything needed to work offline, including the editor, pdf.js, its worker,
          // fonts and wasm decoders. CJK character maps are cached on first use instead.
          globPatterns: ['**/*.{js,mjs,css,html,svg,png,webmanifest,wasm,ttf,pfb,icc}'],
          globIgnores: ['pdfjs/cmaps/**'],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          navigateFallback: 'index.html',
          // Real pages, not the app shell.
          navigateFallbackDenylist: [/privacy\.html$/],
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.pathname.includes('/pdfjs/cmaps/'),
              handler: 'CacheFirst',
              options: { cacheName: 'pdfjs-cmaps', expiration: { maxEntries: 200 } },
            },
          ],
        },
      }),
    ],
    build: {
      target: 'es2022',
      // The editor (TipTap) and pdf.js are lazy chunks; keep the warning threshold realistic.
      chunkSizeWarningLimit: 700,
    },
    server: {
      port: 5173,
      strictPort: true,
    },
    preview: {
      port: 4173,
      strictPort: true,
    },
  };
});
