import { describe, expect, it } from "vitest";
import { emptyStart, isBare } from "../editor/emptyStart";
import { defaultProfile, validateProfile, widgetCatalog } from "../profile";
import { cardShortcuts } from "../shortcutCards";
import type { Snapshot } from "../types";
import { allCapabilities, applyPreset, capabilitiesFrom, combinedPreset, presetById, presetPages, presets, recommend, type Capability } from "./presets";

const none = new Set<Capability>();

describe("dashboard presets", () => {
  it("has a small set with unique ids and a blank canvas", () => {
    expect(presets.length).toBeGreaterThanOrEqual(6);
    expect(presets.length).toBeLessThanOrEqual(12);
    expect(new Set(presets.map((p) => p.id)).size).toBe(presets.length);
    expect(presetById("blank")!.pages[0]).toEqual([]);
  });

  it("every preset yields a valid profile with and without optional integrations", () => {
    for (const preset of presets)
      for (const caps of [allCapabilities(), none]) {
        const profile = applyPreset(defaultProfile(), preset, caps, "replace");
        expect(() => validateProfile(profile), `${preset.id}`).not.toThrow();
        for (const page of profile.layouts.standard)
          for (const w of page.widgets) {
            const spec = widgetCatalog[w.kind];
            expect(w.w).toBeGreaterThanOrEqual(spec.minW);
            expect(w.h).toBeGreaterThanOrEqual(spec.minH);
          }
      }
  });

  it("shows filled cards, as the first start does: only a card somebody adds by hand starts empty", () => {
    const pages = [...Object.values(defaultProfile().layouts).flat(), ...presets.flatMap((preset) => [allCapabilities(), none].flatMap((caps) => presetPages(preset, caps)))], cards = pages.flatMap((page) => page.widgets).filter(({ kind }) => emptyStart(kind));
    expect(cards.length).toBeGreaterThan(5);
    for (const { kind, config } of cards) expect([kind, isBare(kind, config), kind === "shortcuts" ? cardShortcuts(defaultProfile().shortcuts, config).length > 0 : !!config.custom]).toEqual([kind, false, true]);
  });

  it("replaces widgets that need a missing integration with their fallback", () => {
    const pages = presetPages(presetById("smarthome")!, none);
    const kinds = pages.flatMap((p) => p.widgets.map((w) => w.kind));
    expect(kinds).not.toContain("homecontrols");
    expect(kinds).not.toContain("calendar");
    const withHa = presetPages(presetById("smarthome")!, new Set<Capability>(["ha", "weather"]));
    expect(withHa.flatMap((p) => p.widgets.map((w) => w.kind))).toContain("homecontrols");
  });

  it("replace only touches the Start pages; add appends and keeps existing pages", () => {
    const base = defaultProfile();
    base.settings.accent = "#123456";
    const replaced = applyPreset(base, presetById("gaming")!, none, "replace");
    expect(replaced.layouts.gaming).toEqual(base.layouts.gaming);
    expect(replaced.settings.accent).toBe("#123456");
    expect(replaced.layouts.standard[0].name).toBe("Gaming");
    const added = applyPreset(base, presetById("media")!, none, "add");
    expect(added.layouts.standard.length).toBe(base.layouts.standard.length + presetById("media")!.pages.length);
    expect(added.layouts.standard[0].id).toBe(base.layouts.standard[0].id);
  });

  it("never exceeds 12 pages when adding", () => {
    const base = defaultProfile();
    for (let i = 0; i < 11; i++) base.layouts.standard.push({ id: `p${i}`, name: `Seite ${i + 2}`, widgets: [] });
    const added = applyPreset(base, presetById("gaming")!, none, "add");
    expect(added.layouts.standard.length).toBe(12);
    expect(() => validateProfile(added)).not.toThrow();
  });

  it("does not mutate the profile it gets", () => {
    const base = defaultProfile();
    const before = JSON.stringify(base);
    applyPreset(base, presetById("monitor")!, none, "replace");
    expect(JSON.stringify(base)).toBe(before);
  });

  it("recommends by interest and combines several interests into one page each", () => {
    expect(recommend(["gaming"])[0].id).toBe("gaming");
    expect(recommend(["smarthome"])[0].id).toBe("smarthome");
    expect(recommend([])[0].id).toBe("balanced");
    const mix = combinedPreset(["gaming", "media"])!;
    expect(mix.pages.length).toBe(2);
    expect(combinedPreset(["gaming"])).toBeNull();
    expect(() => validateProfile(applyPreset(defaultProfile(), mix, none, "replace"))).not.toThrow();
  });

  it("reads capabilities from the live snapshot and settings", () => {
    const snapshot = { haStatus: "Verbunden", codex: { status: "Verbunden", sessions: [] }, claude: { status: "idle", installed: false, sessions: [] }, discord: { ready: true } } as unknown as Snapshot;
    const settings = { ...defaultProfile().settings, weather: { enabled: true, name: "x", latitude: 1, longitude: 1, unit: "celsius" as const } };
    const caps = capabilitiesFrom(snapshot, settings);
    expect([...caps].sort()).toEqual(["codex", "discord", "ha", "weather"]);
    const empty = capabilitiesFrom({ haStatus: "Nicht eingerichtet", codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "", sessions: [] } } as unknown as Snapshot, defaultProfile().settings);
    expect(empty.size).toBe(0);
  });
});
