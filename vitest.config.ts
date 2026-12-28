import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: false,
    passWithNoTests: false,
    projects: [
      {
        extends: true,
        test: {
          name: 'pwa',
          include: ['src/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          setupFiles: ['./src/test/setup.ts'],
        },
      },
      {
        test: {
          name: 'functions',
          include: ['functions/**/*.test.ts'],
          environment: 'node',
        },
      },
    ],
  },
});
