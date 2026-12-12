// Component tests (happy-dom): a failed autosave (full disk, missing rights) stays marked and is tried again every 30 s
// until it works; the message about it comes once, not with every attempt. The real DeckProvider runs against a
// stand-in for the host bridge; nothing reaches WebView2. Profile and messages are invented.
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const host = vi.hoisted(() => ({ saves: [] as ("fail" | "ok")[], saved: 0 }));
vi.mock("./bridge", async (original) => ({
  ...(await original<object>()),
  nativeAvailable: () => true,
  subscribe: () => () => undefined,
  call: async (method: string) => {
    if (method === "init") {
      const { defaultProfile } = await import("./profile");
      const { emptySnapshot } = await import("./snapshotStore");
      return { profile: defaultProfile(), snapshot: emptySnapshot, requests: [], notifications: [], version: "0.25.2" };
    }
    if (method === "profile.save") {
      host.saved++;
      if ((host.saves.shift() ?? "ok") === "fail") throw new Error("Auf dem Datenträger ist nicht genügend Speicherplatz.");
      return true;
    }
    return undefined;
  },
}));

import { DeckProvider, useSaving, useToastState } from "./DeckContext";
import App from "./App";
import { cleanup, getByRole, queryByRole, render, settle } from "./test/dom";

/** Shows the save state and remembers every state and message that appeared (messages go again after a few seconds). */
const shown = new Set<string>();
const states: string[] = [];
function Probe() {
  const saving = useSaving();
  if (states.at(-1) !== saving) states.push(saving);
  for (const item of useToastState().toasts) shown.add(`${item.id}:${item.text}`);
  return <output aria-label="Speicherstand">{saving}</output>;
}
const state = () => document.querySelector('output[aria-label="Speicherstand"]')?.textContent;
// In small steps: React renders (and runs the effect that starts the next attempt) only when an act() scope ends.
const wait = async (ms: number) => {
  for (let passed = 0; passed < ms; passed += 50) await act(async () => { await vi.advanceTimersByTimeAsync(Math.min(50, ms - passed)); });
  await settle();
};

// What the whole interface uses and happy-dom lacks: animations (decoration throttle) and iterating inline styles.
beforeAll(() => {
  Object.assign(document, { getAnimations: () => [] as Animation[] });
  const style = CSSStyleDeclaration.prototype as unknown as Record<symbol, unknown>;
  if (!(Symbol.iterator in style)) style[Symbol.iterator] = function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  host.saves = [];
  host.saved = 0;
  shown.clear();
  states.length = 0;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("autosave", () => {
  it("keeps a failed save marked, tries again every 30 s and says so only once", async () => {
    host.saves = ["fail", "fail", "ok"];
    await render(<DeckProvider><Probe /></DeckProvider>);
    await wait(500);
    expect(host.saved).toBe(1);
    expect(state()).toBe("Nicht gespeichert");
    expect([...shown].filter((text) => text.includes("Speicherplatz"))).toHaveLength(1);
    states.length = 0;

    await wait(29_000);
    expect(host.saved).toBe(1);
    await wait(1_500);
    expect(host.saved).toBe(2);
    // While it keeps failing the mark stays (no "Speichert …" in between) and no second message comes.
    expect(state()).toBe("Nicht gespeichert");
    expect(states).not.toContain("Speichert …");
    expect([...shown].filter((text) => text.includes("Speicherplatz"))).toHaveLength(1);

    await wait(30_500);
    expect(host.saved).toBe(3);
    expect(state()).toBe("Gespeichert");
    await wait(60_000);
    expect(host.saved).toBe(3);
  });

  it("marks the settings entry in the dock while not saved, outside the layout editor too", async () => {
    host.saves = ["fail", "ok"];
    await render(<DeckProvider><App /></DeckProvider>);
    await wait(500);
    const settings = getByRole("button", "Einstellungen");
    expect(getByRole("status", "Nicht gespeichert", settings)).toBeTruthy();
    await wait(31_000);
    expect(host.saved).toBe(2);
    expect(queryByRole("status", "Nicht gespeichert", getByRole("button", "Einstellungen"))).toBeNull();
  });

  it("saves once and does not try again when the first save works", async () => {
    await render(<DeckProvider><Probe /></DeckProvider>);
    await wait(500);
    expect(state()).toBe("Gespeichert");
    await wait(60_000);
    expect(host.saved).toBe(1);
    expect(shown.size).toBe(0);
  });
});
