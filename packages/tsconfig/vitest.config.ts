import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

/**
 * Base Vitest configuration for all packages.
 * Extend this in individual packages to customize as needed.
 */
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'test/**/*.{test,spec}.{ts,tsx}'],
    passWithNoTests: true,
  },
  resolve: {
    alias: {
      '@': resolve(process.cwd(), './src'),
    },
  },
});
