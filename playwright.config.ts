import { defineConfig, devices } from '@playwright/test'

// With BASE_URL set the same specs run against that deployment and no local server starts.
const baseURL = process.env.BASE_URL ?? 'http://localhost:4173'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-webkit', use: { ...devices['iPhone 13'] } },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : [
        {
          // The Worker with a local D1 serves the built app and /api on one origin, as in production.
          command: 'npm run build && npm run preview:e2e',
          url: baseURL,
          // Never reuse: a leftover `vite preview` on this port would answer 200 for the page and
          // for /api/me (SPA fallback), so a readiness check cannot tell it from the Worker.
          reuseExistingServer: false,
          timeout: 180_000,
        },
        // Simulated Cloudflare Access in front of the preview, for e2e/session.spec.ts (TP-18).
        {
          command: 'node e2e/fake-access.ts',
          url: 'http://localhost:4174/__access/reset',
          reuseExistingServer: !process.env.CI,
        },
      ],
})
