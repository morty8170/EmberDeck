import { describe, expect, it } from "vitest";
import { defaultProfile, validateProfile } from "../profile";
import type { Snapshot } from "../types";
import { defaultUsage, firstRunProfile, needsSetup, nextStep, previousStep, setupSteps, setupUsage, showWhatsNew, stepsFor, validOnboarding, withInstallerChoice } from "./state";
import { chaptersFor } from "./tourChapters";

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
    expect(stepsFor("quick", 1, "devices")).toEqual(["welcome", "usage", "network", "pair", "devicelayout", "summary"]);
    expect(stepsFor("quick", 3, "devices")).toEqual(["welcome", "usage", "network", "pair", "devicelayout", "summary"]);
    // Own way: keeping the screen awake, interests, design and connections; the device layout takes the preset's place.
    expect(stepsFor("custom", 1, "devices")).toEqual(["welcome", "usage", "network", "pair", "devicelayout", "keepawake", "interests", "design", "integrations", "summary"]);
    // Both: the panel's way first (display), then the phone and tablet steps.
    expect(stepsFor("quick", 2, "both")).toEqual(["welcome", "usage", "display", "network", "pair", "devicelayout", "keepawake", "summary"]);
    expect(stepsFor("custom", 2, "both")).toEqual([...setupSteps]);
    expect(nextStep("quick", 1, "devices", "usage")).toBe("network");
    expect(previousStep("quick", 1, "devices", "summary")).toBe("devicelayout");
    expect(nextStep("quick", 1, "devices", "summary")).toBeNull();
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
    for (const step of ["usage", "network", "pair", "devicelayout", "keepawake"] as const) expect(validOnboarding({ step })).toBe(true);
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
});
