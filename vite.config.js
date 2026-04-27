import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/groups': {
        target: 'https://groups.roblox.com/v1',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/groups/, '/groups'),
      },
      '/api/catalog': {
        target: 'https://catalog.roblox.com/v1',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/catalog/, ''),
      },
      '/api/thumbnails': {
        target: 'https://thumbnails.roblox.com/v1',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/thumbnails/, ''),
      },
    },
  },
})
