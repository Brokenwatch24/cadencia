import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API = 'http://127.0.0.1:4717';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 4716,
    strictPort: true,
    host: '127.0.0.1',
    proxy: {
      '/api': API,
      '/files': API,
      '/ws': { target: API.replace('http', 'ws'), ws: true },
    },
  },
});
