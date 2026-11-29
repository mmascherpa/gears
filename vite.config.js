import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import webfontDownload from 'vite-plugin-webfont-dl'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    webfontDownload([
      'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@600;700&display=swap'
    ], {
      // The async media="print" + inline onload trick violates the CSP
      // (script-src has no 'unsafe-inline'), leaving the stylesheet stuck
      // on print media. The CSS is small and served locally, so load it
      // as a normal blocking stylesheet instead.
      async: false
    })
  ],
  build: {
    chunkSizeWarningLimit: 1500,
  },
  preview: {
    // Vite 5.4's default preview CORS adds `Vary: Origin`. The service worker
    // precaches assets without an Origin header, while module scripts are
    // requested with one, so cache lookups miss and the app cannot load
    // offline under `vite preview`, which the E2E suite runs against.
    // Playwright 1.65+ applies setOffline to service worker fetches, which
    // exposes the miss.
    cors: false
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  worker: {
    format: 'es' // Enable ES module format for workers
  }
})
