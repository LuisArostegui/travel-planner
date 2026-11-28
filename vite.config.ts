import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Playwright owns e2e/ (TP-16); Vitest would otherwise collect its *.spec.ts files.
    exclude: [...configDefaults.exclude, 'e2e/**'],
    restoreMocks: true,
    // A fixed non-UTC zone, so local-date tests catch UTC mistakes on CI (which runs in UTC).
    env: { TZ: 'Pacific/Auckland' },
  },
})
