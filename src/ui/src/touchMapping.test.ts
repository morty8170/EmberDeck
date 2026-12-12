import { describe, expect, it } from "vitest";
import { touchMapping } from "./touchMapping";
import type { Monitor } from "./types";

const monitor = (id: string, touch?: boolean): Monitor => ({ id, deviceName: id, primary: id === "main", x: 0, y: 0, width: 1024, height: 600, touch });

describe("touch mapping in the setup", () => {
  it("warns when Windows maps the touch to another screen than the chosen panel", () => {
    expect(touchMapping([monitor("main", true), monitor("panel", false)], "panel", true)).toBe("elsewhere");
    expect(touchMapping([monitor("main"), monitor("panel", true)], "panel", true)).toBe("ok");
  });

  it("stays quiet without a touch digitizer and falls back to the general hint when Windows names no screen", () => {
    expect(touchMapping([monitor("main", true), monitor("panel")], "panel", false)).toBe("none");
    expect(touchMapping([monitor("main"), monitor("panel")], "panel", true)).toBe("unknown");
  });
});
