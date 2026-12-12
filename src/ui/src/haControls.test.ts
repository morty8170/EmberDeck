import { describe, expect, it } from "vitest";
import { fineControls, opensOnTap, stepTemperature } from "./haControls";

describe("Home Assistant finer controls", () => {
  it("offers only what the device reports", () => {
    expect(fineControls({ id: "light.a", domain: "light", state: "on", name: "A", attributes: { supported_color_modes: ["onoff"] } })).toBeNull();
    expect(fineControls({ id: "light.b", domain: "light", state: "on", name: "B", attributes: { supported_color_modes: ["color_temp"], brightness: 128, min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500 } }))
      .toEqual({ brightness: 50, colorTemp: { min: 2000, max: 6500, value: null } });
    expect(fineControls({ id: "cover.c", domain: "cover", state: "open", name: "C", attributes: { supported_features: 3 } })?.cover).toEqual({ open: true, close: true, stop: false, position: undefined });
    expect(fineControls({ id: "switch.d", domain: "switch", state: "on", name: "D" })).toBeNull();
  });

  it("never offers garage doors or gates", () => {
    expect(fineControls({ id: "cover.g", domain: "cover", state: "closed", name: "G", attributes: { supported_features: 15, device_class: "garage" } })).toBeNull();
    expect(fineControls({ id: "cover.h", domain: "cover", state: "closed", name: "H", attributes: { supported_features: 15, device_class: "gate" } })).toBeNull();
  });

  it("needs a reported range before it offers a temperature", () => {
    expect(fineControls({ id: "climate.a", domain: "climate", state: "heat", name: "A", attributes: { supported_features: 1 } })).toBeNull();
    expect(fineControls({ id: "climate.b", domain: "climate", state: "heat", name: "B", attributes: { supported_features: 1, min_temp: 7, max_temp: 30, temperature: 21, hvac_modes: ["off", "heat"] } }))
      .toEqual({ temperature: { min: 7, max: 30, step: 0.5, value: 21 }, hvacModes: ["off", "heat"] });
  });

  it("steps the temperature inside the range", () => {
    const t = { min: 7, max: 30, step: 0.5, value: 21 };
    expect(stepTemperature(t, 1)).toBe(21.5);
    expect(stepTemperature({ ...t, value: 30 }, 1)).toBe(30);
    expect(stepTemperature({ ...t, value: null }, 1)).toBe(7);
    expect(stepTemperature({ ...t, value: 7 }, -1)).toBe(7);
  });

  it("opens the finer controls on tap only for devices without plain on/off", () => {
    expect(opensOnTap("climate")).toBe(true);
    expect(opensOnTap("light")).toBe(false);
  });
});
