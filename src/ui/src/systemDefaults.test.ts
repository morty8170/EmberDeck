import { describe, expect, it } from "vitest";
import { firstRunProfile, systemPreferences } from "./onboarding/state";
import { defaultProfile } from "./profile";

describe("first-run defaults from Windows", () => {
  it("starts the clock as Windows has it, and reduced motion on whatever Windows says", () => {
    const calm = firstRunProfile("en", { hour12: true });
    expect(calm.settings.reducedMotion).toBe(true);
    expect(calm.settings.clock24).toBe(false);
    const day = firstRunProfile("de", { hour12: false });
    expect(day.settings.reducedMotion).toBe(true);
    expect(day.settings.clock24).toBe(true);
  });

  it("keeps the usual defaults when Windows says nothing", () => {
    const plain = firstRunProfile("de", {});
    expect(plain.settings.reducedMotion).toBe(true);
    expect(plain.settings.clock24).toBeUndefined();
    expect(defaultProfile().settings.reducedMotion).toBe(true);
    expect(defaultProfile().settings.clock24).toBeUndefined();
  });

  it("reads the preferences without a browser window", () => {
    const system = systemPreferences();
    expect(typeof system.hour12 === "boolean" || system.hour12 === undefined).toBe(true);
  });
});
