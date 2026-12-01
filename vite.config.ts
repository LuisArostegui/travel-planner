import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { VitePWA } from 'vite-plugin-pwa'
import { configDefaults, defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      // crossorigin="use-credentials": Cloudflare Access only serves the manifest with its cookie.
      useCredentials: true,
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon-180.png'],
      manifest: {
        name: 'Travel Planner',
        short_name: 'Viajes',
        description: 'Organiza cada viaje día a día, como una ruta.',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#EEF2F0',
        theme_color: '#14213D',
        icons: [
          { src: '/icons/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/pwa-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/pwa-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        navigateFallback: '/index.html',
        // Always from the network (TP-18): /sign-in, so Cloudflare Access can ask to sign in, and
        // Cloudflare's own /cdn-cgi/ paths, where Access completes the sign-in and sets its cookie.
        navigateFallbackDenylist: [/^\/sign-in(\.html)?$/, /^\/cdn-cgi\//, /^\/api\//],
        globIgnores: ['**/node_modules/**', 'sign-in.html'],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  server: {
    proxy: { '/api': 'http://localhost:8787' },
  },
  test: {
    // Playwright owns e2e/ (TP-16); Vitest would otherwise collect its *.spec.ts files.
    exclude: [...configDefaults.exclude, 'e2e/**'],
    projects: [
      {
        extends: true,
        test: {
          name: 'app',
          include: ['src/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          setupFiles: ['./src/test/setup.ts'],
          // The virtual module only exists in the Vite build; tests control it through a stub.
          alias: {
            'virtual:pwa-register/react': fileURLToPath(
              new URL('./src/test/pwaRegisterStub.ts', import.meta.url),
            ),
          },
          restoreMocks: true,
          // A fixed non-UTC zone, so local-date tests catch UTC mistakes on CI (which runs in UTC).
          env: { TZ: 'Pacific/Auckland' },
        },
      },
      {
        test: {
          name: 'worker',
          include: ['worker/**/*.test.ts'],
          environment: 'node',
          testTimeout: 30_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
})
