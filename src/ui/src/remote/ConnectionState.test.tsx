// The phone's connection state: the unencrypted chip; "Verbinde …" at once (a small banner over the old data) when a link
// that was there is checked or rebuilt; "PC schläft oder ist aus · zuletzt verbunden HH:MM" only after an attempt failed;
// and the reload after an EmberDeck update (at most twice a minute).
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "../test/dom";
import { ASLEEP_AFTER_MS, ConnectionState, NEW_ADDRESS_AFTER_MS, NEW_ADDRESS_ATTEMPTS, RELOAD_SECONDS, RENEW_AGAIN_MS, RETRY_SHOWN_MS, STILL_HERE_MS } from "./ConnectionState";
import type { LinkState, RemoteLink } from "./remoteLink";
import { INIT_TIMEOUT_MS } from "./bootCodes";
import { BOOT_LOG_KEY, readBootLog } from "./bootLog";
import { RELOAD_KEY } from "./reloadGuard";
import { RemoteLinkContext } from "./useLink";

// The page's own address decides the VPN chip (route.ts, tested with addresses in remoteAccess.test.tsx); here a switch.
const route = vi.hoisted(() => ({ vpn: false }));
vi.mock("./route", () => ({ onVpnRoute: () => route.vpn, isVpnHost: () => route.vpn }));

function linkWith(patch: Partial<LinkState>): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: null, secure: false,
    lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null, ...patch } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const show = (patch: Partial<LinkState>, reload = vi.fn()) =>
  render(<RemoteLinkContext.Provider value={linkWith(patch)}><ConnectionState reload={reload} /></RemoteLinkContext.Provider>);
const later = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
const overlayText = () => document.querySelector(".remote-overlay")?.textContent ?? null;

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 13, 22, 30)); sessionStorage.clear();
  // The check whether the PC answers at all: here it never does (a PC that sleeps), unless a test says otherwise.
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); route.vpn = false; });

describe("connection state on a phone", () => {
  it("shows a dot and the unencrypted chip while connected, nothing over the dashboard", async () => {
    await show({ state: "open", secure: false });
    // The full text (shown, or only read out beside the audio island on a narrow screen) and the short form.
    expect(document.querySelector(".remote-chip-full")?.textContent).toBe("Unverschlüsselt (Heimnetz)");
    expect(document.querySelector(".remote-chip-short")?.textContent).toBe("Heimnetz");
    expect(document.querySelector(".remote-dot")?.getAttribute("aria-label")).toBe("Mit dem PC verbunden");
    expect(overlayText()).toBeNull();
  });

  it("says over the remote access's VPN that the VPN encrypts the link, and nothing on the cable", async () => {
    route.vpn = true;
    await show({ state: "open", secure: false });
    expect(document.querySelector(".remote-chip")?.getAttribute("data-route")).toBe("vpn");
    expect(document.querySelector(".remote-chip-full")?.textContent).toBe("Über VPN – verschlüsselt durch das VPN");
    expect(document.querySelector(".remote-chip-short")?.textContent).toBe("VPN");
    expect(document.body.textContent).not.toContain("Unverschlüsselt");
    cleanup();
    // The cable (a secure 127.0.0.1 session) shows no chip at all.
    route.vpn = false;
    await show({ state: "open", secure: true });
    expect(document.querySelector(".remote-chip")).toBeNull();
  });

  it("says the same when only the link goes to the VPN address and the page keeps the one of home", async () => {
    await show({ state: "open", secure: false, road: true });
    expect(document.querySelector(".remote-chip")?.getAttribute("data-route")).toBe("vpn");
    expect(document.querySelector(".remote-chip-full")?.textContent).toBe("Über VPN – verschlüsselt durch das VPN");
  });

  it("names the VPN on this device as a cause only where the way on the road is known", async () => {
    const hint = "Unterwegs? Dann muss das VPN auf diesem Gerät verbunden sein.";
    await show({ state: "closed", attemptsFailed: 2 });
    expect(overlayText()).not.toContain(hint);
    cleanup();
    await show({ state: "closed", attemptsFailed: 2, vpn: { origin: "http://100.101.102.103:47823", named: null } });
    expect(overlayText()).toContain(hint);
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

  it("says calmly that the PC sleeps only after two failed attempts or 10 s away, with the time of the last connection", async () => {
    const lastConnected = new Date(2026, 11, 13, 22, 14).getTime();
    // One failed attempt (the HTTP fallback may mend it at once): still only the banner (finding B-1).
    await show({ state: "connecting", everOpen: true, attemptsFailed: 1, awaySince: Date.now(), lastConnected });
    expect(overlayText()).toBeNull();
    expect(document.querySelector(".remote-banner")?.textContent).toBe("Verbinde … · Daten von 22:14");
    cleanup();
    await show({ state: "connecting", everOpen: true, attemptsFailed: 2, awaySince: Date.now(), lastConnected });
    expect(overlayText()).toContain("PC schläft oder ist aus · zuletzt verbunden 22:14");
    expect(document.querySelector(".remote-banner")).toBeNull();
    cleanup();
    // Away for 10 s without a counted attempt (the check after the lock screen and a hanging retry): now it sleeps.
    await show({ state: "connecting", everOpen: true, attemptsFailed: 0, awaySince: Date.now(), lastConnected });
    expect(overlayText()).toBeNull();
    await later(ASLEEP_AFTER_MS + 100);
    expect(overlayText()).toContain("PC schläft oder ist aus");
    cleanup();
    // Never connected since the page loaded: Verbinde …, after two failed attempts the PC sleeps.
    await show({ state: "connecting", everOpen: false, awaySince: Date.now() });
    expect(overlayText()).toContain("Verbinde …");
    cleanup();
    await show({ state: "closed", everOpen: false, attemptsFailed: 2, awaySince: Date.now() });
    expect(overlayText()).toContain("PC schläft oder ist aus");
  });

  it("asks after a while whether the PC has a new address and keeps the device sheet in reach", async () => {
    // A PC on a new address is never found again by this page; the card says what to do.
    const hint = "Hat der PC eine neue Adresse? Dann am PC neu koppeln (Einstellungen → Handy & Tablet → Gerät koppeln).";
    const reasons = () => [...document.querySelectorAll(".remote-card-reasons li")].map((li) => li.textContent);
    const onSheet = vi.fn();
    const at = Date.now();
    await render(<RemoteLinkContext.Provider value={linkWith({ state: "closed", everOpen: true, attemptsFailed: 2, awaySince: at })}><ConnectionState onSheet={onSheet} /></RemoteLinkContext.Provider>);
    expect(overlayText()).toContain("PC schläft oder ist aus");
    expect(reasons()).toEqual([]);
    await later(NEW_ADDRESS_AFTER_MS + 100);
    // The likely first: honest questions, none of them claimed.
    expect(reasons()).toEqual(["Ist der PC an und wach?", "Ist dieses Gerät im selben WLAN wie der PC?", hint]);
    const sheet = [...document.querySelectorAll<HTMLButtonElement>(".remote-overlay button")].find((b) => b.textContent === "Dieses Gerät")!;
    sheet.click();
    expect(onSheet).toHaveBeenCalledTimes(1);
    cleanup();
    // After several failed attempts as well; while the sheet is open, no card covers it.
    await render(<RemoteLinkContext.Provider value={linkWith({ state: "closed", everOpen: true, attemptsFailed: NEW_ADDRESS_ATTEMPTS, awaySince: Date.now() })}><ConnectionState onSheet={onSheet} /></RemoteLinkContext.Provider>);
    expect(overlayText()).toContain(hint);
    cleanup();
    await render(<RemoteLinkContext.Provider value={linkWith({ state: "closed", everOpen: true, attemptsFailed: NEW_ADDRESS_ATTEMPTS, awaySince: Date.now() })}><ConnectionState onSheet={onSheet} sheetOpen /></RemoteLinkContext.Provider>);
    expect(overlayText()).toBeNull();
    expect(document.querySelector(".remote-dot")).not.toBeNull();
  });

  it("tells the Home Screen app that its icon keeps the old address: a new one is needed", async () => {
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)", maxTouchPoints: 5, standalone: true });
    await show({ state: "closed", everOpen: false, attemptsFailed: NEW_ADDRESS_ATTEMPTS, awaySince: Date.now() });
    expect(overlayText()).toContain("Hat der PC eine neue Adresse? Dann lösche dieses EmberDeck-Symbol und kopple am PC neu (Einstellungen → Handy & Tablet → Gerät koppeln).");
  });

  it("offers to try again at once, on a cold start as well, and says for a moment that it does", async () => {
    const onRetry = vi.fn();
    await render(<RemoteLinkContext.Provider value={linkWith({ state: "closed", everOpen: false, attemptsFailed: 2, awaySince: Date.now() })}><ConnectionState onRetry={onRetry} /></RemoteLinkContext.Provider>);
    const button = () => [...document.querySelectorAll<HTMLButtonElement>(".remote-overlay button")].find((b) => b.textContent === "Erneut versuchen")!;
    await act(async () => { button().click(); });
    expect(onRetry).toHaveBeenCalledOnce();
    expect(button().getAttribute("aria-busy")).toBe("true");
    // Tapped again meanwhile: one attempt is enough.
    await act(async () => { button().click(); });
    expect(onRetry).toHaveBeenCalledOnce();
    await later(RETRY_SHOWN_MS + 10);
    expect(button().getAttribute("aria-busy")).toBe("false");
    await act(async () => { button().click(); });
    expect(onRetry).toHaveBeenCalledTimes(2);
  });

  it("says that EmberDeck is being updated while the PC is away for it, not that the PC sleeps, and not for ever", async () => {
    const onCover = vi.fn();
    const away = { state: "closed" as const, everOpen: true, awaySince: Date.now(), attemptsFailed: 0, updating: true };
    await render(<RemoteLinkContext.Provider value={linkWith(away)}><ConnectionState onCover={onCover} /></RemoteLinkContext.Provider>);
    const text = "EmberDeck wird aktualisiert …Diese Seite verbindet sich danach von selbst.";
    expect(overlayText()).toBe(text);
    // On the ground of the update card (updateCard.css); the other cards keep theirs.
    const ground = () => document.querySelector(".remote-overlay.over-dashboard")?.hasAttribute("data-updating");
    expect(ground()).toBe(true);
    expect(onCover).toHaveBeenLastCalledWith(true);
    expect(document.querySelector(".remote-banner")).toBeNull();
    // Attempts that fail meanwhile are part of it.
    await render(<RemoteLinkContext.Provider value={linkWith({ ...away, attemptsFailed: 5 })}><ConnectionState onCover={onCover} /></RemoteLinkContext.Provider>);
    await later(NEW_ADDRESS_AFTER_MS - 1000);
    expect(overlayText()).toBe(text);
    await later(2000);
    expect(overlayText()).toContain("PC schläft oder ist aus");
    expect(ground()).toBe(false);
    cleanup();
    // The new version wants a new page; an open sheet stays uncovered; a link that is there says nothing.
    await show({ ...away, state: "outdated" });
    expect(overlayText()).toContain("EmberDeck wurde aktualisiert");
    cleanup();
    await render(<RemoteLinkContext.Provider value={linkWith(away)}><ConnectionState sheetOpen /></RemoteLinkContext.Provider>);
    expect(overlayText()).toBeNull();
    cleanup();
    await show({ state: "open", updating: true });
    expect(overlayText()).toBeNull();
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

  it("opens the fitting page at once when this one showed nothing yet, as after a start from the browser's own store", async () => {
    const reload = vi.fn();
    await show({ state: "outdated", everOpen: false }, reload);
    await later(0);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("waits for the PC when the fitting page comes neither from home nor from the road", async () => {
    const open = vi.fn();
    const renew = vi.fn<() => Promise<(() => void) | null>>().mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValue(open);
    await render(<RemoteLinkContext.Provider value={linkWith({ state: "outdated", everOpen: false })}><ConnectionState renew={renew} /></RemoteLinkContext.Provider>, { strict: false });
    await later(0);
    expect(overlayText()).toContain("Die neue Seite kommt, sobald der PC wieder erreichbar ist.");
    // Asked again by itself; what did not open does not count as a reload.
    expect(document.querySelector(".remote-overlay button")).toBeNull();
    expect(sessionStorage.getItem(RELOAD_KEY)).toBeNull();
    await later(RENEW_AGAIN_MS);
    expect(open).not.toHaveBeenCalled();
    await later(RENEW_AGAIN_MS);
    expect(open).toHaveBeenCalledOnce();
  });

  it("offers to load anew by hand when the fitting page only opened over this one, as on an iPhone on the road", async () => {
    const open = vi.fn(), renew = vi.fn(async () => open);
    await render(<RemoteLinkContext.Provider value={linkWith({ state: "outdated", everOpen: false })}><ConnectionState renew={renew} /></RemoteLinkContext.Provider>, { strict: false });
    await later(0);
    expect(open).toHaveBeenCalledOnce();
    await later(STILL_HERE_MS - 100);
    expect(document.querySelector(".remote-overlay button")).toBeNull();
    await later(100);
    const button = document.querySelector<HTMLButtonElement>(".remote-overlay button")!;
    expect(button.textContent).toBe("Neu laden");
    // Nothing more by itself: only the person opens it again.
    await later(RENEW_AGAIN_MS * 3);
    expect(open).toHaveBeenCalledOnce();
    await act(async () => { button.click(); });
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("says PC antwortet nicht with the code and Neu verbinden when the link is open but the PC's first data does not come", async () => {
    const reload = vi.fn();
    const cover = vi.fn();
    const view = (ready: boolean) => <RemoteLinkContext.Provider value={linkWith({ state: "open" })}>
      <ConnectionState reload={reload} ready={ready} onCover={cover} /></RemoteLinkContext.Provider>;
    await render(view(false));
    await later(INIT_TIMEOUT_MS - 100);
    expect(overlayText()).toBeNull();
    await later(200);
    expect(overlayText()).toContain("PC antwortet nicht");
    expect(overlayText()).toContain("EmberDeck am PC schickt keine Daten");
    expect(overlayText()).toContain("Code: E-INIT-TIMEOUT");
    expect(cover).toHaveBeenLastCalledWith(true);
    const button = [...document.querySelectorAll(".remote-overlay button")].find((b) => b.textContent === "Neu verbinden") as HTMLButtonElement;
    button.click();
    expect(reload).toHaveBeenCalledTimes(1);
    // The data arrives after all: the card goes.
    await render(view(true));
    expect(overlayText()).toBeNull();
    expect(cover).toHaveBeenLastCalledWith(false);
  });

  it("keeps E-INIT-TIMEOUT for the PC and names the next step there and the diagnosis view", async () => {
    localStorage.removeItem(BOOT_LOG_KEY);
    await render(<RemoteLinkContext.Provider value={linkWith({ state: "open" })}><ConnectionState ready={false} /></RemoteLinkContext.Provider>);
    await later(INIT_TIMEOUT_MS + 100);
    expect(readBootLog(Date.now())).toEqual([{ code: "E-INIT-TIMEOUT", stage: "init", at: Date.now() }]);
    expect(overlayText()).toContain("Am PC: Einstellungen → Handy & Tablet → „Es klappt nicht?“");
    const diag = document.querySelector(".remote-overlay .remote-diag-link") as HTMLButtonElement;
    expect(diag.textContent).toBe("Diagnose anzeigen");
    expect(diag.type).toBe("button");
    localStorage.removeItem(BOOT_LOG_KEY);
  });

  it("counts the wait for the first data from the session's start, also after a switch to the HTTP fallback", async () => {
    const view = (sessionAt: number) => <RemoteLinkContext.Provider value={linkWith({ state: "open", sessionAt })}>
      <ConnectionState ready={false} /></RemoteLinkContext.Provider>;
    await render(view(Date.now()));
    await later(INIT_TIMEOUT_MS - 1000);
    // A new session (the HTTP fallback took over): the count starts again.
    await render(view(Date.now()));
    await later(2000);
    expect(overlayText()).toBeNull();
    await later(INIT_TIMEOUT_MS);
    expect(overlayText()).toContain("Code: E-INIT-TIMEOUT");
  });

  it("says PC antwortet nicht with Neu verbinden instead of the sleeping PC when the PC still answers", async () => {
    const reload = vi.fn();
    const probe = vi.fn(() => Promise.resolve(true));
    const view = (patch: Partial<LinkState>) => <RemoteLinkContext.Provider value={linkWith(patch)}>
      <ConnectionState reload={reload} probe={probe} /></RemoteLinkContext.Provider>;
    // Not asked while the link is only being rebuilt (the banner).
    await render(view({ state: "connecting", everOpen: true, attemptsFailed: 1, awaySince: Date.now() }));
    expect(probe).not.toHaveBeenCalled();
    // Away long enough: asked, and the PC answers – EmberDeck's link hangs, the PC is awake.
    await render(view({ state: "connecting", everOpen: true, attemptsFailed: 2, awaySince: Date.now() }));
    await later(0);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(overlayText()).toContain("PC antwortet nicht");
    expect(overlayText()).toContain("Der PC ist erreichbar, aber EmberDeck nimmt die Verbindung nicht an.");
    expect(overlayText()).not.toContain("PC schläft");
    const button = [...document.querySelectorAll(".remote-overlay button")].find((b) => b.textContent === "Neu verbinden") as HTMLButtonElement;
    button.click();
    expect(reload).toHaveBeenCalledTimes(1);
    // Asked again after the next failed attempt; a PC that answers nothing sleeps.
    probe.mockImplementation(() => Promise.resolve(false));
    await render(view({ state: "closed", everOpen: true, attemptsFailed: 3, awaySince: Date.now() }));
    await later(0);
    expect(probe).toHaveBeenCalledTimes(2);
    expect(overlayText()).toContain("PC schläft oder ist aus");
  });

  it("asks the PC for one small file of its own, without cache, and gives up after a while", async () => {
    const { pageAnswers, PROBE_WAIT_MS } = await import("./ConnectionState");
    const ok = vi.fn(() => Promise.resolve({ ok: true } as Response));
    expect(await pageAnswers(ok as unknown as typeof fetch)).toBe(true);
    expect(ok).toHaveBeenCalledWith("/manifest.webmanifest", expect.objectContaining({ cache: "no-store", credentials: "omit" }));
    expect(await pageAnswers((() => Promise.resolve({ ok: false } as Response)) as unknown as typeof fetch)).toBe(false);
    expect(await pageAnswers((() => Promise.reject(new Error("down"))) as unknown as typeof fetch)).toBe(false);
    // A request that hangs is aborted.
    const hanging = vi.fn((_: string, init?: RequestInit) => new Promise<Response>((_, fail) => init?.signal?.addEventListener("abort", () => fail(new Error("aborted")))));
    const answer = pageAnswers(hanging as unknown as typeof fetch);
    await later(PROBE_WAIT_MS + 10);
    expect(await answer).toBe(false);
  });

  it("never says PC antwortet nicht once the data is there", async () => {
    await render(<RemoteLinkContext.Provider value={linkWith({ state: "open" })}><ConnectionState ready /></RemoteLinkContext.Provider>);
    await later(INIT_TIMEOUT_MS * 3);
    expect(overlayText()).toBeNull();
  });
});
