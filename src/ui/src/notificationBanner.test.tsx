// Notification banner (happy-dom): a visible X hides it, it waits while the mouse is over it or it has the focus,
// and deleting can be undone for as long as the toast with "Rückgängig" is shown.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationBanner, deleteWithUndo } from "./NotificationBanner";
import { toastDuration, type ToastAction } from "./toastQueue";
import { setLanguage } from "./i18n";
import type { Notification } from "./types";

const item: Notification = { id: "n1", source: "Hardware", title: "CPU heiß", message: "92 °C", priority: "normal", time: new Date().toISOString(), read: false };

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});
async function show(seconds = 5, over = false, calls = { hide: vi.fn(), del: vi.fn(), open: vi.fn() }) {
  await act(async () => { root.render(<NotificationBanner item={item} seconds={seconds} over={over} onHide={calls.hide} onDelete={calls.del} onOpen={calls.open} />); });
  await act(async () => { vi.advanceTimersByTime(50); }); // the drop-in frame
  return calls;
}
const banner = () => container.querySelector<HTMLElement>(".notification-banner")!;
const advance = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });

describe("notification banner", () => {
  it("has a visible close button (not one of the keyboard-only actions) that hides without deleting or opening", async () => {
    const calls = await show();
    const close = container.querySelector<HTMLButtonElement>(".banner-close");
    expect(close?.getAttribute("aria-label")).toBe("Ausblenden");
    expect(close?.closest(".banner-actions")).toBeNull();
    expect(close?.hasAttribute("data-no-swipe")).toBe(true);
    await act(async () => { close!.click(); });
    await advance(300);
    expect(calls.hide).toHaveBeenCalledTimes(1);
    expect(calls.del).not.toHaveBeenCalled();
    expect(calls.open).not.toHaveBeenCalled();
  });

  it("goes away by itself after its time", async () => {
    const calls = await show(5);
    await advance(5300);
    expect(calls.hide).toHaveBeenCalledTimes(1);
  });

  it("leaves calmly when its occasion has passed, also while the focus holds it, but not out of a finger", async () => {
    const calls = await show(60);
    await act(async () => { container.querySelector<HTMLButtonElement>(".banner-close")!.focus(); });
    await act(async () => { banner().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 1 })); });
    await show(60, true, calls);
    await advance(1000);
    expect(calls.hide).not.toHaveBeenCalled();
    await act(async () => { banner().dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId: 1 })); });
    expect(banner().className).toContain("phase-up"); // as if it was swiped up
    await advance(300);
    expect(calls.hide).toHaveBeenCalledTimes(1);
    expect(calls.del).not.toHaveBeenCalled();
  });

  it("waits while it has the keyboard focus and goes on after the focus left", async () => {
    const calls = await show(5);
    await act(async () => { container.querySelector<HTMLButtonElement>(".banner-close")!.focus(); });
    await advance(20_000);
    expect(calls.hide).not.toHaveBeenCalled();
    await act(async () => { container.querySelector<HTMLButtonElement>(".banner-close")!.blur(); });
    await advance(5300);
    expect(calls.hide).toHaveBeenCalledTimes(1);
  });

  const pointer = (type: string, pointerType: string) => act(async () => {
    banner().dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType }));
  });

  it("waits while the mouse is over it and goes on after the mouse left", async () => {
    const calls = await show(5);
    await pointer("pointerover", "mouse");
    await advance(20_000);
    expect(calls.hide).not.toHaveBeenCalled();
    await pointer("pointerout", "mouse");
    await advance(5300);
    expect(calls.hide).toHaveBeenCalledTimes(1);
  });

  it("does not stop the time for a finger resting on it", async () => {
    const calls = await show(5);
    await pointer("pointerover", "touch");
    await advance(5300);
    expect(calls.hide).toHaveBeenCalledTimes(1);
  });

  it("names the source in the interface language (a price alert comes from \"Kurse\", Markets)", async () => {
    const alert: Notification = { ...item, id: "m1", source: "Kurse", title: "Kurswarnung: Demo" };
    const source = () => container.querySelector(".banner-meta span")?.textContent;
    await act(async () => { root.render(<NotificationBanner item={alert} seconds={5} onHide={vi.fn()} onDelete={vi.fn()} onOpen={vi.fn()} />); });
    expect(source()).toBe("Kurse");
    expect(container.querySelector(".banner-icon")?.getAttribute("data-source")).toBe("Kurse");
    setLanguage("en");
    try {
      await act(async () => { root.render(<NotificationBanner item={{ ...alert }} seconds={5} onHide={vi.fn()} onDelete={vi.fn()} onOpen={vi.fn()} />); });
      expect(source()).toBe("Markets");
    } finally { setLanguage("de"); }
  });
});

describe("deleting from a banner", () => {
  it("deletes only when the undo toast has run out", () => {
    const remove = vi.fn();
    const toast = vi.fn<(text: string, action?: ToastAction) => void>();
    deleteWithUndo(remove, toast);
    expect(toast).toHaveBeenCalledWith("Meldung gelöscht.", expect.objectContaining({ label: "Rückgängig" }));
    vi.advanceTimersByTime(toastDuration(toast.mock.calls[0][1]!) - 1);
    expect(remove).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("keeps the message when \"Rückgängig\" is pressed", () => {
    const remove = vi.fn();
    const toast = vi.fn<(text: string, action?: ToastAction) => void>();
    deleteWithUndo(remove, toast);
    toast.mock.calls[0][1]!.run();
    vi.advanceTimersByTime(60_000);
    expect(remove).not.toHaveBeenCalled();
  });
});
