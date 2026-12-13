// The phone's connection state: the unencrypted chip, "Verbinde …", "PC schläft oder ist aus · zuletzt verbunden HH:MM"
// only after a short grace period, and the reload after an EmberDeck update (at most twice a minute).
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "../test/dom";
import { ConnectionState, DOWN_GRACE_MS, RELOAD_SECONDS } from "./ConnectionState";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RELOAD_KEY } from "./reloadGuard";
import { RemoteLinkContext } from "./useLink";

function linkWith(patch: Partial<LinkState>): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: null, secure: false,
    lastConnected: null, everOpen: true, identify: null, ...patch } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const show = (patch: Partial<LinkState>, reload = vi.fn()) =>
  render(<RemoteLinkContext.Provider value={linkWith(patch)}><ConnectionState reload={reload} /></RemoteLinkContext.Provider>);
const later = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
const overlayText = () => document.querySelector(".remote-overlay")?.textContent ?? null;

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 13, 22, 30)); sessionStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("connection state on a phone", () => {
  it("shows a dot and the unencrypted chip while connected, nothing over the dashboard", async () => {
    await show({ state: "open", secure: false });
    expect(document.querySelector(".remote-chip")?.textContent).toBe("Unverschlüsselt (WLAN)");
    expect(document.querySelector(".remote-dot")?.getAttribute("aria-label")).toBe("Mit dem PC verbunden");
    expect(overlayText()).toBeNull();
  });

  it("says calmly that the PC sleeps, with the time of the last connection, after a short grace", async () => {
    await show({ state: "closed", everOpen: true, lastConnected: new Date(2026, 11, 13, 22, 14).getTime() });
    expect(overlayText()).toBeNull();
    await later(DOWN_GRACE_MS);
    expect(overlayText()).toContain("PC schläft oder ist aus · zuletzt verbunden 22:14");
    cleanup();
    await show({ state: "connecting", everOpen: false });
    expect(overlayText()).toContain("Verbinde …");
  });

  it("reloads after an update with a countdown, at most twice a minute", async () => {
    const reload = vi.fn();
    await show({ state: "outdated" }, reload);
    expect(overlayText()).toContain("EmberDeck wurde aktualisiert – lädt neu in 5 s");
    for (let i = 0; i < RELOAD_SECONDS; i++) await later(1000);
    expect(reload).toHaveBeenCalledTimes(1);
    // Two reloads in the last minute already: no third one by itself, a button instead.
    cleanup();
    sessionStorage.setItem(RELOAD_KEY, JSON.stringify([Date.now() - 1000, Date.now() - 500]));
    const held = vi.fn();
    await show({ state: "outdated" }, held);
    for (let i = 0; i < RELOAD_SECONDS; i++) await later(1000);
    expect(held).not.toHaveBeenCalled();
    expect(overlayText()).toContain("Bitte noch einmal von Hand neu laden.");
  });
});
