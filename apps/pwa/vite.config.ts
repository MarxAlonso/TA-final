import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    // En desarrollo, /api se redirige al worker local (wrangler dev).
    proxy: { '/api': 'http://localhost:8787' },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500, // MindAR + TensorFlow.js se carga bajo demanda solo en modo AR
  },
});
