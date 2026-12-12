// The start budget (bundleBudget.ts): what counts as loaded at start, when a build fails, and that every build checks it.
// The budget itself is measured; see the comment in bundleBudget.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { overBudget, startBudget, startBudgetPlugin, startBytes, type BuiltFile } from "./bundleBudget";

const chunk = (fileName: string, bytes: number, imports: string[] = [], isEntry = false): BuiltFile =>
  ({ type: "chunk", fileName, code: "x".repeat(bytes), isEntry, imports });
const asset = (fileName: string, bytes: number): BuiltFile => ({ type: "asset", fileName, source: new Uint8Array(bytes) });
const bundle = (...files: BuiltFile[]) => Object.fromEntries(files.map((file) => [file.fileName, file]));

describe("start budget", () => {
  it("counts the entry with its static imports and the stylesheets, not what loads later", () => {
    const built = bundle(
      chunk("assets/index.js", 1000, ["assets/vendor.js"], true),
      chunk("assets/vendor.js", 300),
      chunk("assets/SettingsDialog.js", 5000), // a dynamic import: not loaded at start
      asset("assets/index.css", 200),
      asset("assets/logo.svg", 900),
    );
    expect(startBytes(built)).toEqual({ js: 1300, css: 200, files: ["assets/index.js", "assets/vendor.js", "assets/index.css"] });
  });

  it("counts UTF-8 bytes, not characters", () => {
    expect(startBytes(bundle({ type: "chunk", fileName: "a.js", code: "ä€", isEntry: true, imports: [] })).js).toBe(5);
  });

  it("fails a build above the budget and passes one within", () => {
    expect(overBudget({ js: startBudget.js, css: startBudget.css })).toEqual([]);
    expect(overBudget({ js: startBudget.js + 1, css: 0 })).toEqual([`start JavaScript ${startBudget.js + 1} bytes, budget ${startBudget.js}`]);
    expect(overBudget({ js: 0, css: startBudget.css + 1 })).toHaveLength(1);
    const errors: string[] = [];
    const context = { error: (message: string): never => { errors.push(message); throw new Error(message); } };
    expect(() => startBudgetPlugin().writeBundle.call(context, {}, bundle(chunk("index.js", startBudget.js + 10, [], true)))).toThrow(/Start budget exceeded/);
    expect(() => startBudgetPlugin().writeBundle.call(context, {}, bundle(chunk("index.js", 10, [], true)))).not.toThrow();
    expect(errors).toHaveLength(1);
  });

  it("keeps the budget near the measured build (December 2026: JS 1,428,577, CSS 474,308 bytes)", () => {
    // Raising it is a decision with a new start measurement, not a way to make a build pass.
    expect(startBudget.js).toBeLessThanOrEqual(1_600_000);
    expect(startBudget.css).toBeLessThanOrEqual(540_000);
  });

  it("is checked by every build", () => {
    const config = readFileSync(join(__dirname, "..", "vite.config.ts"), "utf8");
    expect(config).toMatch(/import \{ startBudgetPlugin \} from "\.\/src\/bundleBudget\.ts";/);
    expect(config).toMatch(/plugins: \[[^\]]*startBudgetPlugin\(\)[^\]]*\]/);
  });
});
