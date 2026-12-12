import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const rendererDirectory = fileURLToPath(
  new URL('./src/desktop/renderer/', import.meta.url),
);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  root: rendererDirectory,
  base: './',
  resolve: {
    alias: {
      '@': rendererDirectory,
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: '../../../dist/renderer',
    emptyOutDir: true,
  },
});
