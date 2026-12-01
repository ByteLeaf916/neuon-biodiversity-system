import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  server: {
    watch: {
      usePolling: process.env.VITE_USE_POLLING === 'true',
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: 'auto',
      manifest: {
        name: 'NeuonAI Field Operations',
        short_name: 'Neuon Field',
        description: 'Mobile field application demo for the biodiversity system',
        start_url: '/field',
        scope: '/',
        display: 'standalone',
        theme_color: '#047857',
        background_color: '#f9fafb',
        icons: [
          { src: '/field-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/field-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        navigateFallbackDenylist: [/^\/api(?:\/|$)/],
        runtimeCaching: [],
      },
    }),
  ],
})
