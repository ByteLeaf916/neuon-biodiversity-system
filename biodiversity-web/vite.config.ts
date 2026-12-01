import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: process.env.VITE_HTTPS_PROXY === 'true'
    ? { hmr: { clientPort: 8443 } }
    : undefined,
})