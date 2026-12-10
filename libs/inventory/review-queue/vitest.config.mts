import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// The tests of the review queue library. Each test calls the public interface
// of the library, as ADR 0015 decided.
export default defineConfig(() => {
  return {
    cacheDir: '../../../node_modules/.vite/libs/inventory/review-queue',
    plugins: [
      // SWC emits the decorator metadata that NestJS reads. esbuild does not.
      swc.vite({
        jsc: {
          parser: { decorators: true, syntax: 'typescript' },
          target: 'es2022',
          transform: { decoratorMetadata: true, legacyDecorator: true },
        },
        module: { type: 'es6' },
      }),
    ],
    root: import.meta.dirname,
    test: {
      coverage: {
        provider: 'v8' as const,
        reportsDirectory: './test-output/vitest/coverage',
      },
      // The Grocy client reads these variables at start. No real host has the
      // name `grocy.test`, so a test that makes a Grocy call that no handler
      // answers fails on the error of the mock server.
      env: {
        GROCY_API_KEY: 'test',
        GROCY_URL: 'http://grocy.test',
      },
      environment: 'node',
      globals: true,
      include: ['src/**/*.spec.ts'],
      name: 'inventory-review-queue',
      reporters: ['default'],
      watch: false,
    },
  };
});
