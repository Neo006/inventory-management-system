import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    // Must match the server's CLIENT_URL, so never fall back to another port.
    port: 5173,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
    // Overrides any value from a local client/.env.
    env: { VITE_API_URL: 'http://localhost:5000/api/v1' },
  },
});
