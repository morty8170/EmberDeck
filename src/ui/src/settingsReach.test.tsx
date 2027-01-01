// Component tests (happy-dom, no host): every global option has a place in the settings that the search reaches.
// Discord 1581462048297062605: two Claude options existed only in the KI-Center and the search did not find them. For
// each index entry that names a setting (and the options the host keeps), the section opens and carries the label the
// search scrolls to; the KI-Center and the settings switch the same setting; a card option opens that card's settings.
// Monitors and names are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, render, type } from "./test/dom";
import { emptySnapshot } from "./snapshotStore";
import { defaultProfile, newWidget } from "./profile";
import { setLanguage, t } from "./i18n";
import { SettingsDialog } from "./dialogs/SettingsDialog";
import { findLabel } from "./dialogs/searchHit";
import { allowAll } from "./devices/RightsPart";
import { labelsMissingInName } from "./test/labelInName";
import { openWidgetSettingsEvent } from "./dialogs/openWidgetSettings";
import { HelpPanel } from "./onboarding/HelpPanel";
import { AgentCenterDialog } from "./agents/lazyCenter";
import { FeatureSettings } from "./FeatureSettings";
import { searchSettings, settingIndex } from "./settingsSearch";
import type { Monitor, Snapshot } from "./types";

const monitor: Monitor = { id: "D1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 1280, height: 720 };
const snapshot = (claude: Partial<Snapshot["claude"]> = {}): Snapshot => ({ ...emptySnapshot, monitors: [monitor],
  claude: { status: "CLI angemeldet", sessions: [], installed: true, ...claude } });
const answers: Record<string, unknown> = {
  "settings.read": { autostartAvailable: true, autostartEnabled: false, integrations: { games: { steamGridDb: false }, discord: { configured: false, consoleFallback: false } } },
  // "both": the panel's monitor options are shown (with "devices" alone they are hidden, settingsNav.test.tsx).
  "remote.status": { usage: "both", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok",
    category: "private", isolated: false, startHidden: true, pairing: null, devices: [], interfaces: [], usb: { enabled: false, devices: [] } },
  "remote.defaults": { ...allowAll },
  "integrations.status": { github: { authenticated: false }, markets: { coingecko: false, twelvedata: false }, steam: { key: false },
    spotify: { connected: false, redirectUri: "http://127.0.0.1/callback", signingIn: false }, discordText: { enabled: false } },
};
beforeEach(() => {
  (window as unknown as { happyDOM: { setViewport: (v: { width: number; height: number }) => void } }).happyDOM.setViewport({ width: 1280, height: 720 });
  fakeDeck.reset({ snapshot: snapshot() });
  fakeDeck.actions.run.mockImplementation(async (method: string) => answers[method]);
});
afterEach(() => {
  setLanguage("de");
  cleanup();
  vi.useRealTimers();
});
const help = <HelpPanel onRerunSetup={vi.fn()} onStartTour={vi.fn()} onOpenTab={vi.fn()} />;
const open = (tab: string, onClose = vi.fn()) => render(<SettingsDialog mode="standard" initialTab={tab} onClose={onClose} actions={null} help={help} />);
const pane = () => document.querySelector(".settings-pane");
const switchOf = (label: string) => getByRole("switch", label) as HTMLInputElement;

/** Options the host keeps instead of the profile (Claude's settings, Windows, Home Assistant, remote.json). */
const hostOptions = ["Gespräche hier zeigen", "Freigaben hier beantworten", "EmberDeck mit Windows starten", "Home Assistant verbinden",
  "EmberDeck zeigen auf", "Handy & Tablet", "Gekoppelte Geräte", "Firewall-Freigabe", "Unsichtbar im Infobereich starten", "Port", "Hardwarehelligkeit", "Meldungen von Home Assistant"];

describe("global options in the settings", () => {
  const options = settingIndex.filter((e) => e.tab && (e.keys?.length || hostOptions.includes(e.label)));
  it.each(options.map((e) => [e.tab!, e.label] as const))("%s shows „%s“ where the search scrolls to", async (tab, label) => {
    await open(tab);
    expect(findLabel(pane(), t(label)), `${tab}: ${label}`).not.toBeNull();
  });

  it("has the KI-Agenten section with the options of the KI-Center", async () => {
    await open("agents");
    expect(document.querySelector('nav [data-tour="settings-tab-agents"]')?.getAttribute("aria-current")).toBe("page");
    expect(switchOf("Limits von selbst aktualisieren").checked).toBe(false);
    expect(switchOf("Bei jeder Antwort melden").checked).toBe(false);
    // Approvals need the local connection first; the switch says so instead of failing in the host.
    expect(switchOf("Freigaben hier beantworten").disabled).toBe(true);
    expect(pane()!.textContent).toContain("Geht, sobald „Gespräche hier zeigen“ an ist.");
  });

  it("switches the same setting as the KI-Center", async () => {
    await open("agents");
    await click(switchOf("Limits von selbst aktualisieren"));
    expect(fakeDeck.profile.settings.claudeLimitsAuto).toBe(true);
    cleanup();
    await render(<AgentCenterDialog start="claude" onClose={vi.fn()} onRequest={vi.fn()} />);
    // Behind the line with the limits, on every page of Claude.
    await click(document.querySelector(".ki-limits")!);
    expect(switchOf("Limits von selbst aktualisieren").checked).toBe(true);
    await click(switchOf("Limits von selbst aktualisieren"));
    expect(fakeDeck.profile.settings.claudeLimitsAuto).toBe(false);
  });

  it("switches the battery queries to receivers for the whole PC in a battery card's settings, on unless switched off", async () => {
    const setDraft = vi.fn();
    const label = "Akkustand von Funkempfängern abfragen";
    await render(<FeatureSettings widget={newWidget("batteries")} draft={{}} setDraft={setDraft} />);
    expect(switchOf(label).checked).toBe(true);
    await click(switchOf(label));
    expect(fakeDeck.profile.settings.batteryReceivers).toBe(false);
    cleanup();
    await render(<FeatureSettings widget={newWidget("batteries")} draft={{}} setDraft={setDraft} />);
    expect(switchOf(label).checked).toBe(false);
    await click(switchOf(label));
    expect("batteryReceivers" in fakeDeck.profile.settings).toBe(false);
    expect(setDraft).not.toHaveBeenCalled();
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

  it("opens the folded part a hit lies in, also one inside another", async () => {
    await open("themes");
    for (const [query, label, part] of [["Port", "Port", "Erweitert: Port und Netzwerkadapter"], ["Standardrechte", "Standardrechte für neue Geräte", "Standardrechte für neue Geräte"],
      ["eigenes adb", "Per USB (Android)", "Per USB (Android)"], ["Zugriff im Heimnetz", "Adresse und Verschlüsselung", "Adresse und Verschlüsselung"]] as const) {
      await click(document.querySelector(".settings-search-toggle")!);
      await type(document.querySelector<HTMLInputElement>('input[type="search"]')!, query);
      await click([...document.querySelectorAll(".settings-search-results button")].find((b) => b.textContent?.startsWith(label))!);
      // The hit is shown a moment after its section is there.
      await act(async () => { await new Promise((shown) => setTimeout(shown, 160)); });
      expect([...pane()!.querySelectorAll<HTMLDetailsElement>("details.remote-fold")].find((d) => d.querySelector("summary strong")?.textContent === part)?.open, query).toBe(true);
      expect(pane()!.querySelector(".search-hit")?.textContent, query).toContain(label);
    }
  });

  it("shows both areas as tiles on small panels, each with its short text", async () => {
    (window as unknown as { happyDOM: { setViewport: (v: { width: number; height: number }) => void } }).happyDOM.setViewport({ width: 800, height: 480 });
    await open("");
    expect(getByRole("button", "Anzeige & Geräte").textContent).toContain("Panel, Handy & Tablet, Helligkeit");
    expect(getByRole("button", "Handy & Tablet").textContent).toContain("Geräte, Koppeln, Rechte, USB");
    await click(getByRole("button", "Handy & Tablet"));
    expect(findLabel(pane(), "Gekoppelte Geräte")).not.toBeNull();
  });

  it("finds the Claude options by search and opens their section", async () => {
    await open("themes");
    await click(document.querySelector(".settings-search-toggle")!);
    await type(document.querySelector<HTMLInputElement>('input[type="search"]')!, "Claude Limits");
    const hit = [...document.querySelectorAll(".settings-search-results button")].find((b) => b.textContent?.startsWith("Limits von selbst aktualisieren"))!;
    expect(hit.textContent).toContain("KI-Agenten");
    await click(hit);
    expect(document.querySelector('nav [data-tour="settings-tab-agents"]')?.getAttribute("aria-current")).toBe("page");
    expect(switchOf("Limits von selbst aktualisieren")).toBeTruthy();
  });
});

describe("every section", () => {
  const usb = { enabled: true, state: "ready", devices: [], adb: { found: true } };
  const sections = ["themes", "appearance", "background", "layouts", "pages", "navigation", "shortcuts", "display", "remote", "hotkeys", "automation",
    "integrations", "agents", "ha", "weather", "notifications", "security", "report", "help"];
  it.each(["de", "en"] as const)("has headings the search finds, and names that contain what the controls show (%s)", async (language) => {
    setLanguage(language);
    const missing: string[] = [], unnamed: string[] = [];
    for (const tab of sections) {
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "remote.status" ? { ...(answers[method] as object), usb } : answers[method]);
    await open(tab);
    const headings = [...pane()!.querySelectorAll("h3, summary")].map((h) => (h.querySelector("h3, strong") ?? h.querySelector("span") ?? h).textContent!.replace(/\s+/g, " ").replace(/ · \d+\/\d+$/, "").trim())
      // Not names of a part: the step-by-step guides, a check still running, the report's step numbers, versions.
      .filter((heading) => heading && !/^((Anleitung|Guide): .*|(Wird geprüft|Checking) …|\d+|.* \d+\.\d+\.\d+|[„“].*(“ anpassen|”.*)|Customi[sz]e .*)$/.test(heading));
    // "Sicherheit & Kompatibilität" shows its parts only with the host's answer; its entries are checked by the index test.
    if (tab !== "security") expect(headings.length, tab).toBeGreaterThan(0);
    const find = searchSettings;
    missing.push(...headings.filter((heading) => !find(heading).some((e) => e.tab === tab)).map((heading) => `${tab}: ${heading}`));
    // Cards named by their design, theme or template: the sample is a picture, the line below it is their description,
    // and "Aktiv" is the pressed state.
    unnamed.push(...labelsMissingInName(document.body, ".design-option,.style-main,.standby-templates [role=radio]").map((found) => `${tab}: ${found}`));
    cleanup();
    }
    expect([...new Set(missing)]).toEqual([]);
    expect([...new Set(unnamed)]).toEqual([]);
  }, 60_000);
  it("by what they used to be called, too", () => {
    const tabsFor = (query: string) => searchSettings(query).map((e) => `${e.tab}: ${e.label}`);
    expect(tabsFor("Mitteilungen")).toContain("notifications: Meldungen");
    expect(tabsFor("Meldungen")).toEqual(expect.arrayContaining(["notifications: Meldungen", "ha: Meldungen von Home Assistant"]));
    expect(tabsFor("Monitorhelligkeit")).toContain("display: Hardwarehelligkeit");
    expect(tabsFor("Layout bearbeiten")).toContain("remote: Gekoppelte Geräte");
    expect(tabsFor("USB")).toContain("remote: Per USB (Android)");
    for (const old of ["Gerätezentrale", "Geräte & Layouts"]) expect(tabsFor(old), old).toEqual(["remote: Handy & Tablet", "remote: Gekoppelte Geräte"]);
    expect(tabsFor("Zugriff im Heimnetz")).toContain("remote: Adresse und Verschlüsselung");
  });
  it("by English words, whatever the language", () => {
    for (const language of ["de", "en"] as const) {
      setLanguage(language);
      const tabsFor = (query: string) => searchSettings(query).map((e) => `${e.tab}: ${e.label}`);
      for (const [query, hit] of [["pairing", "Gekoppelte Geräte"], ["pair a device", "Gekoppelte Geräte"], ["rights", "Standardrechte für neue Geräte"], ["permissions", "Gekoppelte Geräte"], ["USB", "Per USB (Android)"], ["cable", "Per USB (Android)"],
        ["phone", "Handy & Tablet"], ["encryption", "Adresse und Verschlüsselung"], ["address", "Adresse und Verschlüsselung"], ["firewall", "Firewall-Freigabe"], ["device center", "Handy & Tablet"], ["edit layout", "Gekoppelte Geräte"],
        ["home network access", "Adresse und Verschlüsselung"], ["rename", "Gekoppelte Geräte"], ["unpair", "Gekoppelte Geräte"], ["app update", "Per USB (Android)"], ["not working", "Handy & Tablet"]] as const) expect(tabsFor(query), `${language}: ${query}`).toContain(`remote: ${hit}`);
      expect(tabsFor("second screen"), language).toContain("display: EmberDeck zeigen auf");
    }
  });
  it("with the setting of that name first", () => {
    const first = (language: "de" | "en", queries: [string, string][]) => {
      setLanguage(language);
      for (const [query, hit] of queries) expect(searchSettings(query).map((e) => `${e.tab}: ${e.label}`)[0], `${language}: ${query}`).toBe(hit);
    };
    first("de", [["Handy", "remote: Handy & Tablet"], ["Tablet", "remote: Handy & Tablet"], ["Update", "help: Updates"], ["App-Update", "remote: Per USB (Android)"], ["Zurücksetzen", "help: Zurücksetzen"], ["Nicht stören", "notifications: Nicht stören"],
      ["Wetter", "weather: Wetter"], ["Es klappt nicht", "remote: Handy & Tablet"]]);
    first("en", [["phone", "remote: Handy & Tablet"], ["tablet", "remote: Handy & Tablet"], ["update", "help: Updates"], ["app update", "remote: Per USB (Android)"], ["reset", "help: Zurücksetzen"], ["do not disturb", "notifications: Nicht stören"],
      ["weather", "weather: Wetter"], ["not working", "remote: Handy & Tablet"]]);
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
