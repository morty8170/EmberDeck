import { defineConfig } from 'vitest/config';
// Logic tests (*.test.ts) run in Node. Component tests (*.test.tsx) render React into happy-dom: no WebView2, no host,
// the bridge is never reached (they replace useDeck). Coverage (npm run test:coverage) is only reported, not enforced.
//
// Time limit of the component tests: rendering the whole interface (App with the tour, the settings with every section)
// takes 0.1-0.6 s on an idle PC, and a part loaded when first needed (lazyPart.tsx) is compiled during the first test
// that shows it. When Vitest runs beside the .NET tests (the gate, Invoke-SecurityAudit.ps1 -Mode Full) or beside a
// second suite, the same work took more than ten times as long and the default 5 s fired on load, not on a hang; one
// late test then left the rest of its file failing (React's act() of the late test still open). These tests measure no
// time, so 30 s only bounds a real hang.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'logic', include: ['src/**/*.test.ts'], environment: 'node' } },
      { test: { name: 'components', include: ['src/**/*.test.tsx'], environment: 'happy-dom', testTimeout: 30_000, hookTimeout: 30_000 } },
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
