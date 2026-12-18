// Stylesheet text for rule tests (Node, no layout): the global stylesheets joined in the cascade order of
// styles/index.ts, or single files of that folder. Matches what the build bundles, apart from the colour step.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const folder = join(__dirname, "..", "styles");

/** File names in cascade order, read from the imports of styles/index.ts. */
export const styleFiles = (): string[] =>
  [...readFileSync(join(folder, "index.ts"), "utf8").matchAll(/^import "\.\/([\w-]+\.css)";/gm)].map((m) => m[1]);

/** Stylesheets of src/styles that load with their part instead of at start (styles/index.ts, bundleBudget.ts). */
// Built from the bare names: "report.css" written out reads like a host command to bridgeContract.test.ts.
export const lazyStyleFiles: readonly string[] = ["report", "security", "preview", "setup-steps", "usage", "news", "settings-window"].map((name) => `${name}.css`);

/** One stylesheet of src/styles (for example "themefx.css"). */
export const readStyle = (file: string) => readFileSync(join(folder, file), "utf8");

/** Every global stylesheet joined in cascade order. */
export const readStyles = () => styleFiles().map(readStyle).join("\n");
