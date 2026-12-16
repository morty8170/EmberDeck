// Component tests (happy-dom, no host): every global option has a place in the settings that the search reaches.
// Discord 1581462048297062605: two Claude options existed only in the KI-Center and the search did not find them. For
// each index entry that names a setting (and the options the host keeps), the section opens and carries the label the
// search scrolls to; the KI-Center and the settings switch the same setting; a card option opens that card's settings.
// Monitors and names are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, render, type } from "./test/dom";
import { emptySnapshot } from "./snapshotStore";
import { defaultProfile, newWidget } from "./profile";
import { t } from "./i18n";
import { SettingsDialog } from "./dialogs/SettingsDialog";
import { findLabel } from "./dialogs/searchHit";
import { openWidgetSettingsEvent } from "./dialogs/WidgetSettings";
import { HelpPanel } from "./onboarding/HelpPanel";
import { AgentCenter } from "./AgentDialogs";
import { settingIndex } from "./settingsSearch";
import type { Monitor, Snapshot } from "./types";

const monitor: Monitor = { id: "D1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 1280, height: 720 };
const snapshot = (claude: Partial<Snapshot["claude"]> = {}): Snapshot => ({ ...emptySnapshot, monitors: [monitor],
  claude: { status: "CLI angemeldet", sessions: [], installed: true, ...claude } });
const answers: Record<string, unknown> = {
  "settings.read": { autostartAvailable: true, autostartEnabled: false, integrations: { games: { steamGridDb: false }, discord: { configured: false, consoleFallback: false } } },
  // "both": the panel's monitor options are shown (with "devices" alone they are hidden, settingsNav.test.tsx).
  "remote.status": { usage: "both", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok",
    category: "private", isolated: false, startHidden: true, pairing: null, devices: [], interfaces: [] },
  "integrations.status": { github: { authenticated: false }, markets: { coingecko: false, twelvedata: false }, steam: { key: false },
    spotify: { connected: false, redirectUri: "http://127.0.0.1/callback", signingIn: false }, discordText: { enabled: false } },
};
beforeEach(() => {
  (window as unknown as { happyDOM: { setViewport: (v: { width: number; height: number }) => void } }).happyDOM.setViewport({ width: 1280, height: 720 });
  fakeDeck.reset({ snapshot: snapshot() });
  fakeDeck.actions.run.mockImplementation(async (method: string) => answers[method]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const help = <HelpPanel onRerunSetup={vi.fn()} onStartTour={vi.fn()} onOpenTab={vi.fn()} />;
const open = (tab: string, onClose = vi.fn()) => render(<SettingsDialog mode="standard" initialTab={tab} onClose={onClose} actions={null} help={help} />);
const pane = () => document.querySelector(".settings-pane");
const switchOf = (label: string) => getByRole("switch", label) as HTMLInputElement;

/** Options the host keeps instead of the profile (Claude's settings, Windows, Home Assistant, remote.json). */
const hostOptions = ["Lokales Claude anbinden", "Freigaben externer Claude-Sitzungen am Panel beantworten", "EmberDeck mit Windows starten", "Home Assistant verbinden",
  "EmberDeck zeigen auf", "Handy & Tablet", "Gekoppelte Geräte", "Firewall-Freigabe", "Unsichtbar im Infobereich starten", "Port"];

describe("global options in the settings", () => {
  const options = settingIndex.filter((e) => e.tab && (e.keys?.length || hostOptions.includes(e.label)));
  it.each(options.map((e) => [e.tab!, e.label] as const))("%s shows „%s“ where the search scrolls to", async (tab, label) => {
    await open(tab);
    expect(findLabel(pane(), t(label)), `${tab}: ${label}`).not.toBeNull();
  });

  it("has the KI-Agenten section with the options of the KI-Center", async () => {
    await open("agents");
    expect(document.querySelector('nav [data-tour="settings-tab-agents"]')?.getAttribute("aria-current")).toBe("page");
    expect(switchOf("Claude-Limits automatisch aktualisieren").checked).toBe(false);
    expect(switchOf("Jede Antwort beobachteter Sitzungen melden").checked).toBe(false);
    // Approvals need the local connection first; the switch says so instead of failing in the host.
    expect(switchOf("Freigaben externer Claude-Sitzungen am Panel beantworten").disabled).toBe(true);
    expect(pane()!.textContent).toContain("Braucht zuerst „Lokales Claude anbinden“.");
  });

  it("switches the same setting as the KI-Center", async () => {
    await open("agents");
    await click(switchOf("Claude-Limits automatisch aktualisieren"));
    expect(fakeDeck.profile.settings.claudeLimitsAuto).toBe(true);
    cleanup();
    await render(<AgentCenter initialProvider="claude" onClose={vi.fn()} />);
    expect(switchOf("Claude-Limits automatisch aktualisieren").checked).toBe(true);
    await click(switchOf("Claude-Limits automatisch aktualisieren"));
    expect(fakeDeck.profile.settings.claudeLimitsAuto).toBe(false);
  });

  it("area reachable via search", async () => {
    await open("themes");
    await click(document.querySelector(".settings-search-toggle")!);
    await type(document.querySelector<HTMLInputElement>('input[type="search"]')!, "iPhone");
    const hit = [...document.querySelectorAll(".settings-search-results button")].find((b) => b.textContent?.startsWith("Handy & Tablet"))!;
    expect(hit.querySelector("small")?.textContent).toBe("Handy & Tablet");
    await click(hit);
    expect(document.querySelector('nav [data-tour="settings-tab-remote"]')?.getAttribute("aria-current")).toBe("page");
    expect(findLabel(pane(), "Gekoppelte Geräte")).not.toBeNull();
    // The switch of "Anzeige & Geräte" is found by what people call it.
    await click(document.querySelector(".settings-search-toggle")!);
    await type(document.querySelector<HTMLInputElement>('input[type="search"]')!, "zweiter Bildschirm");
    const usage = [...document.querySelectorAll(".settings-search-results button")].find((b) => b.textContent?.startsWith("EmberDeck zeigen auf"))!;
    expect(usage.querySelector("small")?.textContent).toBe("Anzeige & Geräte");
  });

  it("shows both areas as tiles on small panels, each with its short text", async () => {
    (window as unknown as { happyDOM: { setViewport: (v: { width: number; height: number }) => void } }).happyDOM.setViewport({ width: 800, height: 480 });
    await open("");
    expect(getByRole("button", "Anzeige & Geräte").textContent).toContain("Panel, Handy & Tablet, Helligkeit");
    expect(getByRole("button", "Handy & Tablet").textContent).toContain("Koppeln, Geräte, Status, Firewall");
    await click(getByRole("button", "Handy & Tablet"));
    expect(findLabel(pane(), "Gekoppelte Geräte")).not.toBeNull();
  });

  it("finds the Claude options by search and opens their section", async () => {
    await open("themes");
    await click(document.querySelector(".settings-search-toggle")!);
    await type(document.querySelector<HTMLInputElement>('input[type="search"]')!, "Claude Limits");
    const hit = [...document.querySelectorAll(".settings-search-results button")].find((b) => b.textContent?.startsWith("Claude-Limits automatisch aktualisieren"))!;
    expect(hit.textContent).toContain("KI-Agenten");
    await click(hit);
    expect(document.querySelector('nav [data-tour="settings-tab-agents"]')?.getAttribute("aria-current")).toBe("page");
    expect(switchOf("Claude-Limits automatisch aktualisieren")).toBeTruthy();
  });
});

describe("options of one card in the search", () => {
  const search = async (text: string) => {
    await click(document.querySelector(".settings-search-toggle")!);
    await type(document.querySelector<HTMLInputElement>('input[type="search"]')!, text);
    return [...document.querySelectorAll(".settings-search-results button")].find((b) => b.textContent?.startsWith(text))!;
  };
  it("opens the settings of that card and says it applies to that card only", async () => {
    const profile = defaultProfile();
    const mixer = newWidget("mixer", 0, 0);
    profile.layouts.standard = [{ id: "p1", name: "Seite 1", widgets: [newWidget("clock", 6, 0)] }, { id: "p2", name: "Seite 2", widgets: [mixer] }];
    fakeDeck.reset({ profile, snapshot: snapshot() });
    const seen: unknown[] = [];
    const listener = (event: Event) => seen.push((event as CustomEvent).detail);
    window.addEventListener(openWidgetSettingsEvent, listener);
    try {
      const onClose = vi.fn();
      await open("themes", onClose);
      const hit = await search("Apps im Mixer");
      expect(hit.querySelector("small")!.textContent).toMatch(/^Karte „.+“$/);
      await click(hit);
      expect(onClose).toHaveBeenCalled();
      expect(seen).toEqual([{ id: mixer.id, focus: "Apps im Mixer" }]);
      expect(fakeDeck.actions.toast).toHaveBeenCalledWith(expect.stringContaining("gilt nur für diese Karte"));
    } finally {
      window.removeEventListener(openWidgetSettingsEvent, listener);
    }
  });
  it("says where it would be when no such card is on the pages", async () => {
    const profile = defaultProfile();
    profile.layouts.standard = [{ id: "p1", name: "Seite 1", widgets: [] }];
    fakeDeck.reset({ profile, snapshot: snapshot() });
    const onClose = vi.fn();
    await open("themes", onClose);
    await click(await search("Notfall-Hotkey"));
    expect(onClose).not.toHaveBeenCalled();
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(expect.stringContaining("Auf deinen Seiten gibt es noch keine"));
  });
});
