import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import svgr from 'vite-plugin-svgr' // <--- Import this

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => ({
  plugins: [react(), svgr()],
  // Dev server only (not `vite preview`, not builds): forward /api to the local backend,
  // so a phone on the LAN can use the app while the backend stays on 127.0.0.1.
  // Used when the app calls relative URLs (start dev with VITE_API_URL=/).
  // DEV_API_PROXY overrides the target (default: the 8001 dev backend).
  ...(command === 'serve' && !isPreview ? {
    server: {
      proxy: {
        '/api': { target: process.env.DEV_API_PROXY || 'http://127.0.0.1:8001', changeOrigin: false },
      },
    },
  } : {}),
}))
