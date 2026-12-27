import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  server: { port: 5190, host: true, allowedHosts: true },
  preview: { port: 5191, host: true, allowedHosts: true },
  build: { chunkSizeWarningLimit: 2000 },
});
