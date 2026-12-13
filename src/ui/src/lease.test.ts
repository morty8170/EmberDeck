import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLease } from "./lease";

describe("host reader leases (ping, drives, batteries, power plans)", () => {
  let sent: boolean[];
  beforeEach(() => { vi.useFakeTimers(); sent = []; });
  afterEach(() => vi.useRealTimers());
  const lease = (visible = true) => createLease((on) => sent.push(on), 5000, 1500, () => true, visible);

  it("renews while in use and stops shortly after the last user", () => {
    const l = lease();
    l.acquire(); l.acquire();
    vi.advanceTimersByTime(10_000);
    expect(sent).toEqual([true, true, true]);
    l.release(); l.release();
    vi.advanceTimersByTime(1500);
    expect(sent.at(-1)).toBe(false);
    vi.advanceTimersByTime(20_000);
    expect(sent.filter((s) => s).length).toBe(3);
  });

  it("keeps running when a widget is mounted again within a moment (swipe)", () => {
    const l = lease();
    l.acquire(); l.release(); vi.advanceTimersByTime(500); l.acquire();
    vi.advanceTimersByTime(5000);
    expect(sent).toEqual([true, true]);
  });

  it("switches the reader off while the page is hidden and renews it at once when it shows", () => {
    const l = lease();
    l.acquire();
    l.setVisible(false);
    expect(sent).toEqual([true, false]);
    vi.advanceTimersByTime(30_000);
    expect(sent).toEqual([true, false]);
    l.setVisible(true);
    expect(sent).toEqual([true, false, true]);
    vi.advanceTimersByTime(5000);
    expect(sent).toEqual([true, false, true, true]);
  });

  it("renews at once on request while in use (a phone's new session), never when not in use", () => {
    const l = lease();
    l.renewNow();
    expect(sent).toEqual([]);
    l.acquire();
    l.renewNow();
    expect(sent).toEqual([true, true]);
    l.release();
    vi.advanceTimersByTime(1500);
    l.renewNow();
    expect(sent).toEqual([true, true, false]);
  });

  it("does not start for a widget mounted while hidden until the page shows, nor after its user left", () => {
    const l = lease(false);
    l.acquire();
    expect(sent).toEqual([]);
    l.setVisible(true);
    expect(sent).toEqual([true]);
    l.release(); l.setVisible(false); l.setVisible(true);
    vi.advanceTimersByTime(10_000);
    expect(sent).toEqual([true, false]);
  });
});
