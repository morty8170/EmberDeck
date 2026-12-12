// Start budget of the interface, checked on every build (vite.config.ts): the JavaScript and CSS that load before the
// dashboard shows. The files come from the disk through a virtual host, so the start depends on parsing and compiling
// them, not on a download, and that grows with their size. A build that exceeds the budget fails.
//
// Why a size budget and not a start time: the time depends on the PC and its load (the same build measured 124 to
// 150 ms on one PC in one evening), while the size of a build is exact on every machine and in CI. Measured with the
// showcase demo data and a fake host (Edge headless, built files over a local HTTP server, time until the menu bar
// exists, median of 9 runs), December 2026: 1,429 kB of JavaScript start in 131-135 ms, 512-529 ms with the CPU slowed
// down four times; 1,251 kB (an earlier build) in 124-127 ms. About 3 ms (four times slower CPU: about 10-20 ms) per
// 100 kB. Raise the budget only on purpose, with a new measurement.

/** Bytes allowed at start: about 10 % above the build of December 2026 (JS 1,428,577, CSS 474,308). */
export const startBudget = { js: 1_570_000, css: 525_000 };

/** The part of Rollup's output bundle the budget reads (chunks and assets). */
export type BuiltFile =
  | { type: "chunk"; fileName: string; code: string; isEntry: boolean; imports: string[] }
  | { type: "asset"; fileName: string; source: string | Uint8Array };

const size = (text: string | Uint8Array) => typeof text === "string" ? new TextEncoder().encode(text).length : text.length;

/** What the page loads at start: the entry chunks with everything they import statically (not dynamic imports, they
 * load when needed), and the stylesheets. */
export function startBytes(bundle: Record<string, BuiltFile>): { js: number; css: number; files: string[] } {
  const files = new Set<string>();
  const visit = (name: string) => {
    const file = bundle[name];
    if (!file || file.type !== "chunk" || files.has(name)) return;
    files.add(name);
    file.imports.forEach(visit);
  };
  Object.values(bundle).forEach((file) => { if (file.type === "chunk" && file.isEntry) visit(file.fileName); });
  let js = 0;
  files.forEach((name) => { const file = bundle[name]; if (file.type === "chunk") js += size(file.code); });
  const styles = Object.values(bundle).filter((file) => file.type === "asset" && file.fileName.endsWith(".css"));
  styles.forEach((file) => files.add(file.fileName));
  const css = styles.reduce((sum, file) => sum + (file.type === "asset" ? size(file.source) : 0), 0);
  return { js, css, files: [...files] };
}

/** The budget's verdict: one message per part above it, empty when the start fits. */
export function overBudget(bytes: { js: number; css: number }, budget = startBudget): string[] {
  const problems: string[] = [];
  if (bytes.js > budget.js) problems.push(`start JavaScript ${bytes.js} bytes, budget ${budget.js}`);
  if (bytes.css > budget.css) problems.push(`stylesheets ${bytes.css} bytes, budget ${budget.css}`);
  return problems;
}

/** Vite plugin: fails the build when the start is above the budget (after all files are written, so CSS counts). */
export function startBudgetPlugin() {
  return {
    name: "emberdeck-start-budget",
    apply: "build" as const,
    writeBundle(this: { error: (message: string) => never }, _options: unknown, bundle: Record<string, BuiltFile>) {
      const problems = overBudget(startBytes(bundle));
      if (problems.length) this.error(`Start budget exceeded (src/bundleBudget.ts): ${problems.join("; ")}. Load rarely used parts later or raise the budget with a new measurement.`);
    },
  };
}
