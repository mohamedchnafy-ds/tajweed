import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// https://vitejs.dev/config/
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/tajweed/' : '/',
  worker: { format: 'es' },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Tajwīd Excellence - Maîtrise de la Récitation',
        short_name: 'Tajwīd',
        description: 'Application moderne et épurée pour apprendre et perfectionner le Tajwīd (Hafs an Asim)',
        theme_color: '#24366f',
        background_color: '#f7f7f5',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          {
            src: 'favicon.svg',
            sizes: '192x192 512x512',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // L'écoute mot à mot pèse environ 40 Mo : gardée après le premier usage, jamais téléchargée d'avance.
        runtimeCaching: [{
          urlPattern: /\.(?:onnx|wasm)$/,
          handler: 'CacheFirst',
          options: { cacheName: 'ecoute-mot-a-mot', expiration: { maxEntries: 4 }, cacheableResponse: { statuses: [200] } }
        }]
      }
    })
  ],
}));
