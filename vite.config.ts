import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    open: false,
    // В dev фронт ходит в API-сервер (tsx server/index.ts). В проде
    // проксирование делает nginx (location /api/). Без запущенного сервера
    // прокси отвечает ошибкой → срабатывает фоллбэк на мок.
    proxy: {
      '/api': { target: 'http://localhost:3110', changeOrigin: true },
    },
  },
});
