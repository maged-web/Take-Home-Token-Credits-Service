import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The browser only talks to Vite, which forwards /api, so no CORS is needed.
const proxy = { '/api': 'http://localhost:3000' };

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
  test: { include: ['src/**/*.test.ts'] },
});
