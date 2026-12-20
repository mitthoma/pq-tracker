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
        // Drawing code that only a browser can judge. The Playwright tests load
        // every page that uses it and fail on any console error.
        'src/app/Lattice3D.tsx',
        'src/app/explained/HandshakeScene.tsx',
        'src/app/opengraph-image.tsx',
        // Server-rendered pages. Covered end to end by e2e/.
        'src/app/**/page.tsx',
        'src/app/layout.tsx',
      ],
      reporter: ['text', 'html', 'json-summary', 'lcov'],
      reportsDirectory: './coverage',
      thresholds: {
        lines: 0,
        statements: 0,
        functions: 0,
        branches: 0,
      },
    },
  },
});
