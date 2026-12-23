// Raised smallest widget sizes: saved layouts with a widget below the new minimum load without a repair notice; the
// widget grows in place where there is room, else moves to free room of its page or onto a new page.
import { describe, expect, it } from "vitest";
import { defaultProfile, loadRepairedProfile, loadSavedProfile, newWidget, overlaps, widgetCatalog, withMinimumSizes } from "./profile";
import { presets } from "./onboarding/presets";
import type { Profile, Widget, WidgetKind } from "./types";

const at = (kind: WidgetKind, x: number, y: number, w: number, h: number, id = kind): Widget => ({ ...newWidget(kind), id, x, y, w, h });
function profileWith(widgets: Widget[]): Profile {
  const p = defaultProfile();
  p.layouts.development = [{ id: "page-1", name: "Dashboard", widgets }];
  return p;
}
const noOverlap = (widgets: Widget[]) => widgets.every((a, i) => widgets.slice(i + 1).every((b) => !overlaps(a, b)));

describe("raised smallest sizes", () => {
  it("lets AI Development cards keep their main button: at least 4 × 2", () => {
    expect([widgetCatalog.agents.minW, widgetCatalog.agents.minH]).toEqual([4, 2]);
  });

  it("grows a smaller saved card in place, without a repair notice", () => {
    const { profile, repairs } = loadRepairedProfile(profileWith([at("agents", 0, 0, 3, 2), at("clock", 6, 0, 4, 3)]));
    expect(repairs).toEqual([]);
    const agents = profile.layouts.development[0].widgets.find((w) => w.kind === "agents")!;
    expect([agents.x, agents.y, agents.w, agents.h]).toEqual([0, 0, 4, 2]);
  });

  it("grows towards the left and up at the edge of the raster", () => {
    const loaded = loadSavedProfile(profileWith([at("agents", 9, 5, 3, 1)]));
    const agents = loaded.layouts.development[0].widgets[0];
    expect([agents.x, agents.y, agents.w, agents.h]).toEqual([8, 4, 4, 2]);
  });

  it("moves into free room of its page when its neighbours leave no room in place", () => {
    const widgets = [at("clock", 0, 0, 4, 3), at("agents", 4, 0, 3, 2), at("timer", 7, 0, 5, 3), at("notes", 0, 3, 6, 3)];
    const { profile, repairs } = loadRepairedProfile(profileWith(widgets));
    expect(repairs).toEqual([]);
    const page = profile.layouts.development[0].widgets;
    expect(page).toHaveLength(4);
    const agents = page.find((w) => w.kind === "agents")!;
    expect([agents.w, agents.h]).toEqual([4, 2]);
    expect([agents.x, agents.y]).toEqual([6, 3]);
    expect(noOverlap(page)).toBe(true);
  });

  it("goes onto a new page when its page is full, keeping its id and settings", () => {
    const widgets = [at("agents", 0, 0, 3, 2), at("clock", 3, 0, 9, 3), at("notes", 0, 2, 3, 4), at("timer", 3, 3, 9, 3)];
    widgets[0].config = { agent: "claude" };
    const { profile, repairs } = loadRepairedProfile(profileWith(widgets));
    expect(repairs).toEqual([]);
    const pages = profile.layouts.development;
    expect(pages).toHaveLength(2);
    expect(pages[0].widgets.map((w) => w.kind)).toEqual(["clock", "notes", "timer"]);
    expect(pages[1].widgets).toEqual([expect.objectContaining({ id: "agents", x: 0, y: 0, w: 4, h: 2, config: { agent: "claude" } })]);
  });

  it("changes nothing when every widget is large enough, and leaves broken geometry to the check", () => {
    const fine = defaultProfile();
    expect(withMinimumSizes(fine)).toBe(fine);
    const broken = profileWith([at("agents", 10, 0, 3, 2)]); // past the edge: the tolerant check pulls it back
    expect(withMinimumSizes(broken)).toBe(broken);
  });

  it("keeps every built-in layout and preset at or above the smallest sizes", () => {
    const slots = [...Object.values(defaultProfile().layouts).flat().flatMap((page) => page.widgets), ...presets.flatMap((p) => p.pages.flat())];
    expect(slots.filter((w) => w.w < widgetCatalog[w.kind].minW || w.h < widgetCatalog[w.kind].minH).map((w) => w.kind)).toEqual([]);
  });
});
