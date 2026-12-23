import { describe, expect, it } from "vitest";
import { defaultProfile, validateProfile } from "../profile";
import type { Snapshot, Usage } from "../types";
import { defaultUsage, firstRunProfile, needsSetup, nextStep, previousStep, resumeStep, setupSteps, setupUsage, setupVia, showWhatsNew, stepsFor, validOnboarding, withInstallerChoice } from "./state";
import { platformOf } from "../devices/displayOf";
import { chapterById, chaptersFor, firstTourFor, studioPlaces } from "./tourChapters";

describe("onboarding state", () => {
  it("a profile from before 0.14 (no onboarding field) never starts the setup", () => {
    expect(needsSetup(defaultProfile())).toBe(false);
  });

  it("a fresh profile starts at the welcome step and resumes where it stopped", () => {
    const fresh = firstRunProfile();
    expect(needsSetup(fresh)).toBe(true);
    expect(fresh.settings.onboarding?.step).toBe("welcome");
    fresh.settings.onboarding!.step = "design";
    const reloaded = validateProfile(JSON.parse(JSON.stringify(fresh)));
    expect(needsSetup(reloaded)).toBe(true);
    expect(reloaded.settings.onboarding?.step).toBe("design");
  });

  it("skipped or finished setup stays closed", () => {
    for (const setup of ["done", "skipped"] as const) {
      const p = firstRunProfile();
      p.settings.onboarding = { ...p.settings.onboarding, setup };
      expect(needsSetup(p)).toBe(false);
    }
  });

  it("the quick path only asks for the display when there is a choice", () => {
    expect(stepsFor("quick", 1, "panel")).toEqual(["welcome", "usage", "summary"]);
    expect(stepsFor("quick", 2, "panel")).toEqual(["welcome", "usage", "display", "summary"]);
    expect(stepsFor("custom", 1, "panel")).toEqual(["welcome", "usage", "interests", "preset", "design", "integrations", "summary"]);
    expect(stepsFor("custom", 3, "panel")).toEqual(["welcome", "usage", "display", "interests", "preset", "design", "integrations", "summary"]);
    expect(nextStep("custom", 2, "panel", "interests")).toBe("preset");
    expect(previousStep("custom", 2, "panel", "interests")).toBe("display");
    expect(nextStep("custom", 2, "panel", "summary")).toBeNull();
  });

  it("devices quick path order", () => {
    // The usage step is always there, also with one monitor (before 0.28 the setup then started with the interests).
    expect(stepsFor("quick", 1, "devices")).toEqual(["welcome", "usage", "device", "rights", "network", "pair", "devicelayout", "summary"]);
    expect(stepsFor("quick", 3, "devices")).toEqual(["welcome", "usage", "device", "rights", "network", "pair", "devicelayout", "summary"]);
    // Own way: keeping the screen awake, interests, design and connections; the device layout takes the preset's place.
    expect(stepsFor("custom", 1, "devices")).toEqual(["welcome", "usage", "device", "rights", "network", "pair", "devicelayout", "keepawake", "interests", "design", "integrations", "summary"]);
    // Both: the panel's way first (display), then the phone and tablet steps.
    expect(stepsFor("quick", 2, "both")).toEqual(["welcome", "usage", "display", "device", "rights", "network", "pair", "devicelayout", "keepawake", "summary"]);
    // Every step but the other kind's: an Android device has the app's step and no QR code, the others the other way round.
    expect(stepsFor("custom", 2, "both", { remoteDevice: "android" })).toEqual(setupSteps.filter((s) => s !== "pair"));
    expect(stepsFor("custom", 2, "both", { remoteDevice: "ipad" })).toEqual(setupSteps.filter((s) => s !== "usb"));
    expect(nextStep("quick", 1, "devices", "usage")).toBe("device");
    expect(nextStep("quick", 1, "devices", "device")).toBe("rights");
    expect(nextStep("quick", 1, "devices", "rights")).toBe("network");
    expect(previousStep("quick", 1, "devices", "rights")).toBe("device");
    expect(previousStep("quick", 1, "devices", "summary")).toBe("devicelayout");
    expect(nextStep("quick", 1, "devices", "summary")).toBeNull();
  });

  it("the kind of device and the way to connect shape the phone and tablet part", () => {
    const phone = (choice: Parameters<typeof stepsFor>[3]) => stepsFor("quick", 1, "devices", choice).slice(2, -1);
    // Not chosen yet, iPhone and iPad: the Wi-Fi's way only (a stale cable choice is ignored).
    expect(phone({})).toEqual(["device", "rights", "network", "pair", "devicelayout"]);
    expect(phone({ remoteDevice: "iphone" })).toEqual(["device", "rights", "network", "pair", "devicelayout"]);
    expect(phone({ remoteDevice: "ipad", remoteVia: "usb" })).toEqual(["device", "rights", "network", "pair", "devicelayout"]);
    // Android: the app over the cable, then the home network for the time without it – never a QR code, whatever was chosen
    // in an earlier version ("android": before the setup told phones and tablets apart).
    for (const remoteDevice of ["android-phone", "android-tablet", "android"] as const) for (const remoteVia of [undefined, "wlan", "usb", "both"] as const)
      expect(phone({ remoteDevice, remoteVia }), `${remoteDevice} ${remoteVia}`).toEqual(["device", "rights", "usb", "network", "devicelayout"]);
    expect(setupVia({ remoteDevice: "iphone", remoteVia: "usb" })).toBe("wlan");
    expect(setupVia({ remoteDevice: "android" })).toBe("both");
    expect(setupVia({ remoteDevice: "android", remoteVia: "wlan" })).toBe("both");
    expect(setupVia({ remoteDevice: "android", remoteVia: "usb" })).toBe("usb");
    expect(setupVia({ remoteDevice: "android-tablet" })).toBe("both");
    expect(setupVia({ remoteDevice: "android-phone", remoteVia: "usb" })).toBe("usb");
    // The phone and tablet part alone (update card) takes the same way.
    expect(stepsFor("remote", 1, "devices", { remoteDevice: "android", remoteVia: "usb" })).toEqual(["usage", "device", "rights", "usb", "network", "devicelayout", "keepawake", "summary"]);
    expect(stepsFor("remote", 1, "panel", { remoteDevice: "android", remoteVia: "usb" })).toEqual(["usage", "summary"]);
    expect(nextStep("quick", 1, "devices", "rights", { remoteDevice: "android" })).toBe("usb");
    expect(previousStep("quick", 1, "devices", "devicelayout", { remoteDevice: "android" })).toBe("network");
    // The panel alone never asks for a device.
    expect(stepsFor("custom", 2, "panel", { remoteDevice: "android", remoteVia: "both" })).not.toContain("device");
  });

  it("an interrupted setup of an earlier version goes on at a step that makes sense, never past the device", () => {
    const at = (step: Parameters<typeof resumeStep>[0], choice: Parameters<typeof stepsFor>[3] = {}) =>
      resumeStep(step, stepsFor("quick", 1, "devices", choice), choice);
    // Until 0.34 an Android device chose its way first, and the network check and the QR code came before the cable (or
    // instead of it): the app is not on the phone yet.
    for (const remoteVia of [undefined, "wlan", "usb", "both"] as const)
      for (const step of ["connect", "network", "pair", "usb"] as const) expect(at(step, { remoteDevice: "android", remoteVia }), `${step} ${remoteVia}`).toBe("usb");
    expect(at("network", { remoteDevice: "android-tablet" })).toBe("usb");
    // Steps before and after it stay.
    for (const step of ["usage", "device", "rights", "devicelayout", "summary"] as const) expect(at(step, { remoteDevice: "android", remoteVia: "wlan" })).toBe(step);
    // iPhone and iPad, and no kind chosen: as it was.
    for (const step of ["network", "pair"] as const) for (const remoteDevice of ["iphone", undefined] as const) expect(at(step, { remoteDevice })).toBe(step);
    expect(at("connect", { remoteDevice: "ipad" })).toBe("network");
    // A step that does not apply any more moves to the next one (the panel was unplugged; the panel alone).
    expect(resumeStep("display", stepsFor("custom", 1, "panel"), {})).toBe("interests");
    expect(resumeStep("connect", stepsFor("quick", 2, "panel", { remoteDevice: "android" }), { remoteDevice: "android" })).toBe("summary");
    // The retired step still counts as a setup in progress when it is loaded.
    const saved = firstRunProfile();
    saved.settings.onboarding = { step: "connect", path: "quick", usage: "devices", remoteDevice: "android", remoteVia: "wlan" };
    const loaded = validateProfile(JSON.parse(JSON.stringify(saved)));
    expect(needsSetup(loaded)).toBe(true);
    expect(loaded.settings.onboarding?.step).toBe("connect");
  });

  it("the platform is what the device reported, else the chosen kind, never a guess from its name", () => {
    const named = { name: "Pixel 8", viewport: null };
    expect(platformOf(named)).toBeUndefined();
    expect(platformOf(named, "ipad")).toBe("ios");
    expect(platformOf(named, "android")).toBe("android");
    expect(platformOf(named, "android-tablet")).toBe("android");
    expect(platformOf({ ...named, viewport: { w: 390, h: 844, dpr: 3, platform: "ios" } }, "android")).toBe("ios");
    expect(platformOf({ ...named, lastClient: "app 1.1.0 · WebView 130" })).toBe("android");
    expect(platformOf(null, "iphone")).toBe("ios");
    expect(platformOf(null)).toBeUndefined();
  });

  it("single monitor preselects devices", () => {
    expect(defaultUsage(1)).toBe("devices");
    expect(defaultUsage(0)).toBe("devices");
    expect(defaultUsage(2)).toBe("panel");
    expect(setupUsage({}, 1)).toBe("devices");
    expect(setupUsage({ usage: "both" }, 1)).toBe("both");
    expect(setupUsage(undefined, 3)).toBe("panel");
  });

  it("installer usage preselects", () => {
    // A first run (the setup is still open) takes the installer's choice as the setup's preselection.
    const first = withInstallerChoice(firstRunProfile(), "manual", "both");
    expect(first.settings.onboarding?.usage).toBe("both");
    expect(first.settings.updateMode).toBe("manual");
    expect(setupUsage(first.settings.onboarding, 1)).toBe("both");
    // Nothing else is taken: unknown words, no choice, or a profile whose setup is over (the usage never goes into it).
    expect(withInstallerChoice(firstRunProfile(), null, "tablet").settings.onboarding?.usage).toBeUndefined();
    expect(withInstallerChoice(firstRunProfile(), null, null).settings.onboarding?.usage).toBeUndefined();
    const done = defaultProfile();
    done.settings.onboarding = { setup: "done" };
    expect(withInstallerChoice(done, null, "devices").settings.onboarding).toEqual({ setup: "done" });
    expect(withInstallerChoice(defaultProfile(), null, "devices").settings.onboarding).toBeUndefined();
  });

  it("onboarding with usage validates", () => {
    const p = firstRunProfile();
    p.settings.onboarding = { step: "pair", path: "quick", usage: "devices", devicePreset: "media" };
    const loaded = validateProfile(JSON.parse(JSON.stringify(p)));
    expect(loaded.settings.onboarding).toEqual({ step: "pair", path: "quick", usage: "devices", devicePreset: "media" });
    expect(needsSetup(loaded)).toBe(true);
    for (const step of ["usage", "device", "rights", "connect", "usb", "network", "pair", "devicelayout", "keepawake"] as const) expect(validOnboarding({ step })).toBe(true);
    expect(validOnboarding({ remoteDevice: "android", remoteVia: "both" })).toBe(true);
    for (const remoteDevice of ["iphone", "ipad", "android-phone", "android-tablet"]) expect(validOnboarding({ remoteDevice }), remoteDevice).toBe(true);
    expect(validOnboarding({ pairedDevice: "dev-AAAAAAAAAAAAAAAAAAAA" })).toBe(true);
    for (const pairedDevice of ["", "a b", "x".repeat(65), 7, null]) expect(validOnboarding({ pairedDevice }), String(pairedDevice)).toBe(false);
    expect(validOnboarding({ remoteDevice: "windowsphone" })).toBe(false);
    expect(validOnboarding({ remoteVia: "bluetooth" })).toBe(false);
    expect(validOnboarding({ remoteVia: 1 })).toBe(false);
    expect(validOnboarding({ usage: "tablet" })).toBe(false);
    expect(validOnboarding({ usage: 1 })).toBe(false);
    expect(validOnboarding({ devicePreset: "x".repeat(41) })).toBe(false);
    expect(validOnboarding({ devicePreset: 3 })).toBe(false);
  });

  it("drops unknown onboarding data instead of rejecting the profile (and then no setup opens)", () => {
    const p = firstRunProfile() as unknown as { settings: { onboarding: unknown } };
    p.settings.onboarding = { step: "nowhere" };
    const loaded = validateProfile(p);
    expect(loaded.settings.onboarding).toBeUndefined();
    expect(needsSetup(loaded)).toBe(false);
    p.settings.onboarding = { tour: { done: "basics" } };
    expect(validateProfile(p).settings.onboarding).toBeUndefined();
  });

  it("what's new appears once after an update, never on a first run", () => {
    const existing = defaultProfile();
    expect(showWhatsNew(existing, "0.14.0")).toBe(true);
    existing.settings.onboarding = { seenVersion: "0.14.0" };
    expect(showWhatsNew(existing, "0.14.0")).toBe(false);
    expect(showWhatsNew(firstRunProfile(), "0.14.0")).toBe(false);
    expect(showWhatsNew(existing, "")).toBe(false);
  });
});

describe("tour chapters", () => {
  const snapshot = (over: Partial<Snapshot> = {}) => ({ haStatus: "Nicht eingerichtet", codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "", sessions: [] }, monitors: [], sensors: [], oledActive: false, ...over }) as Snapshot;
  it("only explains what this setup uses", () => {
    const p = defaultProfile();
    const ids = chaptersFor(p, snapshot()).map((c) => c.id);
    expect(ids).toContain("basics");
    expect(ids).toContain("edit");
    expect(ids).not.toContain("smarthome");
    expect(ids).not.toContain("ai");
    const withHa = chaptersFor(p, snapshot({ haStatus: "Verbunden" })).map((c) => c.id);
    expect(withHa).toContain("smarthome");
    p.settings.onboarding = { interests: ["ai"] };
    expect(chaptersFor(p, snapshot()).map((c) => c.id)).toContain("ai");
  });
  it("finished chapters are not offered again", () => {
    const p = defaultProfile();
    p.settings.onboarding = { tour: { done: ["basics"] } };
    expect(chaptersFor(p, snapshot(), { pendingOnly: true }).map((c) => c.id)).not.toContain("basics");
    expect(chaptersFor(p, snapshot()).map((c) => c.id)).toContain("basics");
  });
  it("follows the usage: phone and tablet alone explain \"Handy & Tablet\", never the panel's menu bar or grid", () => {
    // With phones and tablets alone the window is "Handy & Tablet": there is no panel dashboard, no menu bar and no layout
    // editor of the Start pages to explain.
    const p = defaultProfile();
    p.settings.onboarding = { interests: ["gaming", "media", "ai", "smarthome"] };
    p.settings.dockItems = [...p.settings.dockItems, "agents"];
    const ids = (usage?: Usage | null) => chaptersFor(p, snapshot({ haStatus: "Verbunden" }), { usage }).map((c) => c.id);
    expect(ids("devices")).toEqual(["devices", "themes"]);
    expect(ids("both")).toEqual(expect.arrayContaining(["basics", "edit", "themes", "views", "media", "smarthome", "ai", "devices"]));
    // The panel alone (or a PC that does not say its usage): nothing about phones and tablets.
    expect(ids("panel")).not.toContain("devices");
    expect(ids(null)).toEqual(ids("panel"));
    expect(ids()).toEqual(ids("panel"));
  });
  it("offers a first tour that fits the usage", () => {
    expect(firstTourFor("panel")).toEqual(["basics", "edit"]);
    expect(firstTourFor(null)).toEqual(["basics", "edit"]);
    expect(firstTourFor("devices")).toEqual(["devices"]);
    expect(firstTourFor("both")).toEqual(["basics", "edit", "devices"]);
    // Every chapter of a first tour is one that fits that usage.
    const p = defaultProfile();
    for (const usage of ["panel", "devices", "both"] as const) {
      const fitting = chaptersFor(p, snapshot(), { usage }).map((c) => c.id);
      for (const id of firstTourFor(usage)) expect(fitting, `${usage}: ${id}`).toContain(id);
    }
  });
  it("walks \"Handy & Tablet\": pairing, the shelf, a card's size, turning, the pages, then the settings with the rights", () => {
    const steps = chapterById("devices")!.steps;
    expect(steps.map((s) => s.target)).toEqual([
      '[data-tour="device-bar"]:has(.st-add)', '[data-tour="device-shelf"]', '[data-tour="device-tools"]', '[data-tour="device-side"]',
      '[data-tour="device-pages"]', '[data-tour="device-rights"]',
    ]);
    // At most six steps, each with two short sentences.
    for (const step of steps) expect(step.text.match(/[.!?]/g)?.length, step.title).toBe(2);
    // The plus and the rights exist only with a paired device; without one the card says what is there once one is.
    expect(steps.filter((s) => s.fallback).map((s) => s.fallback)).toEqual(['[data-tour="device-bar"]', '[data-tour="device-settings"]']);
    for (const step of steps.filter((s) => s.fallback)) expect(step.fallbackText).toBeTruthy();
    // Each step opens its own place, so going back works as well: the half "Gestalten", at the end "Einstellungen" → "Rechte".
    expect(steps.map((s) => s.enter)).toEqual(["devices", "devices", "devices", "devices", "devices", "devices-rights"]);
    expect(steps.map((s) => studioPlaces[s.enter!])).toEqual([...Array.from({ length: 5 }, () => ({ half: "design" })), { half: "settings", group: "rights" }]);
    // Afterwards the area is ready for the first own try.
    expect(chapterById("devices")!.exit).toBe("leave-devices");
    expect(studioPlaces["leave-devices"]).toEqual({ half: "design" });
  });
});
