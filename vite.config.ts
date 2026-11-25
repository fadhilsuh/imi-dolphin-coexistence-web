/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The console and the owner's pages call the onboarding service on the same origin (Technical Design D4): in development Vite
// proxies /api to the local service; on staging and production the host does the same.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': { target: process.env.API_TARGET || 'http://localhost:3000', changeOrigin: false } } },
  test: { environment: 'jsdom', globals: false },
});
