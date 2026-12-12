import { defineConfig } from 'vitest/config';
// Logic tests (*.test.ts) run in Node. Component tests (*.test.tsx) render React into happy-dom: no WebView2, no host,
// the bridge is never reached (they replace useDeck). Coverage (npm run test:coverage) is only reported, not enforced.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'logic', include: ['src/**/*.test.ts'], environment: 'node' } },
      { test: { name: 'components', include: ['src/**/*.test.tsx'], environment: 'happy-dom' } },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/locales/**'],
      reporter: ['text-summary', 'cobertura', 'html'],
      reportsDirectory: '../../artifacts/coverage/ui',
    },
  },
});
