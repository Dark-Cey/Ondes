import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'Ondes — Messagerie sans internet',
          short_name: 'Ondes',
          description:
            'Messagerie hors ligne par capsule QR optique, P2P local WebRTC et file d’attente différée.',
          theme_color: '#0F766E',
          background_color: '#F8FAFC',
          display: 'standalone',
          display_override: ['standalone'],
          orientation: 'any',
          start_url: '/',
          scope: '/',
          dir: 'ltr',
          lang: 'fr',
          prefer_related_applications: false,
          categories: ['social', 'communication'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          screenshots: [
            {
              src: '/screenshot-desktop.jpg',
              sizes: '1376x768',
              type: 'image/jpeg',
              form_factor: 'wide',
              label:
                'Ondes sur ordinateur — Discussions, vocaux, QR optique et messages éphémères',
            },
            {
              src: '/screenshot-mobile.jpg',
              sizes: '768x1376',
              type: 'image/jpeg',
              form_factor: 'narrow',
              label:
                'Ondes sur mobile — Messagerie hors ligne, capsules QR et discussions sécurisées',
            },
          ],
          shortcuts: [
            {
              name: 'Discussions',
              short_name: 'Chats',
              description: 'Ouvrir vos discussions et messages hors ligne',
              url: '/',
              icons: [
                {
                  src: '/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                },
              ],
            },
            {
              name: 'Espace Rencontre',
              short_name: 'Rencontre',
              description: 'Rechercher un utilisateur Ondes par nom ou code OND',
              url: '/?tab=rencontre',
              icons: [
                {
                  src: '/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                },
              ],
            },
          ],
          launch_handler: {
            client_mode: 'navigate-existing',
          },
          edge_side_panel: {
            preferred_width: 400,
          },
        } as Record<string, unknown>,
        injectManifest: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: [
            '**/assets/aistudio/**',
            'assets/aistudio/**',
            'favicon.ico',
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const distAiStudioAttachments = path.resolve(
            distDir,
            'assets/aistudio'
          );
          if (fs.existsSync(distAiStudioAttachments)) {
            fs.rmSync(distAiStudioAttachments, {recursive: true, force: true});
          }
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      sourcemap: false,
      minify: 'esbuild' as const,
    },
    esbuild: {
      drop: ['debugger'] as ('console' | 'debugger')[],
      legalComments: 'none' as const,
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
