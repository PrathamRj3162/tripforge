import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { createApiMiddleware } from './scripts/dev-api.mjs'

// Dev only: serves the files in /api on the same port as the React app, so
// `npm run dev` is the only command you need (no Vercel CLI login).
// In production Vercel runs the very same files as serverless functions.
function devApi(mode) {
  return {
    name: 'dev-api',
    apply: 'serve',
    configureServer(server) {
      // Make server-only variables (no VITE_ prefix) from .env.local visible to the handlers.
      const env = loadEnv(mode, process.cwd(), '')
      for (const [key, value] of Object.entries(env)) {
        if (process.env[key] === undefined) process.env[key] = value
      }
      const apiDir = fileURLToPath(new URL('./api', import.meta.url))
      server.middlewares.use(createApiMiddleware({ apiDir }))
    },
  }
}

// Long-lived vendor chunks: they change far less often than app code, so returning visitors keep them cached.
// Firestore is not listed: it is only imported by the lazy, signed-in pages and gets its own chunk there.
function vendorChunk(id) {
  if (!id.includes('node_modules')) return undefined
  if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|@remix-run)\//.test(id)) return 'react'
  if (/node_modules\/(@firebase\/(auth|app|component|util|logger)|firebase\/(app|auth))\//.test(id)) return 'firebase-auth'
  return undefined
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), devApi(mode)],
  build: {
    rollupOptions: { output: { manualChunks: vendorChunk } },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
}))
