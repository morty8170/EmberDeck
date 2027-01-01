import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "./locales/en";
import { defaultProfile, newWidget, widgetCatalog } from "./profile";
import { setLanguage } from "./i18n";
import { cardFor, searchSettings, settingHomes, settingIndex, type SettingKey } from "./settingsSearch";

// The search scrolls to a control by finding its label on the page: a label that is renamed in the interface but not
// here would break that silently. Every label must still start a text the interface shows (a string literal outside
// this index, e.g. t("Monitorhelligkeit:") or label="Sprache · Language") and have its English text.
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "locales" ? [] : sources(path);
    return /\.tsx?$/.test(e.name) && !/\.test\.ts$/.test(e.name) && e.name !== "settingsSearch.ts" ? [path] : [];
  });
}
const shown = sources(__dirname).map((file) => readFileSync(file, "utf8")).join("\n");

describe("settings search index", () => {
  it("names only labels the interface shows, with an English text", () => {
    const missing = settingIndex.filter((e) => !shown.includes(`"${e.label}`) || !(e.label in en)).map((e) => e.label);
    expect(missing).toEqual([]);
  });
  it("finds the settings that were missing before (formats, profiles, backups, quick switches, pop-ups)", () => {
    for (const label of ["Formate", "Uhrzeit", "Ping-Ziel", "Profile", "Automatische Sicherungen", "Schnellschalter", "Anzeigedauer der Pop-ups", "Kartenstil"])
      expect(settingIndex.some((e) => e.label === label), label).toBe(true);
  });
  it("finds what one calls a recording of the screen and its sound, in both languages", () => {
    for (const word of ["Ton", "Mikrofon", "Bildschirmaufnahme", "sound", "microphone", "screen recording"])
      expect(settingIndex.filter((e) => e.tab === "capture" && `${e.label} ${e.words}`.toLowerCase().split(/\s+/).join(" ").includes(word.toLowerCase())).length, word).toBeGreaterThan(0);
  });
  it("has each label once per section or card", () => {
    const keys = settingIndex.map((e) => `${e.tab ?? e.widget}:${e.label}`);
    expect(new Set(keys).size).toBe(keys.length);
    // An entry is either in a section or on a card, never both or neither.
    expect(settingIndex.filter((e) => !e.tab === !e.widget).map((e) => e.label)).toEqual([]);
  });
});

// Discord 1581462048297062605: "Freigaben externer Claude-Sitzungen am Panel beantworten" and "Claude-Limits automatisch
// aktualisieren" existed only in the KI-Center, and the settings search did not know them. Every global option now has
// a place in the settings, and the index names it there (settingsReach.test.tsx renders each place).
describe("every global option is in the settings and found by the search", () => {
  const indexed = (key: SettingKey) => settingIndex.filter((e) => e.keys?.includes(key));
  it("places each profile setting with a control in a settings section the index names", () => {
    const tabs = new Set(settingIndex.flatMap((e) => (e.tab ? [e.tab] : [])));
    const wrong = (Object.entries(settingHomes) as [SettingKey, string | null][])
      .filter(([, home]) => home !== null && home !== "content")
      .filter(([key, home]) => !tabs.has(home!) || !indexed(key).some((e) => e.tab === home))
      .map(([key, home]) => `${key} → ${home}`);
    expect(wrong).toEqual([]);
  });
  it("points the index at the section settingHomes names, and knows only real settings", () => {
    const wrong = settingIndex.flatMap((e) => (e.keys ?? []).filter((key) => settingHomes[key] !== e.tab).map((key) => `${e.label}: ${key}`));
    expect(wrong).toEqual([]);
  });
  it("covers every setting of a profile, so a new one has to be placed", () => {
    // defaultProfile has the required settings; settingHomes is typed with every key, optional ones included.
    for (const key of Object.keys(defaultProfile().settings)) expect(key in settingHomes, key).toBe(true);
  });
  it("puts the AI options of the KI-Center into Einstellungen → KI-Agenten", () => {
    expect(settingHomes.claudeLimitsAuto).toBe("agents");
    expect(settingHomes.claudeTurnNotices).toBe("agents");
    // Options kept by the host (Claude's own settings, Windows): no profile key, but a place and a search entry.
    const hostOptions: [string, string][] = [
      ["Gespräche hier zeigen", "agents"],
      ["Freigaben hier beantworten", "agents"],
      ["EmberDeck mit Windows starten", "display"],
      ["Home Assistant verbinden", "ha"],
    ];
    for (const [label, tab] of hostOptions) expect(settingIndex.some((e) => e.label === label && e.tab === tab), label).toBe(true);
  });
  it("finds the connection of Codex and Claude Code by what people type, and the options by their former names", () => {
    const first = (query: string) => { const [hit] = searchSettings(query); return `${hit?.tab}: ${hit?.label}`; };
    for (const language of ["de", "en"] as const) {
      setLanguage(language);
      for (const query of ["Codex", "Codex verbinden", "connect Codex", "Codex anmelden", "ChatGPT", "install Codex"]) expect(first(query), query).toBe("agents: Codex");
      for (const query of ["Claude Code", "Claude Code installieren", "Claude sign in"]) expect(first(query), query).toBe("agents: Claude Code");
      for (const [former, now] of [["Lokales Claude anbinden", "Gespräche hier zeigen"], ["Connect local Claude", "Gespräche hier zeigen"], ["Anbindung entfernen", "Gespräche hier zeigen"], ["Jede Antwort beobachteter Sitzungen melden", "Bei jeder Antwort melden"],
        ["Freigaben externer Claude-Sitzungen am Panel beantworten", "Freigaben hier beantworten"], ["Claude-Limits automatisch aktualisieren", "Limits von selbst aktualisieren"]]) expect(first(former), former).toBe(`agents: ${now}`);
    }
    setLanguage("de");
  });
  it("finds where EmberDeck shows and the phone and tablet options, which the host keeps instead of the profile", () => {
    expect(settingIndex.find((e) => e.label === "EmberDeck zeigen auf")?.tab).toBe("display");
    for (const label of ["Handy & Tablet", "Gekoppelte Geräte", "Firewall-Freigabe", "Unsichtbar im Infobereich starten", "Port"])
      expect(settingIndex.some((e) => e.label === label && e.tab === "remote"), label).toBe(true);
    // remote.json and remote-devices.bin, never profile.json: a profile switch or import must not switch them on.
    expect(settingIndex.filter((e) => (e.tab === "remote" || e.label === "EmberDeck zeigen auf") && e.keys?.length)).toEqual([]);
    expect(Object.values(settingHomes)).not.toContain("remote");
  });
  it("gives the global lists made elsewhere a place too (audio profiles, game library)", () => {
    expect(indexed("audioProfiles").map((e) => e.tab)).toEqual(["automation"]);
    expect(indexed("games").map((e) => e.tab)).toEqual(["integrations"]);
  });
});

describe("options of a single card", () => {
  const cardSources = ["dialogs/WidgetSettings.tsx", "dialogs/SensorOptions.tsx", "dialogs/HomeEntities.tsx", "dialogs/MusicAppsChoice.tsx", "FeatureSettings.tsx", "clock/ClockSettings.tsx", "phone/PhoneSettings.tsx", "phone/ReceivedFolder.tsx"].map((file) => readFileSync(join(__dirname, file), "utf8")).join("\n");
  it("are found by the search with the card they belong to, labelled as the card's settings show them", () => {
    const cards = settingIndex.filter((e) => e.widget);
    expect(cards.length).toBeGreaterThan(20);
    const wrong = cards.filter((e) => (e.widget !== "card" && !(e.widget! in widgetCatalog)) || !cardSources.includes(`t("${e.label}`)).map((e) => `${e.widget}: ${e.label}`);
    expect(wrong).toEqual([]);
  });
  it("lead to the first card of that kind on the Start pages, or to none", () => {
    const clock = newWidget("clock", 0, 0), mixer = newWidget("mixer", 4, 0);
    const pages = [{ id: "a", name: "A", widgets: [clock] }, { id: "b", name: "B", widgets: [mixer] }];
    expect(cardFor(pages, "mixer")).toBe(mixer.id);
    expect(cardFor(pages, "card")).toBe(clock.id);
    expect(cardFor(pages, "oled")).toBeNull();
    expect(cardFor([{ id: "c", name: "C", widgets: [] }], "card")).toBeNull();
  });
});
