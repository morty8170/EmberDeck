// The phone's connection state: the unencrypted chip; "Verbinde …" at once (a small banner over the old data) when a link
// that was there is checked or rebuilt; "PC schläft oder ist aus · zuletzt verbunden HH:MM" only after an attempt failed;
// and the reload after an EmberDeck update (at most twice a minute).
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "../test/dom";
import { ConnectionState, RELOAD_SECONDS } from "./ConnectionState";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RELOAD_KEY } from "./reloadGuard";
import { RemoteLinkContext } from "./useLink";

function linkWith(patch: Partial<LinkState>): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: null, secure: false,
    lastConnected: null, everOpen: true, attemptsFailed: 0, identify: null, ...patch } as LinkState;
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

  it("says Verbinde at once when a link that was there is checked or rebuilt, without covering the dashboard", async () => {
    const lastConnected = new Date(2026, 11, 13, 22, 14).getTime();
    for (const state of ["connecting", "closed"] as const) {
      await show({ state, everOpen: true, attemptsFailed: 0, lastConnected });
      expect(document.querySelector(".remote-banner")?.textContent).toBe("Verbinde … · Daten von 22:14");
      expect(overlayText()).toBeNull();
      cleanup();
    }
  });

  it("says calmly that the PC sleeps only after an attempt failed, with the time of the last connection", async () => {
    await show({ state: "connecting", everOpen: true, attemptsFailed: 1, lastConnected: new Date(2026, 11, 13, 22, 14).getTime() });
    expect(overlayText()).toContain("PC schläft oder ist aus · zuletzt verbunden 22:14");
    expect(document.querySelector(".remote-banner")).toBeNull();
    cleanup();
    // Never connected since the page loaded: Verbinde …, after a failed attempt the PC sleeps.
    await show({ state: "connecting", everOpen: false });
    expect(overlayText()).toContain("Verbinde …");
    cleanup();
    await show({ state: "closed", everOpen: false, attemptsFailed: 1 });
    expect(overlayText()).toContain("PC schläft oder ist aus");
  });

  it("reloads after an update with a countdown, at most twice a minute", async () => {
    const reload = vi.fn();
    await show({ state: "outdated" }, reload);
    expect(overlayText()).toContain("EmberDeck wurde aktualisiert – lädt neu in 5 s");
    for (let i = 0; i < RELOAD_SECONDS; i++) await later(1000);
    expect(reload).toHaveBeenCalledTimes(1);
    // Rendering again after the countdown (here with a new reload function) neither reloads nor counts again.
    const again = vi.fn();
    await show({ state: "outdated" }, again);
    await later(3000);
    expect(again).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sessionStorage.getItem(RELOAD_KEY) ?? "[]")).toHaveLength(1);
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
