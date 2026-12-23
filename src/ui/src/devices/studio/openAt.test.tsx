// Component tests (happy-dom, no host) of the way to one place of "Handy & Tablet" (openAt.ts): the window that is open
// goes there at once, one that is only opening as soon as it is there, and a wish counts once.
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "../../test/dom";
import { openDeviceCenterEvent } from "../openDeviceCenter";
import { openStudioAt, useStudioWish, wishStudioAt, type StudioPlace } from "./openAt";

const opened = vi.fn(), taken = vi.fn<(place: StudioPlace) => void>();
/** Stands in for the area's window: takes the wish and shows where it is. */
function Area() {
  const [place, setPlace] = useState<StudioPlace>({ half: "design" });
  useStudioWish((next) => { taken(next); setPlace(next); });
  return <p>{[place.half, place.group, place.deviceId].filter(Boolean).join(" ")}</p>;
}
const shown = () => document.querySelector("p")?.textContent;

beforeEach(() => window.addEventListener(openDeviceCenterEvent, opened));
afterEach(() => { window.removeEventListener(openDeviceCenterEvent, opened); cleanup(); opened.mockClear(); taken.mockClear(); });

describe("openStudioAt", () => {
  it("opens the area and waits for a window that is only opening", async () => {
    openStudioAt({ half: "settings", group: "rights", deviceId: "dev-phone-0001" });
    expect(opened).toHaveBeenCalledTimes(1);
    expect(taken).not.toHaveBeenCalled();
    await render(<Area />);
    expect(shown()).toBe("settings rights dev-phone-0001");
    // Once: the next opening starts as usual.
    cleanup();
    await render(<Area />);
    expect(shown()).toBe("design");
    expect(taken).toHaveBeenCalledTimes(1);
  });

  it("turns a window that is open", async () => {
    await render(<Area />);
    expect(shown()).toBe("design");
    await act(async () => { openStudioAt({ half: "settings", group: "look" }); });
    expect(shown()).toBe("settings look");
    await act(async () => { openStudioAt({ half: "design" }); });
    expect(shown()).toBe("design");
    expect(opened).toHaveBeenCalledTimes(2);
    expect(taken).toHaveBeenCalledTimes(2);
  });

  it("lets the newest wish count", async () => {
    openStudioAt({ half: "settings", group: "standby" });
    openStudioAt({ half: "settings", group: "device" });
    await render(<Area />);
    expect(shown()).toBe("settings device");
    expect(taken).toHaveBeenCalledTimes(1);
  });

  it("only says where to with a wish alone", async () => {
    await render(<Area />);
    await act(async () => { wishStudioAt({ half: "settings", group: "layout" }); });
    expect(shown()).toBe("settings layout");
    expect(opened).not.toHaveBeenCalled();
  });
});
