// Build and test tooling: pinned versions, the hook linter and the licence notes of everything the app ships.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ui = join(__dirname, "..");
const pkg = JSON.parse(readFileSync(join(ui, "package.json"), "utf8")) as {
  scripts: Record<string, string>; dependencies: Record<string, string>; devDependencies: Record<string, string>;
};
const lock = JSON.parse(readFileSync(join(ui, "package-lock.json"), "utf8")) as {
  packages: Record<string, { version?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string> }>;
};
const all = { ...pkg.dependencies, ...pkg.devDependencies };

describe("dependency versions", () => {
  it("never follows a moving tag or an open range", () => {
    const loose = Object.entries(all).filter(([, spec]) => !/^[\^~]?\d+\.\d+\.\d+$/.test(spec));
    expect(loose).toEqual([]);
  });
  it("pins the build and test tools exactly, so an upgrade is always its own reviewed change", () => {
    const tools = ["vite", "@vitejs/plugin-react", "vitest", "@vitest/coverage-v8", "happy-dom", "oxlint", "@playwright/test"];
    expect(tools.filter((name) => !/^\d+\.\d+\.\d+$/.test(all[name] ?? ""))).toEqual([]);
    for (const name of tools) expect([name, lock.packages[`node_modules/${name}`]?.version]).toEqual([name, all[name]]);
  });
  it("type-checks the test code (e2e, showcase, Playwright and Vitest configs) in every build", () => {
    expect(pkg.scripts.build).toContain("tsc -p tsconfig.tests.json --noEmit");
    const tests = JSON.parse(readFileSync(join(ui, "tsconfig.tests.json"), "utf8")) as { include: string[] };
    expect(tests.include).toEqual(expect.arrayContaining(["e2e", "showcase", "playwright.config.ts"]));
  });
  it("loads its Vite config without extensionless imports and with a documented chunk limit", () => {
    const config = readFileSync(join(ui, "vite.config.ts"), "utf8");
    expect(config).toContain('from "./src/themableColors.ts"');
    expect(readFileSync(join(ui, "src/themableColors.ts"), "utf8")).toContain('from "./color.ts"');
    expect(config).toMatch(/chunkSizeWarningLimit: \d+/);
  });
  it("builds the panel and the phone page as two pages, each with its own start budget", () => {
    const config = readFileSync(join(ui, "vite.config.ts"), "utf8");
    expect(config).toMatch(/input: \{ index: "index\.html", remote: "remote\.html" \}/);
    expect(config).toContain('chunkFileNames: "assets/shared-[hash].js", assetFileNames: "assets/shared-[hash][extname]"');
    const budget = readFileSync(join(ui, "src/bundleBudget.ts"), "utf8");
    expect(budget).toMatch(/index: startBudget/);
    expect(budget).toMatch(/remote: \{ \.\.\.remoteBudget/);
    // The phone page: its own entry, never the panel's main.tsx, and a manifest for the home screen.
    const remote = readFileSync(join(ui, "remote.html"), "utf8");
    expect(remote).toContain('src="/src/remoteMain.tsx"');
    expect(remote).toContain("viewport-fit=cover");
    expect(remote).toContain('rel="manifest"');
    expect(existsSync(join(ui, "public/manifest.webmanifest"))).toBe(true);
  });
  it("has a lock file that matches package.json", () => {
    expect(lock.packages[""].dependencies).toEqual(pkg.dependencies);
    expect(lock.packages[""].devDependencies).toEqual(pkg.devDependencies);
  });
  it("builds the page with the host's version (a phone page reloads in a loop when its version differs from the PC's)", () => {
    // The phone page compares __APP_VERSION__ (vite.config.ts: package.json) with the ready frame's appVersion (the host's
    // <Version>, AppInfo.Version) and reloads itself when they differ; Prepare-Release.ps1 sets all three. A version set
    // in the project file alone left every phone on "EmberDeck wurde aktualisiert" (0.34.0, e2e/remote.spec.ts).
    const csproj = readFileSync(join(ui, "../EmberDeck/EmberDeck.csproj"), "utf8");
    const host = /<Version>([^<]+)<\/Version>/.exec(csproj)?.[1];
    const version = (pkg as unknown as { version: string }).version;
    expect(host).toBeTruthy();
    expect(version).toBe(host);
    expect((lock as unknown as { version: string }).version).toBe(host);
    expect(lock.packages[""].version).toBe(host);
  });
});

describe("hook linter", () => {
  it("runs in a ratchet: only the hook rules, and no new warnings beyond the recorded baseline", () => {
    const config = JSON.parse(readFileSync(join(ui, ".oxlintrc.json"), "utf8")) as { rules: Record<string, string> };
    expect(config.rules).toEqual({ "react/rules-of-hooks": "error", "react/exhaustive-deps": "warn" });
    expect(pkg.scripts.lint).toMatch(/^oxlint --max-warnings \d+ --report-unused-disable-directives$/);
  });
  it("rejects a hook called conditionally", () => {
    const dir = mkdtempSync(join(tmpdir(), "emberdeck-lint-"));
    try {
      const file = join(dir, "Conditional.tsx");
      writeFileSync(file, "import { useState } from 'react';\nexport function Bad({ on }: { on: boolean }) {\n  if (on) { const [v] = useState(0); return v; }\n  return null;\n}\n");
      let failed = false;
      try { execFileSync(process.execPath, [join(ui, "node_modules/oxlint/bin/oxlint"), "-c", join(ui, ".oxlintrc.json"), file], { stdio: "pipe" }); }
      catch (error) { failed = true; expect(String((error as { stdout?: Buffer }).stdout)).toContain("rules-of-hooks"); }
      expect(failed).toBe(true);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }, 30_000);
});

describe("shipped interface packages", () => {
  // scripts/Build.ps1 copies the LICENSE of every runtime dependency into the program folder.
  const notices = readFileSync(join(ui, "../../THIRD_PARTY_NOTICES.md"), "utf8");
  const shipped: Record<string, string> = { react: "React", "react-dom": "React DOM", gridstack: "GridStack", "lucide-react": "Lucide React", "@noble/hashes": "@noble/hashes", qr: "qr (QR code" };
  it("are all named in THIRD_PARTY_NOTICES.md with the locked version", () => {
    expect(Object.keys(pkg.dependencies).sort()).toEqual(Object.keys(shipped).sort());
    for (const [name, label] of Object.entries(shipped)) {
      const row = notices.split("\n").find((line) => line.startsWith("| ") && line.split("|")[1].includes(label)) ?? "";
      expect([name, row]).toEqual([name, expect.stringContaining(lock.packages[`node_modules/${name}`]!.version!)]);
    }
  });
  it("each bring a LICENSE file for the program folder", () => {
    for (const name of Object.keys(pkg.dependencies)) expect([name, existsSync(join(ui, "node_modules", name, "LICENSE"))]).toEqual([name, true]);
  });
});
