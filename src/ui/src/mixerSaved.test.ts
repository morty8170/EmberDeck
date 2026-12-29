// Saved mixer cards after the update to 0.36: choices keep working, also under the names of before, and pins that changed
// nothing under the rule before go once (migration 13). Invented choices.
import { describe, expect, it } from "vitest";
import { mixer } from "./mixer";
import { newDeviceLayout } from "./deviceLayouts";
import { defaultProfile, loadSavedProfile, newWidget } from "./profile";
import { scenarios } from "./test/mixerScenarios";
import type { Profile, WidgetConfig } from "./types";

/** A profile as 0.35 saved it, with this mixer card on the PC and on a phone's own page; what loading makes of both. */
function load(config: WidgetConfig, schema = 12) {
  const old: Profile = defaultProfile(), card = (id: string) => ({ ...newWidget("mixer", 0, 0), id, w: 8, h: 6, config: structuredClone(config) });
  old.settings.schema = schema;
  old.layouts.standard = [{ id: "p1", name: "Start", fine: true, widgets: [card("pc")] }];
  old.deviceLayouts = [{ ...newDeviceLayout("phone", "Demo"), mode: "custom", pages: [{ id: "d1", name: "Start", fine: true, widgets: [card("phone")] }] }];
  const profile = loadSavedProfile(JSON.parse(JSON.stringify(old)));
  return { profile, configs: [profile.layouts.standard[0].widgets[0].config, profile.deviceLayouts![0].pages![0].widgets[0].config] };
}
const both = (config: WidgetConfig) => [config, config];

describe("a mixer card saved before 0.36", () => {
  it("loses pins on well-known programs once, which changed nothing there; others stay, in their order", () => {
    expect(load({ mixerPinned: ["Backup", "steam", "Discord ", "wallpaper64"] }).configs).toEqual(both({ mixerPinned: ["Backup", "wallpaper64"] }));
    expect(load({ mixerPinned: ["steam"], mixerHidden: ["Spotify"] }).configs).toEqual(both({ mixerHidden: ["Spotify"] }));
  });
  it("also on a page a device layout still holds while it shows the Start dashboard", () => {
    const old: Profile = defaultProfile(), card = { ...newWidget("mixer", 0, 0), id: "rest", w: 8, h: 6, config: { mixerPinned: ["Discord", "Backup"] } };
    old.settings.schema = 12;
    old.deviceLayouts = [{ ...newDeviceLayout("phone", "Demo"), mode: "auto", pages: [{ id: "d1", name: "Alt", fine: true, widgets: [card] }] }];
    expect(loadSavedProfile(JSON.parse(JSON.stringify(old))).deviceLayouts![0].pages![0].widgets[0].config).toEqual({ mixerPinned: ["Backup"] });
  });
  it("keeps every pin with all apps, and what is hidden", () => {
    const config: WidgetConfig = { mixerMode: "all", mixerPinned: ["steam"], mixerHidden: ["msedge"] };
    expect(load(config).configs).toEqual(both(config));
  });
  it("keeps a pin made after the update", () => {
    const { profile } = load({ mixerPinned: ["steam"] });
    profile.layouts.standard[0].widgets[0].config.mixerPinned = ["steam"];
    expect(loadSavedProfile(JSON.parse(JSON.stringify(profile))).layouts.standard[0].widgets[0].config).toEqual({ mixerPinned: ["steam"] });
  });
  it("keeps its size", () => {
    expect(load({}).profile.layouts.standard[0].widgets[0]).toMatchObject({ w: 8, h: 6 });
  });
});

describe("saved names", () => {
  const titles = (pinned: string[], hidden: string[] = []) => mixer(scenarios.headsetGame.sessions, { pinned, hidden }).map((p) => p.title);
  it("reach a program in any spelling, also by the name of one of its parts", () => {
    expect(titles(["steamwebhelper"])).toEqual(["Steam", "Skyline Drift", "Discord", "Spotify"]);
    expect(titles([], ["DISCORD", " spotify "])).toEqual(["Skyline Drift"]);
  });
  it("of the shared web view reach nobody: an old hide would take a call and the mail away together", () => {
    expect(mixer(scenarios.webView.sessions, { hidden: ["msedgewebview2"] })).toHaveLength(3);
  });
});
