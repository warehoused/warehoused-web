import tailwind from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const api = process.env.API_URL ?? 'http://127.0.0.1:4000';

export default defineConfig(({ mode }) => ({
  // End-to-end tests run beside an open demo, so they keep their own cache.
  cacheDir: mode === 'e2e' ? 'node_modules/.vite-e2e' : 'node_modules/.vite',
  plugins: [react(), tailwind()],
  // A linked UI package must use this app's copy of these, or hooks and three.js break.
  resolve: { dedupe: ['react', 'react-dom', 'three', '@react-three/fiber', 'lucide-react'] },
  optimizeDeps: { exclude: ['@warehoused/ui', '@warehoused/contracts'] },
  server: {
    port: Number(process.env.WEB_PORT ?? 5180), strictPort: true,
    proxy: { '/api': api, '/ws': { target: api, ws: true } },
  },
  build: { chunkSizeWarningLimit: 1200, rollupOptions: { output: { manualChunks: (id) => (/node_modules.*[\\/]three[\\/]/.test(id) ? 'three' : undefined) } } },
  test: { include: ['src/**/*.test.ts'] },
}));
