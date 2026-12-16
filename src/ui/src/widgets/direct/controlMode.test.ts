// "Bedienung" of a device layout (lane L9a, ruling R24): stored in profile.deviceLayouts beside the text size, checked
// like the layout's other optional values (a broken value is dropped on load and refused on save) and kept by a profile
// export (no secret). How a device reads it: controlStyle.test.ts.
import { describe, expect, it } from "vitest";
import { controlModes, invalidDeviceLayoutFields, newDeviceLayout } from "../../deviceLayouts";
import { defaultProfile, repairProfile, validateProfile } from "../../profile";
import { shareableProfile } from "../../profileShare";
import type { ControlMode, DeviceLayout } from "../../types";

const copy = <T,>(p: T) => JSON.parse(JSON.stringify(p)) as T;
const withMode = (mode: unknown): DeviceLayout => ({ ...newDeviceLayout("phone", "Handy"), controlMode: mode as ControlMode });

describe("the device setting „Bedienung“", () => {
  it("knows exactly the three modes, automatic first", () => {
    expect(controlModes).toEqual(["auto", "direct", "buttons"]);
  });

  it("is optional: a new layout has none (it means „Automatisch (nach Gerät)“)", () => {
    expect(newDeviceLayout("phone", "Handy").controlMode).toBeUndefined();
    expect(newDeviceLayout("tablet", "Tablet").controlMode).toBeUndefined();
  });

  it("accepts every known mode and flags anything else", () => {
    for (const mode of controlModes) expect(invalidDeviceLayoutFields(withMode(mode))).toEqual([]);
    for (const bad of ["Direct", "", 1, null, { mode: "direct" }, ["auto"]]) expect(invalidDeviceLayoutFields(withMode(bad))).toEqual(["controlMode"]);
  });

  it("is saved with the profile; a broken value is dropped on load and refused on save", () => {
    const p = defaultProfile();
    p.deviceLayouts = [withMode("direct"), { ...newDeviceLayout("tablet", "Tablet"), controlMode: "buttons" }];
    expect(validateProfile(copy(p)).deviceLayouts!.map((l) => l.controlMode)).toEqual(["direct", "buttons"]);
    p.deviceLayouts = [withMode("wild")];
    expect(() => validateProfile(copy(p))).toThrow();
    const { profile, repairs } = repairProfile(copy(p));
    expect(profile.deviceLayouts![0].controlMode).toBeUndefined();
    expect(profile.deviceLayouts![0].name).toBe("Handy");
    expect(repairs).toContain("deviceLayout");
  });

  it("goes along with a shared profile (it is no secret)", () => {
    const p = defaultProfile();
    p.deviceLayouts = [withMode("buttons")];
    expect(shareableProfile(p).deviceLayouts![0].controlMode).toBe("buttons");
  });
});
