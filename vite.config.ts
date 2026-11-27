import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // During `npm run dev`, forward API calls to FastAPI (cd backend && uvicorn app.main:app --port 8000).
    proxy: { '/api': process.env.API_URL ?? 'http://localhost:8000' },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'], setupFiles: ['src/test-setup.ts'] },
});
