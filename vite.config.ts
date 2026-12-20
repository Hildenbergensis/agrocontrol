import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png'],
      manifest: {
        name: 'AgroControl ERP',
        short_name: 'AgroControl',
        description:
          'ERP Rural Familiar para gestão agrícola, pecuária, estoque, cotações e financeiro com suporte offline no campo.',
        theme_color: '#15803d',
        background_color: '#f8fafc',
        display: 'standalone',
        orientation: 'portrait-primary',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [
          /^\/api\//,
          /\/rest\/v1\//,
          /\/auth\/v1\//,
          /\/functions\/v1\//,
          /\/storage\/v1\//,
        ],
        // Regras de segurança: NUNCA cachear endpoints privados ou de auth do Supabase.
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.includes('/rest/v1') ||
              url.pathname.includes('/auth/v1') ||
              url.pathname.includes('/functions/v1') ||
              url.pathname.includes('/storage/v1'),
            handler: 'NetworkOnly',
          },
          {
            urlPattern: ({ url }) =>
              url.hostname.includes('server.arcgisonline.com') ||
              url.hostname.includes('tile.openstreetmap.org') ||
              url.hostname.includes('tile.opentopomap.org'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'agrocontrol-map-tiles',
              expiration: {
                maxEntries: 250,
                maxAgeSeconds: 7 * 24 * 60 * 60,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: ({ url }) =>
              url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'agrocontrol-fonts',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 30 * 24 * 60 * 60,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  server: {
    proxy: {
      '/api/sicar-wfs': {
        target: 'https://geoserver.car.gov.br',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/sicar-wfs/, '/geoserver/sicar/wfs'),
      },
    },
  },
  build: {
    target: 'es2020',
    sourcemap: false,
  },
});
