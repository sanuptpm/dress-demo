import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// A static demo: no API server (src/mock answers every request in the browser)

export default defineConfig({
  base: './',   // relative file paths: works at a domain's root or under a sub-path (Zoho Catalyst)
  plugins: [react(), tailwindcss()],
  server: { port: 5190 },
  test: { environment: 'jsdom', setupFiles: ['./src/test/setup.ts'], css: false },
})
