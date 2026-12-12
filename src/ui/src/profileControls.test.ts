// Profile controls: widget settings are kept when the dialog closes in any way, and pages with widgets need a second tap.
import { afterEach, describe, expect, it, vi } from "vitest";
import { deferredWriter } from "./deferredWrite";
import { confirmWindowMs, removalStep } from "./twoStep";
import { photoFailureLimit } from "./featureConfig";

afterEach(() => vi.useRealTimers());

describe("widget settings take effect without Apply", () => {
  it("writes the last change after a short pause, once", () => {
    vi.useFakeTimers();
    const written: string[] = [];
    const writer = deferredWriter<string>((value) => written.push(value), 400);
    writer.set("T"); writer.set("Ti"); writer.set("Title");
    expect(written).toEqual([]);
    vi.advanceTimersByTime(400);
    expect(written).toEqual(["Title"]);
    vi.advanceTimersByTime(1000);
    expect(written).toEqual(["Title"]);
  });
  it("keeps a change when the dialog is closed at once (Escape, X, tap beside it)", () => {
    vi.useFakeTimers();
    const written: string[] = [];
    const writer = deferredWriter<string>((value) => written.push(value), 400);
    writer.set("Neuer Titel");
    writer.flush(); // what closing the dialog does
    expect(written).toEqual(["Neuer Titel"]);
    vi.advanceTimersByTime(1000);
    writer.flush();
    expect(written).toEqual(["Neuer Titel"]);
  });
});

describe("removing a page in the settings", () => {
  it("asks for a second tap when the page has widgets, removes an empty page at once", () => {
    expect(removalStep(true, false)).toBe("arm");
    expect(removalStep(true, true)).toBe("remove");
    expect(removalStep(false, false)).toBe("remove");
    expect(confirmWindowMs).toBe(3500);
  });
});

describe("picture frame with unreadable pictures", () => {
  it("stops after each picture failed once, at most five, instead of requesting pictures endlessly", () => {
    expect(photoFailureLimit(1)).toBe(1);
    expect(photoFailureLimit(3)).toBe(3);
    expect(photoFailureLimit(500)).toBe(5);
    expect(photoFailureLimit(0)).toBe(1);
  });
});