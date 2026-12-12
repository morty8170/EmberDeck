import { describe, expect, it } from "vitest";
import { defaultProfile, droppedFromNewerVersion, validateProfile } from "./profile";
import type { Profile } from "./types";

// After a downgrade the older version meets widget kinds, styles and dock entries it does not know. They are left out
// (and reported, so the original file is kept) instead of making the whole profile unreadable.
const newer = (change: (p: Profile) => void) => { const p = structuredClone(defaultProfile()); change(p); return JSON.parse(JSON.stringify(p)) as Profile; };

describe("profiles from a newer version", () => {
  it("leave out unknown widget kinds and keep the rest of the page", () => {
    const p = newer((q) => {
      const page = q.layouts.standard[0];
      page.widgets.push({ ...structuredClone(page.widgets[0]), id: "from-the-future", kind: "hologram" as never, x: 0, y: 5, w: 1, h: 1 });
    });
    const before = p.layouts.standard[0].widgets.length;
    const loaded = validateProfile(p);
    expect(loaded.layouts.standard[0].widgets).toHaveLength(before - 1);
    expect(loaded.layouts.standard[0].widgets.some((w) => w.id === "from-the-future")).toBe(false);
    expect(droppedFromNewerVersion(loaded)).toEqual(["widget:hologram"]);
  });

  it("fall back to the default style, card style and dock", () => {
    const loaded = validateProfile(newer((q) => {
      q.settings.style = "vaporwave" as never;
      q.settings.cardStyle = "liquid-chrome" as never;
      q.settings.dockItems = ["views", "teleporter" as never, "media", "settings"];
      q.layouts.standard[0].widgets[0].config.cardStyle = "liquid-chrome" as never;
    }));
    expect(loaded.settings.style).toBeUndefined();
    expect(loaded.settings.cardStyle).toBeUndefined();
    expect(loaded.settings.dockItems).toEqual(["views", "media", "settings"]);
    expect(loaded.layouts.standard[0].widgets[0].config.cardStyle).toBeUndefined();
    expect(droppedFromNewerVersion(loaded)).toEqual(["cardStyle:liquid-chrome", "style:vaporwave", "cardStyle:liquid-chrome", "dock:teleporter"]);
  });

  it("use the default dock when too little known is left", () => {
    const loaded = validateProfile(newer((q) => { q.settings.dockItems = ["teleporter" as never, "settings"]; }));
    expect(loaded.settings.dockItems).toContain("settings");
    expect(loaded.settings.dockItems!.length).toBeGreaterThanOrEqual(2);
  });

  it("still reject damaged profiles and report nothing for a normal one", () => {
    expect(() => validateProfile(newer((q) => { q.settings.dockItems = ["views", "media"]; }))).toThrow();
    expect(() => validateProfile(newer((q) => { q.layouts.standard[0].widgets[0].w = 99; }))).toThrow();
    expect(droppedFromNewerVersion(validateProfile(newer(() => {})))).toEqual([]);
  });
});
