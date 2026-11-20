import { defineConfig } from 'vitest/config';

// The tests of the Products library. Each test calls the public interface
// of the library, as ADR 0015 decided.
export default defineConfig(() => {
  return {
    cacheDir: '../../../node_modules/.vite/libs/inventory/products',
    root: import.meta.dirname,
    test: {
      coverage: {
        provider: 'v8' as const,
        reportsDirectory: './test-output/vitest/coverage',
      },
      environment: 'node',
      globals: true,
      include: ['src/**/*.spec.ts'],
      name: 'inventory-products',
      reporters: ['default'],
      watch: false,
    },
  };
});
