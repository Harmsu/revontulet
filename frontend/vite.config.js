import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Harmsun Revontulet',
        short_name: 'Revontulet',
        description: 'Avaruussää, pilvisyys ja revontulipäiväkirja',
        lang: 'fi',
        start_url: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0A0F2C',
        theme_color: '#0A0F2C',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});
