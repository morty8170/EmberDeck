// "Problem melden" without the interface: the steps kept in memory follow the host's rules (own identifiers, short
// tokens, never a name somebody typed), error messages hand over the failed command as their key, a finding's guide
// opens one of the host's fixed pages, the settings search leads to the section, and every text has its English.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addBreadcrumb, breadcrumbLimit, clearBreadcrumbs, snapshot } from "./breadcrumbs";
import { errorKeyFor } from "./errorKey";
import { guidePage } from "./guides";
import { activeToasts, pushToast, type ToastItem } from "../toastQueue";
import { searchItems } from "../search";
import { settingIndex } from "../settingsSearch";
import { en } from "../locales/en";
import { enReport } from "../locales/en-report";
import { setLanguage, t } from "../i18n";

beforeEach(() => clearBreadcrumbs());
afterEach(() => setLanguage("de"));

describe("steps kept for the report (breadcrumbs)", () => {
  it("keeps own identifiers and short tokens with the time", () => {
    expect(addBreadcrumb("settings", "section", "ha", 1000)).toBe(true);
    expect(addBreadcrumb("nav", "page", 2, 2000)).toBe(true);
    expect(addBreadcrumb("host", "failed", "report.copySummary", 3000)).toBe(true);
    expect(addBreadcrumb("dialog", "open", undefined, 4000)).toBe(true);
    expect(snapshot()).toEqual([
      { at: 1000, area: "settings", key: "section", value: "ha" },
      { at: 2000, area: "nav", key: "page", value: "2" },
      { at: 3000, area: "host", key: "failed", value: "report.copySummary" },
      { at: 4000, area: "dialog", key: "open" },
    ]);
  });

  it("refuses names, paths, messages and odd identifiers, exactly like the host", () => {
    const refused: [string, string, string?][] = [
      ["nav", "page", "Mein Spielzimmer"], // a page name somebody typed (space)
      ["nav", "page", "Wohnzimmer/Licht"],
      ["host", "failed", "C:\\Users\\<user>\\file.txt"],
      ["ui", "error", "TypeError: x is undefined"],
      ["nav", "page", "x".repeat(41)],
      ["Settings", "section", "ha"], // upper case
      ["settings", "-section", "ha"], // must start with a letter or digit
      ["a".repeat(41), "key", "v"],
      ["settings", "sec tion", "ha"],
      ["nav", "page", "Seite_ä"],
    ];
    for (const [area, key, value] of refused) expect(addBreadcrumb(area, key, value), `${area} ${key} ${value}`).toBe(false);
    expect(snapshot()).toEqual([]);
    expect(addBreadcrumb("a".repeat(40), "k".repeat(40), "v".repeat(40))).toBe(true);
  });

  it("holds the last 50 steps, oldest first, and counts a quick repeat once", () => {
    for (let i = 0; i < 70; i++) addBreadcrumb("nav", "page", i, i * 2000);
    const kept = snapshot();
    expect(kept).toHaveLength(breadcrumbLimit);
    expect(kept[0].value).toBe("20");
    expect(kept.at(-1)!.value).toBe("69");
    clearBreadcrumbs();
    // React's development mode runs an effect twice: the same step within a second is kept once.
    addBreadcrumb("dialog", "open", "settings", 100);
    addBreadcrumb("dialog", "open", "settings", 300);
    addBreadcrumb("dialog", "open", "settings", 2000);
    expect(snapshot().map((c) => c.at)).toEqual([100, 2000]);
  });

  it("hands out copies, so a report cannot change what is kept", () => {
    addBreadcrumb("settings", "section", "ha", 1);
    snapshot()[0].value = "changed";
    expect(snapshot()[0].value).toBe("ha");
  });
});

describe("error messages and the report", () => {
  it("name the failed action by its command, in the report's key form", () => {
    expect(errorKeyFor("ha.configure")).toBe("ha.configure");
    expect(errorKeyFor("report.copySummary")).toBe("report.copysummary");
    expect(errorKeyFor("init")).toBe("init");
    expect(errorKeyFor("")).toBeUndefined();
    expect(errorKeyFor("x".repeat(60))).toHaveLength(40);
  });

  it("keep an error with its report button as long as a message with a button, and before plain notes", () => {
    let q: ToastItem[] = [];
    q = pushToast(q, "Fehler beim Speichern", null, 0, 1, "ha.configure");
    q = pushToast(q, "Hinweis", null, 0, 2);
    expect(activeToasts(q, 8000).map((x) => x.text)).toEqual(["Fehler beim Speichern"]);
    for (let i = 0; i < 4; i++) q = pushToast(q, `Notiz ${i}`, null, 10 + i, 3 + i);
    expect(q[0]).toMatchObject({ text: "Fehler beim Speichern", errorKey: "ha.configure" });
    // The same error again keeps its key and counts.
    q = pushToast(q, "Fehler beim Speichern", null, 50, 9, "ha.configure");
    expect(q[0]).toMatchObject({ count: 2, errorKey: "ha.configure" });
    expect(pushToast([], "Gespeichert", null, 0, 1)[0].errorKey).toBeUndefined();
  });
});

describe("guides of a finding", () => {
  it("open the host's fixed page in the interface language", () => {
    expect(guidePage("docs/windows-security.md#smart-app-control", "en")).toBe("guide-security");
    expect(guidePage("docs/windows-security.md#smart-app-control", "de")).toBe("guide-security-de");
    expect(guidePage("docs/integrations.md#home-assistant", "de")).toBe("guide-ha-de");
    expect(guidePage("integrations.md#discord", "en")).toBe("guide-discord");
    expect(guidePage("docs/integrations.md#games-and-fps", "en")).toBe("guide-steamgriddb");
  });
  it("open the other listed guides by file and heading", () => {
    expect(guidePage("docs/troubleshooting.md#reporting-a-problem", "de")).toBe("doc:troubleshooting.md#reporting-a-problem");
    expect(guidePage("docs/getting-started.md#what-you-need", "en")).toBe("doc:getting-started.md#what-you-need");
  });
  it("have no page for unknown guides (the path stays visible instead)", () => {
    expect(guidePage("docs/PRIVACY.md#x", "en")).toBeNull();
    expect(guidePage("docs/troubleshooting.md#A B", "en")).toBeNull();
    expect(guidePage("https://example.com/docs/windows-security.md", "en")).toBeNull();
    expect(guidePage(null, "de")).toBeNull();
  });
});

describe("settings search", () => {
  const hit = (query: string) => searchItems(settingIndex, query, (e) => `${t(e.label)} ${e.label} ${e.words ?? ""}`)[0];
  it("leads problem words to Problem melden", () => {
    for (const query of ["Problem melden", "Fehlerbericht", "Diagnose", "Bericht", "Log", "Absturz"])
      expect(hit(query)?.tab, query).toBe("report");
  });
  it("also in English", () => {
    setLanguage("en");
    expect(hit("Report a problem")?.tab).toBe("report");
    expect(hit("crash")?.tab).toBe("report");
  });
});

describe("texts of Problem melden", () => {
  // Every t()/msg() text in the report folder (and the tab) has its English in the catalog; the global check is
  // i18n.test.ts, this one names the report's own file.
  const sources = readdirSync(__dirname).filter((name) => /\.tsx?$/.test(name) && !/\.test\./.test(name)).map((name) => readFileSync(join(__dirname, name), "utf8"));
  const texts = sources.flatMap((src) => [...src.matchAll(/\b(?:t|msg)\(\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`) as string));
  it("are all translated", () => {
    expect(texts.length).toBeGreaterThan(40);
    expect(texts.filter((text) => !(text in en))).toEqual([]);
  });
  it("keep their English in en-report.ts, without German letters", () => {
    expect(Object.values(enReport).filter((english) => /[äöüÄÖÜß]/.test(english))).toEqual([]);
    expect(en["Problem melden"]).toBe("Report a problem");
    expect(en["Ursache finden, Bericht für Discord"]).toBe("Find the cause, report for Discord");
  });
});
