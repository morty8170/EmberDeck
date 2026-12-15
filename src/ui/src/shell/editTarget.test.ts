// Where "Layout anpassen" leads, by the usage (editTarget.ts).
import { describe, expect, it } from "vitest";
import { editTarget, type EditDevice } from "./editTarget";

const phone: EditDevice = { id: "d1", name: "Demo-Pixel", form: "phone" };
const tablet: EditDevice = { id: "d2", name: "Demo-Tab", form: "tablet" };

describe("editTarget", () => {
  it("leads a panel and an unknown usage into the panel's editor", () => {
    expect(editTarget("panel", [phone])).toEqual({ kind: "panel" });
    expect(editTarget(null, [phone, tablet])).toEqual({ kind: "panel" });
  });
  it("asks to pair first with the usage devices and no device", () => {
    expect(editTarget("devices", [])).toEqual({ kind: "pair-first" });
  });
  it("leads the usage devices with one device straight into its editor", () => {
    expect(editTarget("devices", [phone])).toEqual({ kind: "device", id: "d1" });
  });
  it("asks which device with the usage devices and several, without the PC screen", () => {
    expect(editTarget("devices", [phone, tablet])).toEqual({ kind: "choose", devices: [phone, tablet], panel: false });
  });
  it("asks with both, also with one device or none, and offers the PC screen", () => {
    expect(editTarget("both", [phone, tablet])).toEqual({ kind: "choose", devices: [phone, tablet], panel: true });
    expect(editTarget("both", [phone])).toEqual({ kind: "choose", devices: [phone], panel: true });
    expect(editTarget("both", [])).toEqual({ kind: "choose", devices: [], panel: true });
  });
});
