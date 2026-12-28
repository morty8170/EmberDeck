// An update keeps everything a person set up: complete profiles as 0.34 and 0.33 saved them (test/savedProfiles.ts) come
// back unchanged from loading, a backup, a switch and an import, except for the migration state and the raster (every card
// at the same place in finer cells, finePages.ts), and the choice between the designs Classic and Glass stays open. Resets
// and an unreadable profile never make that choice either.
import { describe, expect, it } from "vitest";
import { everyPageFine } from "./finePages";
import { toFinePage } from "./gridUnit";
import { keepDeviceSettings, shareableProfile } from "./profileShare";
import { defaultProfile, loadRepairedProfile, loadSavedProfile, profileSchema, validateProfile, widgetCatalog } from "./profile";
import { applyPreset, presetById } from "./onboarding/presets";
import { firstRunProfile } from "./onboarding/state";
import { profile033, profile034 } from "./test/savedProfiles";
import { applyStyle, applyTheme } from "./themes";
import type { Page, Profile, WidgetKind } from "./types";

/** What the host hands over: the file's JSON, without a trace of undefined fields. */
const file = (profile: Profile) => JSON.parse(JSON.stringify(profile)) as Profile;
const without = (profile: Profile, change: (p: Profile) => void) => { const p = structuredClone(profile); change(p); return p; };
/** The same profile after the update: its migration state, and its pages in the finer raster. */
const updated = (profile: Profile, change: (p: Profile) => void = () => undefined) => without(profile, (p) => { p.settings.schema = profileSchema; everyPageFine(p); change(p); });
const noDesign = (profile: Profile) => expect("interfaceDesign" in profile.settings, "the design stays unchosen").toBe(false);

describe("an update keeps the profile", () => {
  it("0.34: nothing changes but the migration state and the raster", () => {
    const saved = file(profile034());
    for (const loaded of [loadSavedProfile(file(saved)), loadRepairedProfile(file(saved)).profile]) {
      expect(file(loaded)).toEqual(updated(saved));
      noDesign(loaded);
    }
    expect(loadRepairedProfile(file(saved)).repairs).toEqual([]);
  });

  it("0.33: only the migration state, the raster and the marker of the offered tours are new", () => {
    const saved = file(profile033());
    const { profile: loaded, repairs } = loadRepairedProfile(file(saved));
    expect(repairs).toEqual([]);
    expect(loaded.settings.schema).toBe(profileSchema);
    // Migration 6 is older than 0.33: a night dimming switched on again since then stays on.
    expect(loaded.deviceLayouts![0].standby!.dimNight).toBe(true);
    expect(file(loaded)).toEqual(updated(saved, (p) => { p.settings.onboarding!.toursOffered = []; }));
    noDesign(loaded);
  });

  it("a device page the old editor left as a strip of tiny cards follows its upright side turned, and only that page", () => {
    // Three cards at the smallest sizes of 0.34 side by side, arranged large upright (oldStrips.ts, migration 10).
    const strip = { id: "phone-2", name: "Desk", widgets: [
      { id: "p-timer", kind: "timer" as const, x: 0, y: 0, w: 2, h: 2, portrait: { x: 0, y: 0, w: 6, h: 4 }, config: { timerRepeat: true } },
      { id: "p-controls", kind: "controls" as const, x: 2, y: 0, w: 3, h: 2, portrait: { x: 0, y: 4, w: 6, h: 4 }, config: { cardStyle: "solid" as const } },
      { id: "p-limits", kind: "limits" as const, x: 5, y: 0, w: 3, h: 2, portrait: { x: 0, y: 8, w: 6, h: 4 }, config: {} },
    ] };
    const own = { id: "phone-1", name: "Bed", widgets: [{ id: "p-clock", kind: "clock" as const, x: 2, y: 0, w: 5, h: 6, portrait: { x: 0, y: 0, w: 6, h: 5 }, config: {} }] };
    const saved = file(without(profile034(), (p) => { p.deviceLayouts!.push({ id: "layout-own-phone", name: "Own phone", form: "phone", mode: "custom", hidden: [], pages: [own, strip] }); }));
    const { profile: loaded, repairs } = loadRepairedProfile(file(saved));
    expect(repairs).toEqual([]);
    const layout = loaded.deviceLayouts!.at(-1)!, cards = layout.pages![1].widgets;
    // Larger in landscape, remembered for the way back; upright places, settings and the page beside it as they were.
    expect(cards.every((card, i) => card.w * card.h > 4 * strip.widgets[i].w * strip.widgets[i].h)).toBe(true);
    expect(Object.keys(layout.widened!).sort()).toEqual(["p-controls", "p-limits", "p-timer"]);
    expect(file(loaded)).toEqual(updated(saved, (p) => {
      const changed = p.deviceLayouts!.at(-1)!;
      changed.widened = layout.widened;
      changed.pages![1].widgets.forEach((card, i) => { const { x, y, w, h } = cards[i]; Object.assign(card, { x, y, w, h }); });
      changed.pages![1].follow = "landscape";
    }));
    // Once: put back as it was, the next start leaves it.
    const back = file(without(loaded, (p) => { p.deviceLayouts!.at(-1)!.pages![1] = toFinePage<Page>(strip); delete p.deviceLayouts!.at(-1)!.widened; }));
    expect(file(loadSavedProfile(file(back)))).toEqual(back);
  });

  it("loading again, and saving in between, changes nothing more", () => {
    for (const saved of [profile034(), profile033()]) {
      const once = file(loadSavedProfile(file(saved)));
      expect(() => validateProfile(file(once))).not.toThrow();
      expect(file(loadSavedProfile(file(once)))).toEqual(once);
    }
  });

  it("cards at the smallest sizes of 0.34 keep their size, coarse and fine", () => {
    // The minimum sizes of 0.34 (width × height, 12 × 6); fine pages allowed 3 rows for the kinds named there.
    const small: Partial<Record<WidgetKind, [number, number]>> = { game: [3, 2], clock: [2, 2], weather: [2, 2], sensors: [3, 2], media: [3, 2], mixer: [3, 2], controls: [3, 2], agents: [4, 3],
      shortcuts: [3, 1], oled: [2, 2], discord: [3, 2], notifications: [3, 2], limits: [3, 2], audiodevices: [3, 2], homecontrols: [3, 2], network: [2, 2], timer: [2, 2], calendar: [3, 2],
      windows: [3, 2], volume: [2, 2], micmute: [2, 2], dnd: [2, 2], custom: [2, 2], power: [2, 2], notes: [2, 2], checklist: [2, 2], photos: [2, 2], storage: [2, 2], batteries: [2, 2],
      powerplan: [2, 2], news: [3, 1], markets: [2, 2], github: [2, 2], friends: [3, 2] };
    const fineRows: Partial<Record<WidgetKind, number>> = { clock: 3, sensors: 3, network: 3, volume: 3, micmute: 3, dnd: 3 };
    // The kinds that came later (0.36) have no size of 0.34 to keep.
    const later: WidgetKind[] = ["hdr", "capture", "phone"];
    expect([...Object.keys(small), ...later].sort()).toEqual(Object.keys(widgetCatalog).sort());
    const custom = { custom: { layout: "row" as const, blocks: [{ id: "b", type: "value" as const, label: "Ping", source: { kind: "network" as const, field: "ping" as const } }] } };
    const saved = profile034();
    const kinds = Object.keys(small) as WidgetKind[];
    // One view holds at most twelve pages: four cards on a page, the fine twin of each page in another view.
    const pages = (fine: boolean) => Array.from({ length: Math.ceil(kinds.length / 4) }, (_, page) => ({ id: `${fine ? "fine" : "coarse"}${page}`, name: `Page ${page}`, ...(fine ? { fine: true as const } : {}),
      widgets: kinds.slice(page * 4, page * 4 + 4).map((kind, i) => { const [w, h] = small[kind]!, unit = fine ? 2 : 1; return { id: `${fine ? "fine" : "coarse"}-${kind}`, kind, x: (i % 2) * 6 * unit, y: Math.floor(i / 2) * 3 * unit,
        w: w * unit, h: fine ? fineRows[kind] ?? h * 2 : h, config: kind === "custom" ? custom : {} }; }) }));
    saved.layouts.standard = pages(false);
    saved.layouts.media = pages(true);
    const { profile, repairs } = loadRepairedProfile(file(saved));
    expect(repairs).toEqual([]);
    expect(file(profile).layouts).toEqual(updated(file(saved)).layouts);
  });
});

describe("the choice between Classic and Glass stays open", () => {
  it("an import keeps the file's look and brings no design of its own", () => {
    const mine = loadSavedProfile(file(profile034()));
    for (const exported of [profile034(), shareableProfile(profile034()), profile033()]) {
      const { profile } = keepDeviceSettings(loadRepairedProfile(file(exported)).profile, mine);
      noDesign(profile);
      expect(profile.settings.cardStyle).toBe("outline");
      expect(profile.settings.colors).toEqual(profile034().settings.colors);
    }
    const glass = profile034();
    glass.settings.interfaceDesign = "glass";
    expect(loadRepairedProfile(file(shareableProfile(glass))).profile.settings.interfaceDesign).toBe("glass");
  });

  it("choosing a theme or an own theme never chooses a design, and keeps the one chosen", () => {
    for (const design of [undefined, "glass", "classic"] as const) {
      const p = profile034();
      if (design) p.settings.interfaceDesign = design;
      applyStyle(p.settings, "cozy", "dark");
      applyTheme(p.settings, p.settings.themes![1].values);
      expect(p.settings.interfaceDesign).toBe(design);
    }
  });

  it("a reset of the pages keeps it; starting over leaves it to the setup", () => {
    const p = profile034();
    p.settings.interfaceDesign = "glass";
    expect(applyPreset(p, presetById("balanced")!, new Set(), "replace").settings.interfaceDesign).toBe("glass");
    noDesign(applyPreset(profile034(), presetById("balanced")!, new Set(), "replace"));
    noDesign(firstRunProfile("en"));
    noDesign(defaultProfile());
  });

  it("an unknown design of a newer version falls back to no choice, and nothing else is touched", () => {
    const saved = file(profile034());
    (saved.settings as { interfaceDesign?: string }).interfaceDesign = "crystal";
    const { profile, repairs } = loadRepairedProfile(file(saved));
    expect(repairs).toEqual(["setting:interfaceDesign"]);
    expect(profile.settings.interfaceDesign).toBeUndefined();
    expect(file(profile)).toEqual(updated(file(profile034())));
  });
});
