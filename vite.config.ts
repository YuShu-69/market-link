import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // V4：多路由（/login /legal/* /admin 等）必须用绝对路径，
  // 否则子路径下相对资源解析为 /legal/assets/... 导致 404 白屏
  base: '/',
  server: {
    proxy: {
      '/api': {
        target: process.env.VITE_API_BASE || 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  test: {
    server: {
      deps: {
        external: ['node:sqlite'],
      },
    },
  },
});
