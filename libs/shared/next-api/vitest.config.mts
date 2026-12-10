import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// The tests of the shared Next API library. Each test calls the public
// interface of the library, as ADR 0015 decided.
export default defineConfig(() => {
  return {
    cacheDir: '../../../node_modules/.vite/libs/shared/next-api',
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
      environment: 'node',
      globals: true,
      include: ['src/**/*.spec.ts'],
      name: 'shared-next-api',
      reporters: ['default'],
      watch: false,
    },
  };
});
