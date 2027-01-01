// The start budget (bundleBudget.ts): what counts as loaded at start, when a build fails, and that every build checks it.
// The budget itself is measured; see the comment in bundleBudget.ts.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { entryBudgets, entryProblems, notOnPhoneModule, notOnPhoneParts, overBudget, remoteBudget, startBudget, startBudgetPlugin, startBytes,
  type BuiltFile } from "./bundleBudget";
import { lazyStyleFiles, styleFiles } from "./test/styles";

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

  it("keeps the phone page's budget near its measured build (lane BUD, all lanes merged: JS 1,651,521, CSS 558,281)", () => {
    // The CSS was raised for the direct controls' stylesheets, the approval card's levels with the fit polish (FX4 + FIT)
    // the phone fit fixes (FF1-FF4, measured 562,278) and the media card's "⋯" button (0.31.1, measured 563,011) only
    // (bundleBudget.ts), and in 0.34 for the picker of an own timer length and the audio devices' compact rows (measured
    // 568,845) and for its polish (the ring's text, the shared "Eigene Zeit" cell, the sleep timer's grid with the fade-out
    // choice, the picker's two columns; measured 573,562) and for the clock designs (merged with the widget library:
    // measured JS 1,723,136, CSS 602,612) and for the hardware detail views merged on top (measured JS 1,757,189,
    // CSS 611,202) and the way on the road over a VPN (measured JS 1,764,829) and the 0.34 release texts (measured JS
    // 1,767,315) and the designable Standby with the devices' clock screen saver (measured JS 1,783,726, CSS 613,230)
    // and its calm cards on an own background (measured CSS 615,502) and for the reasons and texts of the host services
    // (measured JS 1,787,225) and the temperatures by part, the speed test's named failures and the controls' names
    // (measured JS 1,791,032) and for the prefixed
    // properties iOS 17 needs and the Glass design's solid surfaces (measured CSS 619,280) and for the 34 widgets' own cards
    // on phones and tablets (measured JS 2,063,991, CSS 697,305) and for the theme "Weihnachtsabend" with its drawings
    // (measured JS 2,084,934, CSS 702,051) and for the weather's sheet with its row of hours and the Discord menu of a device
    // (0.35.2, measured JS 2,092,167, CSS 712,214) and for the card of an update the PC has ready (0.35.2, measured JS
    // 2,101,488, CSS 714,989), with the covers a few at a time, and for the hover and focus rules that ask for the last
    // input (0.35.3, measured CSS 717,083) and for the photo of the pairing code and the way to the Home Screen on an iPhone
    // and iPad (0.36, measured JS 2,139,199, CSS 721,192) and for the steps of a shortcut with the question of a device
    // (0.36, measured JS 2,157,455, CSS 721,805) and for the HDR card (0.36, measured JS
    // 2,171,786, CSS 727,476) and for photos and files to the PC (0.36, measured JS
    // 2,198,825, CSS 734,950) and so that none of them is lost without a word (0.36, measured JS 2,203,794); and for the message about a capture that went wrong, and
    // for what a phone loads of the card "Vom Handy" (0.36, measured JS 2,211,064), and for the
    // symbols a button can carry (0.36, measured JS 2,218,157), and for names
    // that are not cut (0.36, measured JS 2,221,139), and for the steps
    // of the 0.36 tour, which profile.ts brings along (measured JS 2,225,113), and for a phone's own capture card
    // (0.36, measured JS 2,242,956), and for the switch for clips on a phone
    // (0.36, measured JS 2,247,981), and for the glass strength, the mixer's "Stumm" for both microphones and a media card without
    // the apps taken off it (measured JS 2,251,231); a further raise needs a measurement.
    expect(remoteBudget.js).toBeLessThanOrEqual(2_255_000);
    expect(remoteBudget.css).toBeLessThanOrEqual(736_000);
    expect(entryBudgets.remote).toMatchObject(remoteBudget);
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

  it("keeps rarely shown parts out of the start: the release notes and the styles of \"Problem melden\" (lane B15)", () => {
    // The release notes (about 80 kB) load when what's new or "Hilfe & Info" needs them (onboarding/releaseNotes.ts);
    // only type imports of whatsNew.ts are left in the interface's own files.
    const root = __dirname;
    const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "test" ? [] : sources(path);
      return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
    });
    const staticImports = sources(root).filter((file) => /^import (?!type )[^;]*from "[./]+(?:onboarding\/)?whatsNew";/m.test(readFileSync(file, "utf8")));
    expect(staticImports.map((file) => relative(root, file))).toEqual([]);
    expect(readFileSync(join(root, "onboarding", "releaseNotes.ts"), "utf8")).toContain('notOnPhone("onboarding/whatsNew.ts", () => import("./whatsNew"))');
    // The styles of "Problem melden", "Sicherheit & Kompatibilität" and the device preview come with their lazy parts, not
    // with the global stylesheets or the setup's (App.tsx imports setup.css for the setup's layer).
    const globals = readFileSync(join(root, "styles", "index.ts"), "utf8");
    for (const [css, part] of [["report.css", "report/ProblemReportPanel.tsx"], ["security.css", "SecurityPanel.tsx"], ["preview.css", "preview/PreviewFrame.tsx"]]) {
      expect(globals).not.toContain(`import "./${css}";`);
      expect(readFileSync(join(root, part), "utf8")).toMatch(new RegExp(`^import "(\\.\\./|\\./)styles/${css.replace(".", "\\.")}";$`, "m"));
    }
    expect(readFileSync(join(root, "onboarding", "setup.css"), "utf8")).not.toMatch(/\.security-/);
  });

  it("keeps the drawings of the theme \"Weihnachtsabend\" out of the start: they load when it first shows, with their styles", () => {
    const root = __dirname;
    const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "test" ? [] : sources(path);
      return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
    });
    const naming = (pattern: RegExp) => sources(root).filter((file) => pattern.test(readFileSync(file, "utf8"))).map((file) => relative(root, file));
    expect(naming(/^import (?!type )[^;]*from "[./]+XmasArt";/m)).toEqual([]);
    expect(naming(/import\("[./]+XmasArt"\)/)).toEqual(["Scenes.tsx"]);
    // The styles come with them, not with the global ones.
    expect(naming(/^import "[./]+xmasArt\.css";/m)).toEqual(["XmasArt.tsx"]);
  });

  it("keeps the settings window out of both starts: it loads when it opens, never on a phone (lane BUD)", () => {
    // The settings window and the sections only it shows (about 200 kB) are the PC's: a device never opens the
    // settings. PanelDialogs loads it through notOnPhone; nothing else imports it statically (tests import it directly).
    const root = __dirname;
    const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "test" ? [] : sources(path);
      return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
    });
    const staticUse = sources(root).filter((file) => {
      const text = readFileSync(file, "utf8");
      return /^import (?!type )[^;]*from "[./]+(?:dialogs\/)?SettingsDialog";/m.test(text) || /^export \{[^}]*\bSettingsDialog\b[^}]*\} from/m.test(text)
        || /^import \{[^}]*\bSettingsDialog\b[^}]*\} from "[./]+dialogs";/m.test(text);
    });
    expect(staticUse.map((file) => relative(root, file))).toEqual([]);
    expect(readFileSync(join(root, "shell", "PanelDialogs.tsx"), "utf8"))
      .toContain('notOnPhone("dialogs/SettingsDialog.tsx", () => import("../dialogs/SettingsDialog")');
    expect(notOnPhoneParts.map((p) => p.module)).toContain("dialogs/SettingsDialog.tsx");
    // Its "Hilfe & Info" content (PanelDialogs hands it to the window) loads the same way.
    expect(sources(root).filter((file) => /^import (?!type )[^;]*from "[./]+(?:onboarding\/)?HelpPanel";/m.test(readFileSync(file, "utf8")))
      .map((file) => relative(root, file))).toEqual([]);
    expect(readFileSync(join(root, "shell", "PanelDialogs.tsx"), "utf8"))
      .toContain('notOnPhone("onboarding/HelpPanel.tsx", () => import("../onboarding/HelpPanel")');
  });

  it("loads the setup steps' styles with the setup, not at start; the setup's layer, tour and hint cards stay (lane BUD)", () => {
    // styles/setup-steps.css holds the rules that only apply inside the setup's own steps; App.tsx keeps setup.css
    // for the layer shown while the setup loads and for the tour, hint cards, help and toasts it also styles.
    const root = __dirname;
    expect(readFileSync(join(root, "onboarding", "Setup.tsx"), "utf8")).toMatch(/^import "\.\.\/styles\/setup-steps\.css";$/m);
    expect(readFileSync(join(root, "App.tsx"), "utf8")).not.toContain("setup-steps.css");
    const start = readFileSync(join(root, "onboarding", "setup.css"), "utf8");
    const steps = readFileSync(join(root, "styles", "setup-steps.css"), "utf8");
    for (const selector of [".setup-frame {", ".connections-grid {", ".summary-step {"]) {
      expect(start).not.toContain(selector);
      expect(steps).toContain(selector);
    }
    for (const selector of [".setup.setup-pending {", ".tour-card {", ".hint-card {"]) expect(start).toContain(selector);
  });

  it("loads the settings window's own rules with the window, not at start (lane BUD follow-up)", () => {
    // styles/settings-window.css: rules only the window's files use, moved from the global sheets (and setup.css's
    // "Hilfe & Info" part); the window's shared rules stay global.
    const root = __dirname;
    expect(readFileSync(join(root, "dialogs", "SettingsDialog.tsx"), "utf8")).toMatch(/^import "\.\.\/styles\/settings-window\.css";$/m);
    const globals = styleFiles().map((file) => readFileSync(join(root, "styles", file), "utf8")).join("\n") + readFileSync(join(root, "onboarding", "setup.css"), "utf8");
    expect(styleFiles()).not.toContain("settings-window.css");
    const window = readFileSync(join(root, "styles", "settings-window.css"), "utf8");
    for (const selector of [".settings-side {", ".remote-device-list {", ".hotkey-row {", ".mode-rule {", ".help-chapters {"]) {
      expect(globals).not.toContain(`\n${selector}`);
      expect(window).toContain(`\n${selector}`);
    }
    for (const selector of [".settings-tabs > button {", ".help-actions {"]) expect(globals).toContain(selector);
  });

  it("names every stylesheet that loads with its part for the stylesheet tests (lazyStyleFiles)", () => {
    // Each file of src/styles that styles/index.ts leaves out loads with its part and is checked like the global ones.
    const root = __dirname;
    const own = readdirSync(join(root, "styles")).filter((file) => file.endsWith(".css") && !styleFiles().includes(file));
    expect([...lazyStyleFiles].sort()).toEqual(own.sort());
    for (const [css, part] of [["setup-steps.css", "onboarding/Setup.tsx"], ["settings-window.css", "dialogs/SettingsDialog.tsx"]])
      expect(readFileSync(join(root, part), "utf8")).toMatch(new RegExp(`^import "\\.\\./styles/${css.replace(".", "\\.")}";$`, "m"));
  });

  it("is checked by every build", () => {
    const config = readFileSync(join(__dirname, "..", "vite.config.ts"), "utf8");
    expect(config).toMatch(/import \{ startBudgetPlugin \} from "\.\/src\/bundleBudget\.ts";/);
    expect(config).toMatch(/plugins: \[[^\]]*startBudgetPlugin\(\)[^\]]*\]/);
  });
});

describe("what a phone never loads (R36)", () => {
  const src = "C:/build/emberdeck/src/ui/src/";
  const part = (fileName: string, bytes: number, facade: string | null, imports: string[] = [], dynamicImports: string[] = [], css: string[] = []): BuiltFile =>
    ({ type: "chunk", fileName, name: fileName === "assets/remote.js" ? "remote" : fileName, code: "x".repeat(bytes), isEntry: fileName === "assets/remote.js", imports, dynamicImports,
      facadeModuleId: facade, viteMetadata: { importedCss: new Set(css) } });

  it("leaves out exactly the listed loaders' own chunks; a chunk shared with device code still counts", () => {
    const built = bundle(
      part("assets/remote.js", 30, src + "remoteMain.tsx", [], ["assets/RemoteApp.js"]),
      part("assets/RemoteApp.js", 40, src + "remote/RemoteApp.tsx", ["assets/shared.js"],
        ["assets/Setup.js", "assets/Center.js", "assets/Weather.js", "assets/LookAlike.js"]),
      part("assets/shared.js", 1000, null, ["assets/both.js"]),
      // The setup: its own chunk, a library only it uses (left out with it), one the device code imports too (counts).
      part("assets/Setup.js", 5000, src + "onboarding/Setup.tsx", ["assets/qr.js", "assets/both.js", "assets/shared.js"], [], ["assets/setup.css"]),
      part("assets/qr.js", 700, null),
      part("assets/both.js", 90, null),
      part("assets/Center.js", 3000, src + "devices/studio/Studio.tsx"),
      // A dynamic import the phone may load: counts, also when its chunk is named like a listed one (never by name).
      part("assets/Weather.js", 300, src + "widgets/Weather.tsx"),
      part("assets/LookAlike.js", 200, src + "widgets/Setup.tsx"),
      asset("assets/setup.css", 400),
    );
    const counted = startBytes(built, "remote", true, notOnPhoneModule);
    expect(counted.files.sort()).toEqual(["assets/LookAlike.js", "assets/RemoteApp.js", "assets/Weather.js", "assets/both.js", "assets/remote.js", "assets/shared.js"]);
    expect(counted).toMatchObject({ js: 30 + 40 + 1000 + 90 + 300 + 200, css: 0 });
    // Without the rule everything counts, and the panel's start (no dynamic imports) is not touched by it.
    expect(startBytes(built, "remote", true).js).toBe(30 + 40 + 1000 + 90 + 300 + 200 + 5000 + 700 + 3000);
    expect(entryBudgets.remote.skip).toBe(notOnPhoneModule);
    expect(entryBudgets.index).toBe(startBudget);
  });

  it("still counts a listed part that device code imports statically", () => {
    const built = bundle(
      part("assets/remote.js", 30, src + "remoteMain.tsx", ["assets/Setup.js"], ["assets/Setup.js"]),
      part("assets/Setup.js", 5000, src + "onboarding/Setup.tsx"),
    );
    expect(startBytes(built, "remote", true, notOnPhoneModule).js).toBe(5030);
  });

  it("names modules by path below src, never by a part of a name", () => {
    expect(notOnPhoneModule("C:\\build\\emberdeck\\src\\ui\\src\\onboarding\\Setup.tsx")).toBe(true);
    expect(notOnPhoneModule(src + "devices/PairDialog.tsx")).toBe(true);
    for (const other of ["onboarding/SetupSteps.tsx", "xonboarding/Setup.tsx", "devices/studio/studio.css", "remote/RemoteApp.tsx"])
      expect(notOnPhoneModule(src + other)).toBe(false);
  });

  it("every listed part loads only through notOnPhone, with its own path", () => {
    const root = __dirname;
    const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "test" ? [] : sources(path);
      return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
    });
    const resolveModule = (from: string, spec: string) => {
      const base = resolve(dirname(from), spec);
      const found = [".tsx", ".ts", "/index.tsx", "/index.ts"].map((ext) => base + ext).find((file) => existsSync(file));
      return found ? relative(root, found).replace(/\\/g, "/") : null;
    };
    const guarded = new Map<string, number>();
    for (const file of sources(root)) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/import\(\s*["'](\.[^"']+)["']\s*\)/g)) {
        const module = resolveModule(file, match[1]);
        if (!module || !notOnPhoneModule("/src/" + module)) continue;
        // The loader is the second argument of notOnPhone(<the same path>, () => import(...)) on the same line.
        const line = text.slice(text.lastIndexOf("\n", match.index) + 1, match.index);
        expect(line, `${relative(root, file)}: import("${match[1]}") without notOnPhone`).toContain(`notOnPhone("${module}", () => `);
        guarded.set(module, (guarded.get(module) ?? 0) + 1);
      }
    }
    expect([...guarded.keys()].sort()).toEqual(notOnPhoneParts.map((p) => p.module).sort());
    for (const { why } of notOnPhoneParts) expect(why.length).toBeGreaterThan(10);
  });
});
