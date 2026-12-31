/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const BASE = '/SS-External/';

export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    !process.env.VITEST &&
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['icons/apple-touch-icon.png', 'icons/icon.svg'],
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2}'],
          // body tracking for the evaluation beta: fetched and kept only when that section is used
          globIgnores: ['**/vision_wasm*'],
          navigateFallback: `${BASE}index.html`,
        },
        manifest: {
          name: '10-Minute Strength',
          short_name: 'Strength',
          description: 'A guided 10-minute strength workout every day, for a bench and two dumbbells.',
          start_url: BASE,
          scope: BASE,
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#edf0ee',
          theme_color: '#f2c230',
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
      }),
  ],
  test: {
    alias: { 'virtual:pwa-register': new URL('./tests/mocks/pwa-register.ts', import.meta.url).pathname },
    environment: 'jsdom',
    globals: true,
    setupFiles: ['tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
