import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  test: {
    globals: true,
    environment: 'happy-dom',
    setupFiles: ['./tests/setup/test-utils.js'],
    // Exclude E2E tests (those run with Playwright, not vitest)
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/cypress/**',
      '**/.{idea,git,cache,output,temp}/**',
      '**/{karma,rollup,webpack,vite,vitest,jest,ava,babel,nyc,cypress,tsup,build}.config.*',
      '**/tests/e2e/**',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'json-summary'],
      // Measure all source files, not only those some test imports: otherwise
      // a new file with no tests does not lower the percentage at all
      include: ['src/**/*.{js,vue}'],
      // Floor at the measured level (2026-11-29, after File Hash: 37.6%
      // statements, 30.2% branches, 23.9% functions, 37.9% lines). Views are mostly covered by
      // the Playwright suite, not here. Raise these as coverage improves;
      // never lower them to make a change pass. `npm run test:coverage` fails
      // below the floor, and CI runs it.
      thresholds: {
        statements: 37,
        branches: 30,
        functions: 23,
        lines: 37,
      },
      exclude: [
        'node_modules/',
        'tests/',
        '*.config.js',
        'scripts/',
        'public/',
        'jsAesCrypt-main/',
      ],
    },
    // Mock Web Workers
    deps: {
      inline: ['vuetify'],
    },
    server: {
      deps: {
        inline: ['vuetify'],
      },
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // rage-wasm only declares a browser "module" entry, which Node's resolver
      // ignores; point tests at the same bundle (WASM is inlined, so it runs in Node)
      '@kanru/rage-wasm': fileURLToPath(new URL('./node_modules/@kanru/rage-wasm/dist/index.js', import.meta.url)),
    },
  },
  css: {
    modules: {
      classNameStrategy: 'non-scoped',
    },
  },
})
