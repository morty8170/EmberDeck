import { describe, expect, it } from "vitest";
import { firstRunProfile, systemPreferences } from "./onboarding/state";
import { defaultProfile } from "./profile";

describe("first-run defaults from Windows", () => {
  it("starts reduced motion and the clock as Windows has them", () => {
    const calm = firstRunProfile("en", { reducedMotion: true, hour12: true });
    expect(calm.settings.reducedMotion).toBe(true);
    expect(calm.settings.clock24).toBe(false);
    const day = firstRunProfile("de", { reducedMotion: false, hour12: false });
    expect(day.settings.reducedMotion).toBe(false);
    expect(day.settings.clock24).toBe(true);
  });

  it("keeps the usual defaults when Windows says nothing, and never touches the general defaults", () => {
    const plain = firstRunProfile("de", {});
    expect(plain.settings.reducedMotion).toBe(false);
    expect(plain.settings.clock24).toBeUndefined();
    expect(defaultProfile().settings.reducedMotion).toBe(false);
    expect(defaultProfile().settings.clock24).toBeUndefined();
  });

  it("reads the preferences without a browser window", () => {
    const system = systemPreferences();
    expect(system.reducedMotion).toBeUndefined();
    expect(typeof system.hour12 === "boolean" || system.hour12 === undefined).toBe(true);
  });
});
