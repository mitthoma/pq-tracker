import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Unit tests for the scanner (scanner/) and the site (src/). The Playwright
// end-to-end tests live in e2e/ and run with `npm run test:e2e`.
//
// Tests run in Node by default. A component test opts into a DOM with a
// `// @vitest-environment jsdom` line at the top of its file.

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [{ find: /^@\//, replacement: fileURLToPath(new URL('./src/', import.meta.url)) }],
  },
  test: {
    include: ['scanner/**/*.test.ts', 'src/**/*.test.{ts,tsx}'],
    environment: 'node',
    setupFiles: ['./test/setup.ts'],
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    // The probe tests make real TLS handshakes against servers on 127.0.0.1,
    // and the scan tests start the scanner as a child process.
    testTimeout: 20_000,
    hookTimeout: 20_000,
    coverage: {
      provider: 'v8',
      include: ['scanner/**/*.ts', 'src/**/*.{ts,tsx}'],
      exclude: [
        '**/*.test.{ts,tsx}',
        // Run by scanner/scan.test.ts as a child process from a temporary copy
        // of scanner/, so its own data files are never touched. Coverage
        // cannot follow it there.
        'scanner/scan.ts',
        // Server-rendered pages and the share image. Covered end to end by e2e/.
        'src/app/**/page.tsx',
        'src/app/layout.tsx',
        'src/app/opengraph-image.tsx',
      ],
      // The command-line entry points are tested by running them (scanner/cli.test.ts).
      autoAttachSubprocess: true,
      reporter: ['text', 'html', 'json-summary', 'lcov'],
      reportsDirectory: './coverage',
      // About two points under what the suite reaches today (99.7% of lines,
      // 97.4% of branches), so a change that drops coverage fails the run.
      thresholds: {
        lines: 97,
        statements: 97,
        functions: 98,
        branches: 95,
      },
    },
  },
});
