// Component tests (happy-dom, no host): the settings sections that have their own file in dialogs/ and no test of their
// own so far. Each one renders with the fake deck and does its main job once: the automatic views with an installed game,
// shortcuts and the menu bar, SteamGridDB and the Discord application, the weather place, a background slider and the
// diagnostics of this PC. Games, places, sensors and names are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, render, settle, type } from "../test/dom";
import { emptySnapshot } from "../snapshotStore";
import { modeRules } from "../modes";
import { dockLabels, modeLabels, type Monitor, type Place } from "../types";
import { setLanguage } from "../i18n";
import { HostDiagnostics } from "./HostDiagnostics";
import { ModeSettings } from "./ModeSettings";
import { DockSettings, ShortcutSettings } from "./DashboardSettings";
import { DiscordApplicationFields, IntegrationSettings, WeatherLocation } from "./ConnectionSettings";
import { BackgroundSlider, backgroundPreviewEvent, type BackgroundPreview } from "./BackgroundSlider";

beforeEach(() => fakeDeck.reset());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const text = () => (document.body.textContent ?? "").replace(/\s+/g, " ");
const answer = (answers: Record<string, unknown>) =>
  fakeDeck.actions.run.mockImplementation(async (method: string) => answers[method]);

describe("diagnostics of this PC (HostDiagnostics)", () => {
  it("shows the version, the monitors, the sensors with a value and the host's own memory", async () => {
    const monitor: Monitor = { id: "D1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 1280, height: 720 };
    fakeDeck.reset({ snapshot: { ...emptySnapshot, monitors: [monitor], resources: { workingSetMB: 98.5, cpuSeconds: 3.25 },
      sensors: [
        { id: "load", name: "CPU", group: "Sample CPU", kind: "Load", unit: "%", value: 12 },
        { id: "clock", name: "Takt", group: "Sample CPU", kind: "Clock", unit: "MHz", value: null },
      ] } });
    await render(<HostDiagnostics version="1.2.3" />);
    expect(getByRole("heading", "Direkt von diesem PC")).toBeTruthy();
    expect(text()).toContain("Version1.2.3");
    expect(text()).toContain("1280 × 720");
    expect(text()).toContain("2 erkannt · 1 mit Messwert");
    expect(text()).toContain("98,5 MB");
  });

  it("names a browser preview and missing values instead of leaving them empty", async () => {
    await render(<HostDiagnostics version="" />);
    expect(text()).toContain("Browser-Vorschau");
    expect(text()).toContain("MonitoreNicht verbunden");
    expect(text()).toContain("Windows-Host RAMNicht verfügbar");
  });
});

describe("automatic views (ModeSettings)", () => {
  it("lists the rules in their order and moves one down", async () => {
    await render(<ModeSettings />);
    expect(getByRole("heading", "Der passende Modus")).toBeTruthy();
    const order = modeRules(fakeDeck.profile.settings).order;
    expect([...document.querySelectorAll(".mode-rule-title strong")].map((title) => title.textContent)).toEqual(order.map((mode) => modeLabels[mode]));
    await click(getByRole("button", `${modeLabels[order[0]]} tiefer`));
    expect(modeRules(fakeDeck.profile.settings).order.slice(0, 2)).toEqual([order[1], order[0]]);
  });

  it("lets an installed game stay out of Gaming", async () => {
    answer({ "games.library": [{ id: "g1", title: "Sample Quest", source: "Steam" }] });
    await render(<ModeSettings />);
    const game = getByRole("switch", "Sample Quest schaltet auf Gaming");
    expect(game.getAttribute("aria-checked")).toBe("true");
    await click(game);
    expect(modeRules(fakeDeck.profile.settings).gamingExcluded).toEqual(["g1"]);
    expect(getByRole("switch", "Sample Quest schaltet auf Gaming").getAttribute("aria-checked")).toBe("false");
  });
});

describe("shortcuts and menu bar (DashboardSettings)", () => {
  it("shows a card per shortcut and saves a new web address from the editor", async () => {
    await render(<ShortcutSettings />);
    expect(getByRole("heading", "Ein Tippen. Dein nächster Schritt.")).toBeTruthy();
    expect(document.querySelectorAll(".shortcut-card").length).toBe(fakeDeck.profile.shortcuts.length + 1);
    await click(getByRole("button", /^Neuer Shortcut/));
    expect(getByRole("heading", "Neuer Shortcut")).toBeTruthy();
    expect((getByRole("button", "Speichern") as HTMLButtonElement).disabled).toBe(true);
    await type(getByRole("textbox", "Name"), "Beispielseite");
    await click(getByRole("radio", "Webseite"));
    await type(getByRole("textbox", "Adresse"), "https://example.com");
    await click(getByRole("button", "Speichern"));
    expect(fakeDeck.profile.shortcuts.at(-1)).toMatchObject({ label: "Beispielseite", type: "url", target: "https://example.com" });
    expect(getByRole("heading", "Ein Tippen. Dein nächster Schritt.")).toBeTruthy();
  });

  it("shows the menu bar in its order, moves an entry and keeps the settings entry", async () => {
    await render(<DockSettings />);
    expect(getByRole("heading", "Deine Menüleiste")).toBeTruthy();
    const items = fakeDeck.profile.settings.dockItems;
    expect([...document.querySelectorAll(".dock-order strong")].map((label) => label.textContent)).toEqual(items.map((item) => dockLabels[item]));
    await click(getByRole("button", `${dockLabels[items[0]]} weiter nach unten`));
    expect(fakeDeck.profile.settings.dockItems.slice(0, 2)).toEqual([items[1], items[0]]);
    expect((getByRole("switch", dockLabels.settings) as HTMLInputElement).disabled).toBe(true);
  });

  it("names the order buttons in the direction of their arrows, in English too", async () => {
    const [first, second] = fakeDeck.profile.settings.dockItems;
    setLanguage("en");
    try {
      await render(<DockSettings />);
      // The list runs top to bottom (top = left in the bar); the arrows point up and down.
      expect(getByRole("button", `Move ${dockLabels[second]} up`)).toBeTruthy();
      expect(getByRole("button", `Move ${dockLabels[first]} down`)).toBeTruthy();
      expect(document.querySelector('.dock-order [aria-label*="weiter"]')).toBeNull();
    } finally {
      setLanguage("de");
    }
  });
});

describe("connections (ConnectionSettings)", () => {
  it("reads the saved state and offers the SteamGridDB key and an own Discord application", async () => {
    answer({ "settings.read": { integrations: { games: { steamGridDb: false }, discord: { configured: false, consoleFallback: false } } } });
    await render(<IntegrationSettings />);
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("settings.read");
    expect(getByRole("heading", "Spiele & Artwork")).toBeTruthy();
    expect(getByRole("heading", "Discord-Anwendung")).toBeTruthy();
    expect(text()).toContain("Noch keine Anwendung hinterlegt.");
    expect(getByRole("button", "Discord verbinden")).toBeTruthy();
  });

  it("saves a Discord application only with both values, then shows it as saved", async () => {
    answer({ "discord.configure": { configured: true, consoleFallback: false } });
    const onStatus = vi.fn();
    await render(<DiscordApplicationFields onStatus={onStatus} />);
    expect((getByRole("button", "Discord verbinden") as HTMLButtonElement).disabled).toBe(true);
    await type(getByRole("textbox", "Client-ID"), "12ab34");
    expect((getByRole("textbox", "Client-ID") as HTMLInputElement).value).toBe("1234");
    await type(document.querySelector('input[type="password"]')!, "dummy");
    await click(getByRole("button", "Discord verbinden"));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("discord.configure", { clientId: "1234", clientSecret: "dummy" });
    expect(onStatus).toHaveBeenCalledWith({ configured: true, consoleFallback: false });
  });

  it("keeps the weather off until a place is chosen, and a chosen place switches it on", async () => {
    const place: Place = { id: 7, name: "Sampletown", latitude: 50.5, longitude: 10.25, country: "Exampleland" };
    answer({ "weather.search": [place] });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await render(<WeatherLocation />);
    expect(getByRole("heading", "Dein Wetter")).toBeTruthy();
    expect((getByRole("switch", "Wetter abrufen") as HTMLInputElement).disabled).toBe(true);
    expect(text()).toContain("Erst einen Ort suchen oder Koordinaten eintragen.");
    await type(getByRole("combobox", /^Ortsname/), "Sampletown");
    // Searched only after a pause in typing.
    expect(fakeDeck.actions.run).not.toHaveBeenCalledWith("weather.search", expect.anything());
    await act(async () => { vi.advanceTimersByTime(600); });
    await settle();
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("weather.search", { name: "Sampletown" });
    await click(getByRole("option", /^Sampletown/));
    expect(fakeDeck.profile.settings.weather).toMatchObject({ enabled: true, name: "Sampletown", latitude: 50.5, longitude: 10.25 });
    expect((getByRole("switch", "Wetter abrufen") as HTMLInputElement).checked).toBe(true);
  });
});

describe("background slider (BackgroundSlider)", () => {
  it("previews while dragging and saves once on release", async () => {
    const seen: BackgroundPreview[] = [];
    const listener = (event: Event) => seen.push((event as CustomEvent<BackgroundPreview>).detail);
    window.addEventListener(backgroundPreviewEvent, listener);
    try {
      await render(<BackgroundSlider setting="backgroundDim" label="Abdunkelung" min={0} max={0.75} />);
      const slider = document.querySelector<HTMLInputElement>('input[type="range"]')!;
      await act(async () => { slider.dispatchEvent(new Event("pointerdown", { bubbles: true })); });
      await type(slider, "0.5");
      expect(fakeDeck.actions.update).not.toHaveBeenCalled();
      await act(async () => { slider.dispatchEvent(new Event("pointerup", { bubbles: true })); });
      expect(fakeDeck.actions.update).toHaveBeenCalledTimes(1);
      expect(fakeDeck.profile.settings.backgroundDim).toBe(0.5);
      expect(seen[0]).toEqual({ values: { backgroundDim: 0.25 }, hideUi: true });
      expect(seen).toContainEqual({ values: { backgroundDim: 0.5 }, hideUi: true });
      expect(seen.at(-1)).toBeNull();
    } finally {
      window.removeEventListener(backgroundPreviewEvent, listener);
    }
  });
});
