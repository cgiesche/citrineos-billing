import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The dev server proxies the API and the login routes to the Node process,
// so the browser sees one origin, as it does in production.
const server = 'http://localhost:3000'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src/web', import.meta.url)) } },
  build: { outDir: 'dist/web', emptyOutDir: true },
  server: { proxy: { '/trpc': server, '/auth': server, '/files': server } },
})
