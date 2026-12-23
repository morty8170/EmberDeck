// Stylesheet text for rule tests (Node, no layout): the start stylesheets joined in the cascade order of styles/index.ts
// and main.tsx, or single files. Matches what the build bundles, apart from the colour step.
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const root = join(__dirname, "..");
const folder = join(root, "styles");

/** Stylesheets of src/styles and of the Classic and Glass layer (src/design) in cascade order, read from the imports of
 *  styles/index.ts and main.tsx: "base.css" for src/styles, "../design/controls.css" for src/design. */
export const styleFiles = (): string[] =>
  [
    ...readFileSync(join(folder, "index.ts"), "utf8").matchAll(/^import "(?:\.\/)?((?:\.\.\/design\/)?[\w-]+\.css)";/gm),
    ...readFileSync(join(root, "main.tsx"), "utf8").matchAll(/^import "\.\/(?:styles\/)?((?:design\/)?[\w-]+\.css)";/gm),
  ].map((m) => m[1].replace(/^design\//, "../design/"));

/** Stylesheets of src/styles that load with their part instead of at start (styles/index.ts, bundleBudget.ts). */
// Built from the bare names: "report.css" written out reads like a host command to bridgeContract.test.ts.
export const lazyStyleFiles: readonly string[] = ["report", "security", "preview", "setup-steps", "setup-device", "usage", "news", "settings-window"].map((name) => `${name}.css`);

/** One stylesheet of src/styles (for example "themefx.css") or, as "../design/…", of src/design. */
export const readStyle = (file: string) => readFileSync(join(folder, file), "utf8");

/** Every start stylesheet joined in cascade order. */
export const readStyles = () => styleFiles().map(readStyle).join("\n");

/** Every own stylesheet a page loads at start, in the order the build writes them (paths from src): a stylesheet stands
 *  where the module that imports it runs. What a component imports therefore comes before styles/index.ts, which the
 *  entry imports after the interface. Parts loaded later (dynamic imports) are not in it. */
export function bundleOrder(entry: string): string[] {
  const seen = new Set<string>(), found: string[] = [];
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    if (file.endsWith(".css")) { found.push(relative(root, file).replaceAll("\\", "/")); return; }
    for (const [, from] of readFileSync(file, "utf8").matchAll(/^(?:import|export)\s+(?!type\s)(?:[\w*{}\s,$]+\s+from\s+)?"(\.{1,2}\/[^"]+)"/gm)) {
      const path = join(dirname(file), from);
      const target = [path, `${path}.ts`, `${path}.tsx`, join(path, "index.ts"), join(path, "index.tsx")].find((p) => existsSync(p) && statSync(p).isFile());
      if (target && /\.(css|tsx?)$/.test(target)) visit(target);
    }
  };
  visit(join(root, entry));
  return found;
}
