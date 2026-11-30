import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig([
  globalIgnores(['dist', 'coverage', 'playwright-report', 'test-results', 'dev-dist', '.wrangler']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      reactHooks.configs.flat['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // Screens never touch browser storage directly: they go through TripRepository (TP-06).
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/persistence/**'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'localStorage', message: 'Use a TripRepository from src/persistence.' },
        { name: 'sessionStorage', message: 'Use a TripRepository from src/persistence.' },
        { name: 'indexedDB', message: 'Use a TripRepository from src/persistence.' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'localStorage', message: 'Use a TripRepository.' },
        { object: 'window', property: 'sessionStorage', message: 'Use a TripRepository.' },
        { object: 'window', property: 'indexedDB', message: 'Use a TripRepository.' },
      ],
    },
  },
  {
    // The app never imports the Worker, persistence included (docs/architecture.md).
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/worker/**'],
              message: 'src/ must not import worker/ (docs/architecture.md).',
            },
          ],
        },
      ],
    },
  },
  {
    // The Worker only shares the domain with the app (docs/architecture.md).
    files: ['worker/**/*.ts'],
    languageOptions: { globals: globals.worker },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/src/features/**',
                '**/src/app/**',
                '**/src/persistence/**',
                '**/src/shared/**',
                '**/src/test/**',
              ],
              message: 'worker/ may import only src/domain (docs/architecture.md).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  prettier,
])
