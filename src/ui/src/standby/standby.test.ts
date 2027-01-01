// The designable Standby (0.34) as data: the saved design and its repair, every template in every set of integrations as
// a valid page, "Klassisch" made of widgets with exactly the parts of the fixed view, the Standby page as a layout target
// (one fine page, "custom" after a change), the slow drift beside the pixel shift, and the OLED notice. Fixtures invented.
import { describe, expect, it } from "vitest";
import { loadRepairedProfile, defaultProfile, overlaps, validateProfile, minSize } from "../profile";
import { fineUnit } from "../gridUnit";
import { validPlacement } from "../portrait";
import { oledNoticeVisible } from "../oled";
import { standbyDrift, standbyShift, nightDim } from "../shell/display";
import type { Page, Profile } from "../types";
import { repairStandbyDesign, standbyBackgrounds, standbyDesigned, standbyIsDark, standbyOf, standbySurface, standbyTemplateIds, standbyTemplateLooks, validStandbyDesign } from "./standbyDesign";
import { applyStandbyTemplate, classicPage, photoSourceInProfile, standbyCaps, templatePage, type StandbyCaps } from "./standbyTemplates";
import { standbyPages, standbyTarget } from "./standbyTarget";

const allCaps: StandbyCaps[] = [{ weather: true, calendar: true }, { weather: true, calendar: false }, { weather: false, calendar: true }, { weather: false, calendar: false }];
const kinds = (page: Page) => page.widgets.map((w) => w.kind).sort();
/** A profile changed like DeckActions.update does it: a copy, changed, checked strictly. */
function changed(profile: Profile, change: (p: Profile) => void): Profile {
  const next = structuredClone(profile);
  change(next);
  return validateProfile(next);
}

describe("the saved Standby design", () => {
  it("is Klassisch on black without a design of its own, also in a profile from before 0.37", () => {
    expect(standbyOf(defaultProfile().settings)).toEqual({ template: "classic", background: "black", photoSource: undefined, photoSeconds: 60, cover: false, drift: false });
    expect(standbyDesigned(defaultProfile().settings)).toBe(false);
    expect(standbyDesigned({ standby: { template: "nightstand" } })).toBe(true);
    expect(standbyDesigned({ standby: { template: "custom" } })).toBe(true);
    // What somebody chose for it stays; the theme's wallpaper lies behind the other templates only.
    expect(standbyOf({ standby: { template: "classic", background: "photo", cover: true } })).toMatchObject({ background: "photo", cover: true });
    expect(standbyOf({ standby: { template: "classic", background: "theme" } }).background).toBe("black");
    expect(standbyOf({ standby: { template: "infoWall" } }).background).toBe("theme");
  });

  it("checks every field strictly and repairs a foreign or newer one when loading", () => {
    const photo = { id: "0123456789abcdef", name: "Urlaub", kind: "folder" as const };
    expect(validStandbyDesign({ template: "photoFrame", background: "photo", photoSource: photo, photoSeconds: 300, cover: true, drift: false })).toBe(true);
    for (const bad of [null, [], "classic", { template: 3 }, { template: "aquarium" }, { template: "classic", background: "neon" },
      { template: "classic", photoSeconds: 5 }, { template: "classic", photoSeconds: 30.5 }, { template: "classic", cover: "yes" },
      { template: "classic", photoSource: { id: "../../x", name: "x", kind: "folder" } }])
      expect(validStandbyDesign(bad), JSON.stringify(bad)).toBe(false);
    // A template of a newer version keeps its page as "custom"; what is broken goes, what is fine stays.
    expect(repairStandbyDesign({ template: "aquarium", background: "neon", photoSeconds: 7200, cover: true, drift: "x", photoSource: { id: "x" } }))
      .toEqual({ template: "custom", cover: true });
    expect(repairStandbyDesign({ background: "black" })).toBeUndefined();
    expect(repairStandbyDesign("x")).toBeUndefined();
  });

  it("loads a profile with a broken design tolerantly and rejects it when saving", () => {
    const profile = defaultProfile() as Profile & { settings: Record<string, unknown> };
    (profile.settings as Record<string, unknown>).standby = { template: "aquarium", background: "black" };
    const { profile: loaded, repairs } = loadRepairedProfile(structuredClone(profile));
    expect(loaded.settings.standby).toEqual({ template: "custom", background: "black" });
    expect(repairs).toContain("setting:standby");
    expect(() => validateProfile(profile)).toThrow();
    // Nothing usable: the setting goes, the view is "Klassisch".
    (profile.settings as Record<string, unknown>).standby = 42;
    expect(loadRepairedProfile(structuredClone(profile)).profile.settings.standby).toBeUndefined();
  });

  it("keeps an older profile without the setting exactly as it was (no migration)", () => {
    const old = defaultProfile();
    const { profile, repairs } = loadRepairedProfile(structuredClone(old));
    expect(profile.settings.standby).toBeUndefined();
    expect(profile.layouts.standby).toEqual(old.layouts.standby);
    expect(repairs).toEqual([]);
  });
});

describe("Standby templates", () => {
  it("are valid fine pages in every set of integrations, in landscape and portrait", () => {
    for (const caps of allCaps) for (const id of standbyTemplateIds) {
      const page = templatePage(id, caps, {});
      expect(page.fine, id).toBe(true);
      expect(page.widgets.length, id).toBeGreaterThan(0);
      for (const w of page.widgets) {
        const min = minSize(w.kind, fineUnit);
        expect(w.x + w.w <= 24 && w.y + w.h <= 12 && w.w >= min.w && w.h >= min.h, `${id} ${w.kind}`).toBe(true);
        if (w.portrait) expect(validPlacement(w.portrait, w, fineUnit), `${id} ${w.kind} portrait`).toBe(true);
      }
      for (const [i, a] of page.widgets.entries()) for (const b of page.widgets.slice(i + 1)) {
        expect(overlaps(a, b), `${id}: ${a.kind}/${b.kind}`).toBe(false);
        if (a.portrait && b.portrait) expect(overlaps(a.portrait, b.portrait), `${id} portrait: ${a.kind}/${b.kind}`).toBe(false);
      }
      // The whole profile passes the strict check (what saving demands).
      expect(() => changed(defaultProfile(), (p) => applyStandbyTemplate(p, id, caps)), id).not.toThrow();
    }
  });

  it("leave out what is not set up instead of inventing it, except the part a template is about", () => {
    expect(kinds(templatePage("nightstand", { weather: true, calendar: true }))).toEqual(["calendar", "clock", "weather"]);
    expect(kinds(templatePage("nightstand", { weather: true, calendar: false }))).toEqual(["clock", "weather"]);
    expect(kinds(templatePage("nightstand", { weather: false, calendar: true }))).toEqual(["calendar", "clock"]);
    expect(kinds(templatePage("nightstand", { weather: false, calendar: false }))).toEqual(["clock"]);
    // "Uhr + Wetter" keeps its weather card, which then says how to choose a place.
    expect(kinds(templatePage("clockWeather", { weather: false, calendar: false }))).toEqual(["clock", "weather"]);
    expect(kinds(templatePage("infoWall", { weather: true, calendar: true }))).toEqual(["calendar", "clock", "media", "sensors", "weather"]);
    expect(kinds(templatePage("infoWall", { weather: false, calendar: false }))).toEqual(["clock", "media", "sensors"]);
    // Minimal OLED: an outline clock without a card; the photo frame: a small clock over the photos.
    const oled = templatePage("minimalOled", allCaps[0]).widgets[0];
    expect(oled.config).toMatchObject({ clockDesign: "outline", cardStyle: "clear", hideTitle: true });
    expect(templatePage("photoFrame", allCaps[0]).widgets.map((w) => [w.kind, w.w, w.h])).toEqual([["clock", 7, 3]]);
  });

  it("give every template a clock drawn with ClockFace in a fitting design", () => {
    const design = (id: (typeof standbyTemplateIds)[number]) => templatePage(id, allCaps[0]).widgets.find((w) => w.kind === "clock")!.config.clockDesign;
    expect(design("classic")).toBeUndefined(); // digital
    expect(design("nightstand")).toBe("minimal");
    expect(design("clockWeather")).toBe("flip");
    expect(design("infoWall")).toBeUndefined();
    expect(design("minimalOled")).toBe("outline");
    expect(design("photoFrame")).toBeUndefined(); // digital: bold digits on any picture
  });

  it("leave only the big clocks of Nachttisch, Uhr + Wetter and Minimal OLED frameless; every other widget keeps its card", () => {
    const both = { weather: true, calendar: true };
    for (const id of standbyTemplateIds) for (const w of templatePage(id, both).widgets) {
      const frameless = w.kind === "clock" && ["nightstand", "clockWeather", "minimalOled"].includes(id);
      expect(w.config.cardStyle, `${id} ${w.kind}`).toBe(frameless ? "clear" : undefined);
    }
    // Nachttisch: weather and appointments on their (calm) cards, without a title row.
    expect(templatePage("nightstand", both).widgets.filter((w) => w.kind !== "clock").map((w) => w.config)).toEqual([{ hideTitle: true }, { hideTitle: true }]);
  });

  it("give the cards their calm Standby surface on an own background, and keep the dark palette on black and photos", () => {
    expect(standbySurface("theme")).toBe("");
    expect(standbySurface("black")).toBe("own-bg bg-black");
    expect(standbySurface("gradient")).toBe("own-bg bg-gradient");
    expect(standbySurface("photo")).toBe("own-bg bg-photo");
    expect(standbyBackgrounds.filter((background) => standbyIsDark({ template: "infoWall", background }))).toEqual(["black", "photo"]);
    // Klassisch is light on dark on every ground.
    expect(standbyBackgrounds.filter((background) => standbyIsDark({ template: "classic", background }))).toEqual([...standbyBackgrounds]);
  });

  it("make Klassisch of exactly the parts its four switches show", () => {
    const all = classicPage({});
    expect(kinds(all)).toEqual(["calendar", "clock", "notifications", "oled", "weather"]);
    expect(all.widgets.find((w) => w.kind === "clock")!.config).toEqual({ showDate: true, showSeconds: false, hideTitle: true });
    const some = classicPage({ standbySeconds: true, standbyWeather: false, standbyCalendar: false, standbyStatus: false });
    expect(kinds(some)).toEqual(["clock", "oled"]);
    expect(some.widgets.find((w) => w.kind === "clock")!.config.showSeconds).toBe(true);
    // The OLED tile fills the side alone; the clock keeps the left as in the fixed view (1.35 : 1).
    expect(some.widgets.find((w) => w.kind === "oled")).toMatchObject({ x: 14, y: 0, w: 10, h: 12 });
    expect(some.widgets.find((w) => w.kind === "clock")).toMatchObject({ x: 0, y: 0, w: 14, h: 12 });
  });

  it("choosing Klassisch writes no page and no background: it is black by itself, without drift", () => {
    const before = changed(defaultProfile(), (p) => { p.settings.standby = { template: "custom", background: "black", drift: true, cover: true, photoSeconds: 300 }; });
    const after = changed(before, (p) => applyStandbyTemplate(p, "classic", allCaps[0]));
    expect(after.settings.standby).toEqual({ template: "classic", cover: true, photoSeconds: 300 });
    expect(standbyOf(after.settings)).toMatchObject({ template: "classic", background: "black", drift: false });
    expect(after.layouts.standby).toEqual(before.layouts.standby);
  });

  it("set each template's background and drift and keep the person's photos and cover", () => {
    for (const id of standbyTemplateIds) {
      const p = changed(defaultProfile(), (x) => applyStandbyTemplate(x, id, allCaps[0]));
      expect(standbyOf(p.settings).background, id).toBe(standbyTemplateLooks[id].background);
      expect(standbyOf(p.settings).drift, id).toBe(standbyTemplateLooks[id].drift);
    }
    expect(standbyTemplateLooks.minimalOled).toEqual({ background: "black", drift: true, oled: true });
    // A photo background takes the pictures of a picture frame widget when it has none of its own.
    const photo = { id: "0123456789abcdef", name: "Urlaub", kind: "folder" as const };
    const withFrame = changed(defaultProfile(), (p) => { p.layouts.standard[0].widgets.push({ id: "pf", kind: "photos", x: 0, y: 0, w: 2, h: 2, config: { photoSource: photo } }); p.layouts.standard[0].widgets = p.layouts.standard[0].widgets.filter((w) => w.kind === "photos"); });
    expect(photoSourceInProfile(withFrame)).toEqual(photo);
    expect(changed(withFrame, (p) => applyStandbyTemplate(p, "photoFrame", allCaps[3])).settings.standby).toEqual({ template: "photoFrame", background: "photo", photoSource: photo });
    expect(changed(defaultProfile(), (p) => applyStandbyTemplate(p, "photoFrame", allCaps[3])).settings.standby).toEqual({ template: "photoFrame", background: "photo" });
  });

  it("know which integrations are there: a weather place, and a calendar in a connected Home Assistant", () => {
    const settings = defaultProfile().settings;
    expect(standbyCaps({ haStatus: "Verbunden", haControls: [{ id: "calendar.home", domain: "calendar" } as never] }, { ...settings, weather: { ...settings.weather, enabled: true } }))
      .toEqual({ weather: true, calendar: true });
    expect(standbyCaps({ haStatus: "Verbunden", haControls: [] }, settings)).toEqual({ weather: false, calendar: false });
    expect(standbyCaps({ haStatus: "Getrennt", haControls: [{ id: "calendar.home", domain: "calendar" } as never] }, settings).calendar).toBe(false);
  });
});

describe("the Standby page as a layout target", () => {
  const withNightstand = () => changed(defaultProfile(), (p) => applyStandbyTemplate(p, "nightstand", allCaps[3]));
  function target(profile: Profile) {
    let current = profile;
    const update = (change: (p: Profile) => void) => { current = changed(current, change); };
    return { get profile() { return current; }, target: () => standbyTarget(current, update, false, 12) };
  }

  it("is one fine page, whatever raster Start has", () => {
    const t = target(withNightstand()).target();
    expect(t.raster).toEqual({ portrait: false, columns: 24 });
    expect(t.maxPages).toBe(1);
    expect(t.pages).toHaveLength(1);
    // A coarse page of an older profile shows doubled (the same on screen).
    const legacy = defaultProfile().layouts.standby;
    expect(standbyPages(legacy)[0]).toMatchObject({ fine: true });
    expect(standbyPages(legacy)[0].widgets[0]).toMatchObject({ w: legacy[0].widgets[0].w * 2, h: legacy[0].widgets[0].h * 2 });
  });

  it("is none on a phone or tablet whose projected profile has no Standby page (e2e/remote.spec.ts)", () => {
    // The PC projects only the views of the device layout (RemoteProjection.Profile): with automatic views off only Start,
    // a custom layout no view at all, and the device takes the profile unrepaired. App works this out on every device.
    expect(standbyPages(undefined)).toEqual([]);
    const projected = { ...defaultProfile(), layouts: { standard: defaultProfile().layouts.standard } } as unknown as Profile;
    expect(standbyTarget(projected, () => undefined, false, 12).pages).toEqual([]);
  });

  it("marks the Standby as custom on a change only, and never writes a second page or none", () => {
    const t = target(withNightstand());
    t.target().write((pages) => pages);
    expect(t.profile.settings.standby?.template).toBe("nightstand");
    t.target().write((pages) => pages.map((pg) => ({ ...pg, widgets: pg.widgets.map((w) => ({ ...w, y: 0, h: 6 })) })));
    expect(t.profile.settings.standby).toEqual({ template: "custom", background: "black" });
    t.target().write((pages) => [...pages, { id: "second", name: "2", widgets: [], fine: true }]);
    expect(t.profile.layouts.standby).toHaveLength(1);
    t.target().write(() => []);
    expect(t.profile.layouts.standby).toHaveLength(1);
  });
});

describe("Anpassen from Klassisch", () => {
  it("keeps the black ground when the first change makes the page custom", () => {
    let profile = changed(defaultProfile(), (p) => { p.layouts.standby = [classicPage()]; });
    const target = () => standbyTarget(profile, (change) => { profile = changed(profile, change); }, false, 8);
    target().write((pages) => pages.map((page) => ({ ...page, widgets: page.widgets.slice(1) })));
    expect(profile.settings.standby).toEqual({ template: "custom", background: "black" });
    expect(standbyIsDark(standbyOf(profile.settings))).toBe(true);
  });
});

describe("burn-in care in Standby", () => {
  it("drifts slowly within its room, a new place every minute, beside the pixel shift", () => {
    const places = Array.from({ length: 60 }, (_, m) => standbyDrift(new Date(2026, 11, 20, 3, m)) as Record<string, string>);
    for (const p of places) for (const key of ["--drift-x", "--drift-y"]) expect(Math.abs(Number(p[key]))).toBeLessThanOrEqual(1);
    expect(new Set(places.map((p) => p["--drift-x"])).size).toBeGreaterThan(30);
    // From one minute to the next only a small step (glided over the minute, or a jump of a few pixels).
    for (let m = 1; m < places.length; m++) expect(Math.abs(Number(places[m]["--drift-x"]) - Number(places[m - 1]["--drift-x"]))).toBeLessThan(0.2);
    // The pixel shift and the night dimming stay what they were.
    expect(standbyShift(new Date(2026, 11, 20, 3, 7), "standby")).toEqual({ "--shift-x": "4px", "--shift-y": "4px" });
    expect(nightDim(new Date(2026, 11, 20, 3, 7), "standby")).toBe(true);
    expect(standbyShift(new Date(2026, 11, 20, 3, 7), "standard")).toBeUndefined();
  });

  it("shows the OLED notice on a designed Standby page only when nothing on it ends the protection", () => {
    const base = { active: true, editing: false, overlayOpen: false, mode: "standby" as const, gamingQuick: true };
    expect(oledNoticeVisible({ ...base, widgets: [] })).toBe(false);
    expect(oledNoticeVisible({ ...base, widgets: [], standbyDesigned: true })).toBe(true);
    expect(oledNoticeVisible({ ...base, widgets: [{ id: "o", kind: "oled", x: 0, y: 0, w: 4, h: 4, config: {} }], standbyDesigned: true })).toBe(false);
  });
});
