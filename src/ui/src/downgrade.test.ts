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
