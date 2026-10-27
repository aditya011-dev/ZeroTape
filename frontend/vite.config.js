import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Backend runs separately on :8000. The SPA calls it directly via
// VITE_API_BASE (default http://localhost:8000); backend CORS allows :5173.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, host: true },
  preview: { port: 5173 },
})
