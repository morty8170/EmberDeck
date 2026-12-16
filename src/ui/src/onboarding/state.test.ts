import { describe, expect, it } from "vitest";
import { defaultProfile, validateProfile } from "../profile";
import type { Snapshot, Usage } from "../types";
import { defaultUsage, firstRunProfile, needsSetup, nextStep, previousStep, setupSteps, setupUsage, setupVia, showWhatsNew, stepsFor, validOnboarding, withInstallerChoice } from "./state";
import { devicePlatform } from "./setupRemote";
import { chapterById, chaptersFor, firstTourFor } from "./tourChapters";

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
    // Every step: the own way with both, an Android device over the Wi-Fi and the cable.
    expect(stepsFor("custom", 2, "both", { remoteDevice: "android", remoteVia: "both" })).toEqual([...setupSteps]);
    expect(nextStep("quick", 1, "devices", "usage")).toBe("device");
    expect(nextStep("quick", 1, "devices", "device")).toBe("rights");
    expect(nextStep("quick", 1, "devices", "rights")).toBe("network");
    expect(previousStep("quick", 1, "devices", "rights")).toBe("device");
    expect(previousStep("quick", 1, "devices", "summary")).toBe("devicelayout");
    expect(nextStep("quick", 1, "devices", "summary")).toBeNull();
  });

  it("the kind of device and the way to connect shape the phone and tablet part", () => {
    const phone = (choice: Parameters<typeof stepsFor>[3]) => stepsFor("quick", 1, "devices", choice).slice(2, -1);
    // Not chosen yet, iPhone and iPad: the Wi-Fi's way only, without "Wie verbinden?" (a stale cable choice is ignored).
    expect(phone({})).toEqual(["device", "rights", "network", "pair", "devicelayout"]);
    expect(phone({ remoteDevice: "iphone" })).toEqual(["device", "rights", "network", "pair", "devicelayout"]);
    expect(phone({ remoteDevice: "ipad", remoteVia: "usb" })).toEqual(["device", "rights", "network", "pair", "devicelayout"]);
    // Android: the choice of the way; the Wi-Fi by default.
    expect(phone({ remoteDevice: "android" })).toEqual(["device", "rights", "connect", "network", "pair", "devicelayout"]);
    expect(phone({ remoteDevice: "android", remoteVia: "wlan" })).toEqual(["device", "rights", "connect", "network", "pair", "devicelayout"]);
    // The cable: the USB assistant pairs, no network check and no QR code.
    expect(phone({ remoteDevice: "android", remoteVia: "usb" })).toEqual(["device", "rights", "connect", "usb", "devicelayout"]);
    // Both: the Wi-Fi's way plus the cable.
    expect(phone({ remoteDevice: "android", remoteVia: "both" })).toEqual(["device", "rights", "connect", "network", "pair", "usb", "devicelayout"]);
    expect(setupVia({ remoteDevice: "iphone", remoteVia: "usb" })).toBe("wlan");
    expect(setupVia({ remoteDevice: "android" })).toBe("wlan");
    expect(setupVia({ remoteDevice: "android", remoteVia: "usb" })).toBe("usb");
    // The phone and tablet part alone (update card) takes the same way.
    expect(stepsFor("remote", 1, "devices", { remoteDevice: "android", remoteVia: "usb" })).toEqual(["usage", "device", "rights", "connect", "usb", "devicelayout", "keepawake", "summary"]);
    expect(stepsFor("remote", 1, "panel", { remoteDevice: "android", remoteVia: "usb" })).toEqual(["usage", "summary"]);
    expect(nextStep("quick", 1, "devices", "connect", { remoteDevice: "android", remoteVia: "usb" })).toBe("usb");
    expect(previousStep("quick", 1, "devices", "devicelayout", { remoteDevice: "android", remoteVia: "usb" })).toBe("usb");
    // The panel alone never asks for a device.
    expect(stepsFor("custom", 2, "panel", { remoteDevice: "android", remoteVia: "both" })).not.toContain("device");
  });

  it("the chosen kind wins over the device's name", () => {
    expect(devicePlatform({ name: "Pixel 8" })).toBe("android");
    expect(devicePlatform({ name: "Pixel 8" }, "ipad")).toBe("ios");
    expect(devicePlatform({ name: "Mein Gerät" }, "android")).toBe("android");
    expect(devicePlatform(null, "iphone")).toBe("ios");
    expect(devicePlatform(null)).toBe("other");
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
    for (const step of ["usage", "device", "rights", "connect", "network", "pair", "usb", "devicelayout", "keepawake"] as const) expect(validOnboarding({ step })).toBe(true);
    expect(validOnboarding({ remoteDevice: "android", remoteVia: "both" })).toBe(true);
    expect(validOnboarding({ remoteDevice: "ipad" })).toBe(true);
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
  it("follows the usage: phone and tablet alone explain the device centre, never the panel's menu bar or grid", () => {
    // Nutzertest 1, finding 3: with "Handy & Tablet" the window is the device centre (no panel dashboard, a menu bar with
    // only "Gerät koppeln" and "Einstellungen"); the tour walked through the panel's menu bar and views anyway.
    const p = defaultProfile();
    p.settings.onboarding = { interests: ["gaming", "media", "ai", "smarthome"] };
    p.settings.dockItems = [...p.settings.dockItems, "agents"];
    const ids = (usage?: Usage | null) => chaptersFor(p, snapshot({ haStatus: "Verbunden" }), { usage }).map((c) => c.id);
    // The device centre first; editing the Start pages (what an automatic layout shows) and the themes stay reachable.
    expect(ids("devices")).toEqual(["devices", "edit", "themes"]);
    expect(ids("both")).toEqual(expect.arrayContaining(["basics", "edit", "themes", "views", "media", "smarthome", "ai", "devices"]));
    // "Beides": the same order as its first tour (the panel's editing, then the device centre).
    expect(ids("both").slice(0, 3)).toEqual(firstTourFor("both"));
    // The panel alone (or a PC that does not say its usage) as before: no device centre.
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
  it("walks the device centre: pairing, live preview, customising, rights and data areas, then the settings", () => {
    const steps = chapterById("devices")!.steps;
    expect(steps.map((s) => s.target)).toEqual([
      '[data-tour="device-bar"]', '[data-tour="device-preview"]', '[data-tour="device-layout"]', '[data-tour="device-rights"]',
      '[data-tour="settings-tab-remote"]',
    ]);
    // "Layout" and "Rechte" exist only for a paired device; without one the side panel is highlighted, and the card says
    // what changes once one is paired instead of describing controls that are not there (review I2).
    for (const step of [steps[2], steps[3]]) {
      expect(step.fallback).toBe('[data-tour="device-settings"]');
      expect(step.fallbackText).toBeTruthy();
      expect(step.fallbackText).not.toMatch(/diesem Gerät|hier fest/);
    }
    expect(steps.filter((s) => s.fallback).length).toBe(2);
    // Each step brings the app where its control is (the centre, or the settings), so going back works as well.
    expect(steps.map((s) => s.enter)).toEqual(["devices", "devices", "devices", "devices", "settings-remote"]);
    expect(chapterById("devices")!.exit).toBe("close-dialogs");
  });
});
