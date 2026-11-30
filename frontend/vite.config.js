import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
//
// Two front doors, one build (beta.39): the public website
// (index.html) and the ZeroTape app (app/index.html) are separate
// pages that share this source tree. The dev server serves both —
// the website at / and the app at /app/ — and the production build
// emits both into dist/.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  build: {
    rollupOptions: {
      input: {
        website: fileURLToPath(new URL('./index.html', import.meta.url)),
        app: fileURLToPath(new URL('./app/index.html', import.meta.url)),
      },
    },
  },
})
