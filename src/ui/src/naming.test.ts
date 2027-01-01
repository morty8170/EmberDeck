// One name for one thing (DESIGN_SYSTEM.md, "Benennung"): the dock button, the window and the widget of the AI agents
// are all "KI-Center" / "AI Center", account limits are "Kontolimits". And one colour for input fields: setup and
// guide pages used to show navy fields next to the warm surfaces of the dialogs.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage, t } from "./i18n";
import { en } from "./locales/en";
import { enHost } from "./locales/en-host";
import { widgetCatalog } from "./profile";
import { dockLabels } from "./types";
import { cssRules } from "./test/cssRules";
import { readStyles } from "./test/styles";

const read = (file: string) => readFileSync(join(__dirname, file), "utf8");
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return e.name === "locales" ? [] : sources(join(dir, e.name));
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [];
  });
}
afterEach(() => setLanguage("de"));

describe("names of the AI Center", () => {
  it("are the same for dock button, window and widget, in both languages", () => {
    expect(read("agents/lazyCenter.tsx")).toContain('title={t("KI-Center")}');
    expect(read("agents/Rail.tsx")).toContain('<span>{t("KI-Center")}</span>');
    expect(widgetCatalog.agents.name).toBe("KI-Center");
    expect(dockLabels.agents).toBe("KI-Center");
    setLanguage("en");
    expect([dockLabels.agents, t(widgetCatalog.agents.name), t("KI-Center")]).toEqual(["AI Center", "AI Center", "AI Center"]);
  });

  it("leave no older name in the interface or the host messages", () => {
    const old = /AI Development|Agent-Center|Accountlimit/;
    const ui = sources(__dirname).filter((file) => old.test(readFileSync(file, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "")));
    expect(ui.map((file) => file.slice(__dirname.length + 1))).toEqual([]);
    expect(Object.keys(en).filter((key) => old.test(key) || old.test(en[key]))).toEqual([]);
    const host = readFileSync(join(__dirname, "../../EmberDeck/Agents/ClaudeTelemetry.cs"), "utf8");
    expect(host).toContain("Resetzeit im KI-Center.");
    expect(host).not.toContain("Agent-Center");
    expect(enHost["Claude meldet 100 % Nutzung. Resetzeit im KI-Center."]).toBe("Claude reports 100% usage. Reset time in the AI Center.");
  });
});

describe("input fields", () => {
  const css = readStyles();
  it("take their colour from one token that follows the surface", () => {
    // On a card and in a sheet: the well of everything that can be pressed (design/dashboard.css), with a visible edge.
    expect(css).toMatch(/input:not\(\[type=range\]\):not\(\[type=checkbox\]\):not\(\[type=color\]\), select \{[^}]*background-color: var\(--field-fill, var\(--well\)\); border-color: var\(--field-edge, /);
    // Dialogs: two tokens of the design layer, set once for every dialog (the refused value changes the edge token only,
    // designLayer.test.ts).
    const dialog = cssRules(css).filter((r) => r.declarations.some((d) => d.prop === "--field-fill"));
    expect(dialog.map((r) => [r.selector, r.declarations.find((d) => d.prop === "--field-fill")!.value])).toEqual([[":root[data-ultra] .app .dialog", "var(--p-well)"]]);
  });

  it("no longer use the navy of the old shell, and the surface is not set to navy any more", () => {
    expect(css).not.toContain("#111f31");
    expect([...css.matchAll(/--surface:\s*([^;]+);/g)].map((m) => m[1])).toEqual(["#242025"]);
  });
});
