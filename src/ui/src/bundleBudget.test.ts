// The start budget (bundleBudget.ts): what counts as loaded at start, when a build fails, and that every build checks it.
// The budget itself is measured; see the comment in bundleBudget.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { entryBudgets, entryProblems, overBudget, remoteBudget, startBudget, startBudgetPlugin, startBytes, type BuiltFile } from "./bundleBudget";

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

  it("leaves out the panel's parts that load later, also when they import the start bundle back (as Vite writes them)", () => {
    // lazyPart.tsx: the panel's entry names the setup only as a dynamic import; the setup's chunk imports the entry
    // (React, i18n) and a library only it uses. Neither counts at the panel's start.
    const built = bundle(
      { ...chunk("assets/index-AbCd1234.js", 1000, ["assets/shared-Vendor12.js"], true), name: "index", dynamicImports: ["assets/shared-Setup123.js"] } as BuiltFile,
      chunk("assets/shared-Vendor12.js", 300),
      chunk("assets/shared-Setup123.js", 5000, ["assets/index-AbCd1234.js", "assets/shared-Qr123456.js"]),
      chunk("assets/shared-Qr123456.js", 700),
      asset("assets/index-AbCd1234.css", 200),
    );
    expect(startBytes(built, "index")).toEqual({ js: 1300, css: 200, files: ["assets/index-AbCd1234.js", "assets/shared-Vendor12.js", "assets/index-AbCd1234.css"] });
    expect(entryProblems(built)).toEqual([]);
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
    expect(entryBudgets.index).toBe(startBudget);
  });

  it("checks each page against its own budget: the panel's start, the phone page with the interface it loads at once", () => {
    const named = (fileName: string, name: string, bytes: number, imports: string[] = [], dynamicImports: string[] = [], css: string[] = []): BuiltFile =>
      ({ type: "chunk", fileName, name, code: "x".repeat(bytes), isEntry: name === "index" || name === "remote", imports, dynamicImports, viteMetadata: { importedCss: new Set(css) } });
    const built = bundle(
      named("assets/index.js", "index", 100, ["assets/shared.js"], [], ["assets/index.css"]),
      named("assets/remote.js", "remote", 30, ["assets/boot.js"], ["assets/RemoteApp.js"]),
      named("assets/boot.js", "boot", 20),
      named("assets/RemoteApp.js", "RemoteApp", 40, ["assets/shared.js"], [], ["assets/RemoteApp.css"]),
      named("assets/shared.js", "shared", 1000, [], [], ["assets/shared.css"]),
      asset("assets/index.css", 50), asset("assets/RemoteApp.css", 7), asset("assets/shared.css", 300),
    );
    expect(startBytes(built, "index")).toMatchObject({ js: 1100, css: 350 });
    // Without the dynamic import only its boot code; with it everything the phone loads at once.
    expect(startBytes(built, "remote")).toMatchObject({ js: 50, css: 0 });
    expect(startBytes(built, "remote", true)).toMatchObject({ js: 1090, css: 307 });
    expect(entryProblems(built)).toEqual([]);
    expect(entryBudgets.remote.withDynamic).toBe(true);
    // A page without its own budget fails the build instead of passing unchecked.
    expect(entryProblems(bundle({ ...named("assets/other.js", "other", 10), isEntry: true } as BuiltFile, named("assets/x.js", "index", 1))))
      .toEqual(['page "other" has no budget (src/bundleBudget.ts: entryBudgets)']);
    const big = bundle({ ...named("assets/remote.js", "remote", remoteBudget.js + 1), isEntry: true } as BuiltFile);
    expect(entryProblems(big)).toEqual([`remote JavaScript ${remoteBudget.js + 1} bytes, budget ${remoteBudget.js}`]);
  });

  it("is checked by every build", () => {
    const config = readFileSync(join(__dirname, "..", "vite.config.ts"), "utf8");
    expect(config).toMatch(/import \{ startBudgetPlugin \} from "\.\/src\/bundleBudget\.ts";/);
    expect(config).toMatch(/plugins: \[[^\]]*startBudgetPlugin\(\)[^\]]*\]/);
  });
});
