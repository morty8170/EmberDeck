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
//
// Two pages are built (vite.config.ts): the panel ("index", budget above) and the phone and tablet page ("remote",
// remote.html). The phone page loads its interface right after choosing the transport (a dynamic import, so nothing of
// the interface runs before its role is known); that import is part of its start and counts, too.

/** Bytes allowed at start: about 10 % above the build of December 2026 (JS 1,428,577, CSS 474,308). */
export const startBudget = { js: 1_570_000, css: 525_000 };
/** The phone page: the panel's interface plus pairing, connection screens and the socket protocol (HMAC). About 10 %
 * above its first build (December 2026: JS 1,548,386, CSS 495,080; the panel's start then: JS 1,510,794). It loads
 * over the home network, once per visit. */
export const remoteBudget = { js: 1_700_000, css: 545_000 };
/** Budget per entry (the input names in vite.config.ts); a page without one fails the build. */
export const entryBudgets: Record<string, { js: number; css: number; withDynamic?: boolean }> = {
  index: startBudget,
  remote: { ...remoteBudget, withDynamic: true },
};

/** The part of Rollup's output bundle the budget reads (chunks and assets). */
export type BuiltFile =
  | { type: "chunk"; fileName: string; code: string; isEntry: boolean; imports: string[]; name?: string; dynamicImports?: string[];
    viteMetadata?: { importedCss?: Set<string> } }
  | { type: "asset"; fileName: string; source: string | Uint8Array };

const size = (text: string | Uint8Array) => typeof text === "string" ? new TextEncoder().encode(text).length : text.length;

/** What a page loads at start: its entry chunk (all entries without `entry`) with everything it imports statically (not
 * dynamic imports, they load when needed, unless `withDynamic`), and its stylesheets: the ones its chunks name
 * (Vite's importedCss) or, where the chunks do not say, all of them. */
export function startBytes(bundle: Record<string, BuiltFile>, entry?: string, withDynamic = false): { js: number; css: number; files: string[] } {
  const files = new Set<string>();
  const visit = (name: string) => {
    const file = bundle[name];
    if (!file || file.type !== "chunk" || files.has(name)) return;
    files.add(name);
    file.imports.forEach(visit);
    if (withDynamic) (file.dynamicImports ?? []).forEach(visit);
  };
  Object.values(bundle).forEach((file) => { if (file.type === "chunk" && file.isEntry && (entry === undefined || file.name === entry)) visit(file.fileName); });
  let js = 0;
  const named = new Set<string>();
  let anyNamed = false;
  files.forEach((name) => {
    const file = bundle[name];
    if (file.type !== "chunk") return;
    js += size(file.code);
    if (file.viteMetadata?.importedCss) { anyNamed = true; file.viteMetadata.importedCss.forEach((css) => named.add(css)); }
  });
  const styles = Object.values(bundle).filter((file) => file.type === "asset" && file.fileName.endsWith(".css") && (!anyNamed || named.has(file.fileName)));
  styles.forEach((file) => files.add(file.fileName));
  const css = styles.reduce((sum, file) => sum + (file.type === "asset" ? size(file.source) : 0), 0);
  return { js, css, files: [...files] };
}

/** The budget's verdict: one message per part above it, empty when the start fits. */
export function overBudget(bytes: { js: number; css: number }, budget = startBudget, label = "start"): string[] {
  const problems: string[] = [];
  if (bytes.js > budget.js) problems.push(`${label} JavaScript ${bytes.js} bytes, budget ${budget.js}`);
  if (bytes.css > budget.css) problems.push(`${label === "start" ? "" : label + " "}stylesheets ${bytes.css} bytes, budget ${budget.css}`);
  return problems;
}

/** Every page of the build against its budget (a bundle without named entries counts as the panel alone). */
export function entryProblems(bundle: Record<string, BuiltFile>): string[] {
  const entries = Object.values(bundle).flatMap((file) => (file.type === "chunk" && file.isEntry ? [file.name] : []));
  if (entries.every((name) => name === undefined)) return overBudget(startBytes(bundle));
  return entries.flatMap((name) => {
    const budget = name ? entryBudgets[name] : undefined;
    if (!budget) return [`page "${name ?? "?"}" has no budget (src/bundleBudget.ts: entryBudgets)`];
    return overBudget(startBytes(bundle, name, budget.withDynamic), budget, name === "index" ? "start" : name);
  });
}

/** Vite plugin: fails the build when a page's start is above its budget (after all files are written, so CSS counts). */
export function startBudgetPlugin() {
  return {
    name: "emberdeck-start-budget",
    apply: "build" as const,
    writeBundle(this: { error: (message: string) => never }, _options: unknown, bundle: Record<string, BuiltFile>) {
      const problems = entryProblems(bundle);
      if (problems.length) this.error(`Start budget exceeded (src/bundleBudget.ts): ${problems.join("; ")}. Load rarely used parts later or raise the budget with a new measurement.`);
    },
  };
}
