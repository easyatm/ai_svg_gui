import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:31209',
        changeOrigin: true
      },
      '/mcp': {
        target: 'http://localhost:31209',
        changeOrigin: true
      },
      '/ws': {
        target: 'ws://localhost:31209',
        ws: true
      }
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
