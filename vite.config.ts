/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ command, mode }) => {
  // A production build without Supabase settings silently produces an app with no sign-in or sync.
  // Fail loudly instead (set ALLOW_LOCAL_ONLY=1 to build a this-device-only app on purpose).
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
  if (command === 'build' && mode === 'production' && !env.ALLOW_LOCAL_ONLY) {
    const missing = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'].filter((k) => !env[k]);
    if (missing.length) {
      throw new Error(`Missing ${missing.join(' and ')}. On Cloudflare, add them under Settings → Build → Build variables and secrets, then redeploy.`);
    }
  }
  return {
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Planner',
        short_name: 'Planner',
        description: 'To-dos, time blocking, focus hours and time tracking.',
        theme_color: '#121212',
        background_color: '#121212',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        // Push notifications and taps on them (public/push-handler.js).
        importScripts: ['push-handler.js'],
      },
    }),
  ],
  test: {
    environment: 'node',
  },
};
});
