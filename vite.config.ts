import { defineConfig } from 'vite'

const SERVER_URL = process.env.VOIDLINE_SERVER_URL ?? 'http://localhost:3001'

// In dev the Vite server proxies Socket.IO to the Node game server so the
// client can simply connect to its own origin (no CORS, works for LAN tests).
export default defineConfig({
  server: {
    host: true,
    proxy: {
      '/socket.io': { target: SERVER_URL, ws: true },
    },
  },
})
