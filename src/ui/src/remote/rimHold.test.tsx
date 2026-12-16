// The long press on the screen's rim opens the device sheet (RemoteApp.tsx useRimHold, 600 ms, 28 px), except on a
// direct control with a long press of its own (data-direct-hold, widgets/direct/useDirectGesture.ts): holding an avatar
// at the screen's edge is that control's long press, not the device sheet (lane L9a fix round 1).
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "../test/dom";
import { useDirectGesture } from "../widgets/direct/useDirectGesture";
import { useRimHold } from "./RemoteApp";

const opened = vi.fn();
const held = vi.fn();
function Page() {
  const hold = useRimHold(opened);
  const g = useDirectGesture({ onLongPress: held, label: "Avatar" });
  const tap = useDirectGesture({ onTap: () => undefined, label: "Nur tippen" });
  return <div className="page" {...hold}>
    <button className="hold" {...g.surface} {...g.button}>A</button>
    <button className="tap" {...tap.surface} {...tap.button}>B</button>
    <div className="free">frei</div>
  </div>;
}
const down = (selector: string) => act(async () => {
  document.querySelector(selector)!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 4, clientY: 4, pointerId: 1, isPrimary: true, pointerType: "touch", button: 0 }));
});
const up = (selector: string) => act(async () => {
  document.querySelector(selector)!.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, clientX: 4, clientY: 4, pointerId: 1, isPrimary: true, pointerType: "touch", button: 0 }));
});

afterEach(() => { cleanup(); vi.useRealTimers(); opened.mockReset(); held.mockReset(); });

describe("rim hold beside direct controls", () => {
  it("marks surfaces with a long press of their own, and only those", async () => {
    await render(<Page />);
    expect(document.querySelector<HTMLElement>(".hold")!.dataset.directHold).toBe("");
    expect(document.querySelector<HTMLElement>(".tap")!.dataset.directHold).toBeUndefined();
  });

  it("leaves a held direct control at the rim to its own long press", async () => {
    await render(<Page />);
    vi.useFakeTimers();
    await down(".hold");
    await act(async () => { vi.advanceTimersByTime(700); });
    await up(".hold");
    expect(held).toHaveBeenCalledTimes(1);
    expect(opened).not.toHaveBeenCalled();
  });

  it("still opens the device sheet from the rim elsewhere, also over a tap-only control", async () => {
    await render(<Page />);
    vi.useFakeTimers();
    await down(".free");
    await act(async () => { vi.advanceTimersByTime(700); });
    await up(".free");
    await down(".tap");
    await act(async () => { vi.advanceTimersByTime(700); });
    await up(".tap");
    expect(opened).toHaveBeenCalledTimes(2);
  });
});
