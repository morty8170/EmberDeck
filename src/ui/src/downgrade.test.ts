import { describe, expect, it } from "vitest";
import { defaultProfile, loadRepairedProfile, validateProfile } from "./profile";
import type { Profile } from "./types";

// After a downgrade the older version meets widget kinds, styles and dock entries it does not know. Loading leaves them
// out (and reports them, so the original file is kept) instead of making the whole profile unreadable; saving and
// editing stay strict.
const newer = (change: (p: Profile) => void) => { const p = structuredClone(defaultProfile()); change(p); return JSON.parse(JSON.stringify(p)) as Profile; };

describe("profiles from a newer version", () => {
  it("leave out unknown widget kinds and keep the rest of the page", () => {
    const p = newer((q) => {
      const page = q.layouts.standard[0];
      page.widgets.push({ ...structuredClone(page.widgets[0]), id: "from-the-future", kind: "hologram" as never, x: 0, y: 5, w: 1, h: 1 });
    });
    const before = p.layouts.standard[0].widgets.length;
    const { profile, repairs } = loadRepairedProfile(p);
    expect(profile.layouts.standard[0].widgets).toHaveLength(before - 1);
    expect(profile.layouts.standard[0].widgets.some((w) => w.id === "from-the-future")).toBe(false);
    expect(repairs).toEqual(["widget:hologram"]);
  });

  it("fall back to the default style, card style and dock, and keep a widget with an unknown card style", () => {
    const p = newer((q) => {
      q.settings.style = "vaporwave" as never;
      q.settings.cardStyle = "liquid-chrome" as never;
      q.settings.dockItems = ["views", "teleporter" as never, "media", "settings"];
      q.layouts.standard[0].widgets[0].config.cardStyle = "liquid-chrome" as never;
    });
    const widgets = p.layouts.standard[0].widgets.length;
    const { profile, repairs } = loadRepairedProfile(p);
    expect(profile.settings.style).toBeUndefined();
    expect(profile.settings.cardStyle).toBeUndefined();
    expect(profile.settings.dockItems).toEqual(["views", "media", "settings"]);
    expect(profile.layouts.standard[0].widgets).toHaveLength(widgets);
    expect(profile.layouts.standard[0].widgets[0].config.cardStyle).toBeUndefined();
    expect(repairs).toEqual(expect.arrayContaining(["setting:style", "setting:cardStyle", "setting:dockItems"]));
  });

  it("lose only the look they do not know: a new theme with its scene, particles and logo, also for a view and in own themes", () => {
    // What a profile with the theme of a newer version looks like to this one (0.35 added "xmas" with the scene "xmas", the
    // particles "glitter" and the logo "bauble"; an older version meets those the same way).
    const p = newer((q) => {
      const s = q.settings;
      Object.assign(s, { style: "carnival", background: "carnival", accent: "#f2c469", radius: 24, decor: { particles: "confetti", logo: "mask", amount: 3 } });
      s.modeThemes = { gaming: "preset:carnival" as never, media: "preset:winter", standby: "own-new" };
      const values = { accent: "#ffb47a", background: "dusk", backgroundBrightness: 1, backgroundTint: .5, backgroundDim: .1, transparency: .8, radius: 20, gap: 12 };
      s.themes = [{ id: "own-new", name: "Neu", values: { ...values, style: "carnival", background: "carnival" } as never }, { id: "own-old", name: "Alt", values: values as never }];
    });
    const { profile, repairs } = loadRepairedProfile(p), s = profile.settings;
    expect(s.style).toBeUndefined();
    expect(s.background).toBe(defaultProfile().settings.background);
    expect(s.decor?.particles).toBeUndefined();
    expect(s.themes?.map((t) => t.id)).toEqual(["own-old"]);
    expect(s.modeThemes).toEqual({ media: "preset:winter" });
    // Pages, widgets and every setting it knows stay.
    expect([s.accent, s.radius]).toEqual(["#f2c469", 24]);
    const cards = (q: Profile) => Object.entries(q.layouts).map(([view, pages]) => [view, pages.map((page) => [page.id, page.widgets.map((w) => w.id)])]);
    expect(cards(profile)).toEqual(cards(p));
    expect(repairs).toEqual(expect.arrayContaining(["setting:style", "setting:background", "setting:decor", "setting:themes", "setting:modeThemes"]));
    expect(repairs.every((what) => what.startsWith("setting:"))).toBe(true);
  });

  it("use the default dock when too little known is left", () => {
    const { profile } = loadRepairedProfile(newer((q) => { q.settings.dockItems = ["teleporter" as never, "settings"]; }));
    expect(profile.settings.dockItems).toContain("settings");
    expect(profile.settings.dockItems!.length).toBeGreaterThanOrEqual(2);
  });

  it("stay strict when saving and report nothing for a normal profile", () => {
    expect(() => validateProfile(newer((q) => { q.settings.style = "vaporwave" as never; }))).toThrow();
    expect(() => validateProfile(newer((q) => { q.layouts.standard[0].widgets[0].w = 99; }))).toThrow();
    expect(loadRepairedProfile(newer(() => {})).repairs).toEqual([]);
  });
});
