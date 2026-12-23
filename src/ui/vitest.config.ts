import { defineConfig } from 'vitest/config';
// Logic tests (*.test.ts) run in Node. Component tests (*.test.tsx) render React into happy-dom: no WebView2, no host,
// the bridge is never reached (they replace useDeck). Coverage (npm run test:coverage) is only reported, not enforced.
//
// Time limit: rendering the whole interface (App with the tour or the layout editors, the
// settings with every section) takes 0.1-0.6 s on an idle PC, and a part loaded when first needed (lazyPart.tsx, the
// phone page's entry) is compiled during the first test that loads it. When Vitest runs beside the .NET tests (the gate,
// Invoke-SecurityAudit.ps1 -Mode Full) or beside a second suite, the same work took more than ten times as long and the
// default 5 s fired on load, not on a hang; one late test then left the rest of its file failing (React's act() of the
// late test still open). A limit only in the files that failed was tried and did not hold: two load rounds later, tests
// that came with new features (the device layout editors, the phone page's entry) ran into the same 5 s. These tests
// measure no time, so a high limit for all of them only bounds a real hang. The logic tests have the same limit since 0.35: some go
// through every size of a card in both languages and at every text size (up to 4 s on an idle PC, 11 s beside other work).
// GitHub's machine, which also counts the coverage, needs about ten times as long for these (38 s for one of them): 120 s.
const limit = 120_000;
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'logic', include: ['src/**/*.test.ts'], environment: 'node', testTimeout: limit } },
      { test: { name: 'components', include: ['src/**/*.test.tsx'], environment: 'happy-dom', testTimeout: limit, hookTimeout: limit } },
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
