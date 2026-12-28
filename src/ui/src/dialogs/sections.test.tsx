// Component tests (happy-dom, no host): the settings sections that have their own file in dialogs/ and no test of their
// own so far. Each one renders with the fake deck and does its main job once: the automatic views with an installed game,
// shortcuts and the menu bar, SteamGridDB and the Discord application, the weather place, a background slider and the
// diagnostics of this PC. Games, places, sensors and names are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, key, render, settle, type } from "../test/dom";
import { emptySnapshot } from "../snapshotStore";
import { modeRules } from "../modes";
import { dockLabels, modeLabels, type Monitor, type Place, type Shortcut } from "../types";
import { setLanguage } from "../i18n";
import { confirmArmMs } from "../twoStep";
import { Dialog } from "./Dialog";
import { HostDiagnostics } from "./HostDiagnostics";
import { ModeSettings } from "./ModeSettings";
import { DockSettings, ShortcutSettings } from "./DashboardSettings";
import { DiscordApplicationFields, WeatherLocation } from "./ConnectionSettings";
import { IntegrationSettings } from "../OnlineServices";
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
    expect(getByRole("heading", "Shortcuts")).toBeTruthy();
    expect(document.querySelectorAll(".shortcut-card").length).toBe(fakeDeck.profile.shortcuts.length + 1);
    await click(getByRole("button", /^Neuer Shortcut/));
    expect(getByRole("heading", "Neuer Shortcut")).toBeTruthy();
    expect((getByRole("button", "Speichern") as HTMLButtonElement).disabled).toBe(true);
    await type(getByRole("textbox", "Name"), "Beispielseite");
    await click(getByRole("radio", "Webseite"));
    await type(getByRole("textbox", "Adresse"), "https://example.com");
    await click(getByRole("button", "Speichern"));
    expect(fakeDeck.profile.shortcuts.at(-1)).toMatchObject({ label: "Beispielseite", type: "url", target: "https://example.com" });
    expect(getByRole("heading", "Shortcuts")).toBeTruthy();
  });

  it("keeps targets separate and preserves the hotkey confirmation preference", async () => {
    await render(<ShortcutSettings />);
    await click(getByRole("button", /^Neuer Shortcut/));
    await click(getByRole("radio", "Webseite"));
    await type(getByRole("textbox", "Adresse"), "https://example.com");
    await click(getByRole("radio", "Tasten"));
    const confirm = () => getByRole("switch", "Jedes Mal fragen") as HTMLInputElement;
    const target = () => getByRole("textbox", "Tastenkombination") as HTMLInputElement;
    expect(target().value).toBe("");
    expect(confirm().disabled).toBe(false);
    await type(target(), "CTRL+SHIFT+M");
    await click(getByRole("radio", "Skript"));
    expect(confirm().checked).toBe(false);
    expect(confirm().disabled).toBe(false);
    await click(getByRole("radio", "Tasten"));
    expect(target().value).toBe("CTRL+SHIFT+M");
    expect(confirm().checked).toBe(false);
    await click(getByRole("radio", "Webseite"));
    expect((getByRole("textbox", "Adresse") as HTMLInputElement).value).toBe("https://example.com");
  });

  it("shows invalid JSON and a non-list action chain inline without saving", async () => {
    await render(<ShortcutSettings />);
    const initial = fakeDeck.profile.shortcuts.length;
    await click(getByRole("button", /^Neuer Shortcut/));
    await type(getByRole("textbox", "Name"), "Kette");
    await click(getByRole("button", "Erweitert"));
    const field = document.querySelector(".shortcut-advanced textarea")!;
    await type(field, "[");
    await click(getByRole("button", "Speichern"));
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(document.querySelector(".shortcut-advanced [role=alert]")?.textContent).toContain("JSON");
    await type(field, "null");
    expect(field.getAttribute("aria-invalid")).toBe("false");
    await click(getByRole("button", "Speichern"));
    expect(document.querySelector(".shortcut-advanced [role=alert]")?.textContent).toContain("1 bis 12");
    expect(fakeDeck.profile.shortcuts).toHaveLength(initial);
  });

  it("saves steps on a Windows tile as an ordinary chain", async () => {
    await render(<ShortcutSettings />);
    await click(getByRole("button", /^Neuer Shortcut/));
    await type(getByRole("textbox", "Name"), "Abend");
    await click(getByRole("radio", "Windows"));
    await click(getByRole("button", "Erweitert"));
    await type(document.querySelector(".shortcut-advanced textarea")!, '[{"type":"url","target":"https://example.com"}]');
    await click(getByRole("button", "Speichern"));
    const saved = fakeDeck.profile.shortcuts.at(-1)!;
    expect(saved).toMatchObject({ label: "Abend", type: "app", target: "", steps: [{ type: "url", target: "https://example.com" }] });
    // The person built it on this PC, so it carries no mark of an import.
    expect(saved.confirm).toBeUndefined();
  });

  it("shows the menu bar in its order, moves an entry and keeps the settings entry", async () => {
    await render(<DockSettings />);
    expect(getByRole("heading", "Deine Menüleiste")).toBeTruthy();
    const items = fakeDeck.profile.settings.dockItems;
    expect([...document.querySelectorAll(".dock-line strong")].map((label) => label.textContent)).toEqual(items.map((item) => dockLabels[item]));
    await key(getByRole("button", `${dockLabels[items[0]]} mit Pfeiltasten verschieben`), "ArrowDown");
    expect(fakeDeck.profile.settings.dockItems.slice(0, 2)).toEqual([items[1], items[0]]);
    expect(document.querySelector(".dock-line:has(.fixed-slot) strong")?.textContent).toBe(dockLabels.settings);
    expect(document.querySelector(".dock-line:has(.fixed-slot) button:not(.dock-handle)")).toBeNull();
  });

  it("keeps the focus on the moved, added or removed entry", async () => {
    await render(<DockSettings />);
    const [first, second] = fakeDeck.profile.settings.dockItems;
    const handle = () => getByRole("button", `${dockLabels[first]} mit Pfeiltasten verschieben`);
    handle().focus();
    // Always the focused element: a second key press must reach the same entry.
    for (let i = 0; i < 2; i++) await key(document.activeElement!, "ArrowDown");
    expect(fakeDeck.profile.settings.dockItems.indexOf(first)).toBe(2);
    expect(document.activeElement).toBe(handle());
    const remove = getByRole("button", `Entfernen · ${dockLabels[second]}`);
    remove.focus();
    await click(remove);
    expect(document.activeElement).toBe(getByRole("button", `Hinzufügen · ${dockLabels[second]}`));
    await click(document.activeElement!);
    expect(document.activeElement).toBe(getByRole("button", `Entfernen · ${dockLabels[second]}`));
  });

  it("Escape while dragging in the sample bar takes back only the drag", async () => {
    const onClose = vi.fn();
    await render(<Dialog title="Einstellungen" onClose={onClose}><DockSettings /></Dialog>);
    const items = fakeDeck.profile.settings.dockItems;
    const bar = document.querySelector<HTMLElement>(".dock-sample")!;
    bar.setPointerCapture = () => undefined;
    bar.hasPointerCapture = () => true;
    let under: Element = bar.children[0];
    const original = document.elementFromPoint;
    document.elementFromPoint = () => under;
    const pointer = (type: string) => act(async () => { bar.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, button: 0, pointerId: 1 })); });
    try {
      await pointer("pointerdown");
      under = bar.children[2];
      await pointer("pointermove");
      expect(document.querySelector(".dock-sample .moving")).not.toBeNull();
      await key(document.querySelector('[role="dialog"]')!, "Escape");
      expect(document.querySelector(".dock-sample .moving")).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
      await pointer("pointerup");
      expect(fakeDeck.profile.settings.dockItems).toEqual(items);
      await key(document.querySelector('[role="dialog"]')!, "Escape");
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally { document.elementFromPoint = original; }
  });

  it("asks with the saved name before deleting a shortcut; cancelling keeps it and the draft", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await render(<ShortcutSettings />);
    const shortcut = fakeDeck.profile.shortcuts[0], count = fakeDeck.profile.shortcuts.length;
    await click(document.querySelector(".shortcut-card")!);
    await type(getByRole("textbox", "Name"), "");
    await click(getByRole("button", "Löschen"));
    const dialog = () => getByRole("dialog", `„${shortcut.label}“ löschen?`);
    await click(getByRole("button", "Abbrechen", dialog()));
    expect(fakeDeck.profile.shortcuts).toHaveLength(count);
    expect((getByRole("textbox", "Name") as HTMLInputElement).value).toBe("");
    await click(getByRole("button", "Löschen"));
    await act(async () => { vi.advanceTimersByTime(confirmArmMs); });
    await click(getByRole("button", "Löschen", dialog()));
    expect(fakeDeck.profile.shortcuts.map((s) => s.id)).not.toContain(shortcut.id);
    expect(fakeDeck.profile.shortcuts).toHaveLength(count - 1);
    expect(getByRole("heading", "Shortcuts")).toBeTruthy();
  });

  it("has one free switch, off for everything new: the person decides whether it asks every time", async () => {
    await render(<ShortcutSettings />);
    await click(getByRole("button", /^Neuer Shortcut/));
    const every = () => getByRole("switch", "Jedes Mal fragen") as HTMLInputElement;
    const free = () => expect([every().disabled, every().checked]).toEqual([false, false]);
    for (const type of ["Programm", "Ordner", "Webseite", "Tasten", "Skript", "Windows"]) { await click(getByRole("radio", type)); free(); }
    // One line of the same height, whatever the switch says: nothing jumps under the finger.
    const says = () => every().closest("label")!.querySelector("small")!.textContent;
    expect(says()).toBe("Startet sofort.");
    await click(every());
    expect(says()).toBe("Zeigt vor jedem Start, was gleich passiert.");
    await click(every());
    await click(getByRole("radio", "Programm"));
    await type(getByRole("textbox", "Name"), "Kette");
    await click(getByRole("button", "Erweitert"));
    const chain = document.querySelector(".shortcut-advanced textarea")!;
    const page = { type: "url", target: "https://example.com" };
    for (const step of [{ type: "power", target: "shutdown" }, { type: "folder", target: "\\\\server.example\\daten" }, { type: "script", target: "C:\\a.ps1" }]) {
      await type(chain, JSON.stringify([page, step]));
      free();
    }
    await click(getByRole("button", "Speichern"));
    expect(document.querySelector(".shortcut-advanced [role=alert]")?.textContent).toBeUndefined();
    expect(fakeDeck.profile.shortcuts.at(-1)).toMatchObject({ label: "Kette" });
    expect(fakeDeck.profile.shortcuts.at(-1)!.confirm).toBeUndefined();
    // Chosen: saved as chosen, and it can be taken back.
    await click([...document.querySelectorAll(".shortcut-card")].find((card) => card.textContent?.includes("Kette"))!);
    await click(every());
    await click(getByRole("button", "Speichern"));
    expect(fakeDeck.profile.shortcuts.at(-1)).toMatchObject({ label: "Kette", confirm: true });
    await click([...document.querySelectorAll(".shortcut-card")].find((card) => card.textContent?.includes("Kette"))!);
    expect(every().checked).toBe(true);
    await click(every());
    await click(getByRole("button", "Speichern"));
    expect(fakeDeck.profile.shortcuts.at(-1)!.confirm).toBeUndefined();
  });

  it("a Windows page takes the switch, too", async () => {
    await render(<ShortcutSettings />);
    await click(getByRole("button", /^Neuer Shortcut/));
    await type(getByRole("textbox", "Name"), "Ton");
    await click(getByRole("radio", "Windows"));
    await click(getByRole("switch", "Jedes Mal fragen"));
    await click(getByRole("button", "Speichern"));
    expect(fakeDeck.profile.shortcuts.at(-1)).toMatchObject({ type: "system", target: "audio", confirm: true });
  });

  it("says calmly that a shortcut came from a file, and a new name or the switch is no yes", async () => {
    const line = "Aus einer Datei: fragt nur beim ersten Start.", shown = () => document.querySelector(".shortcut-editor")!.textContent!.includes(line);
    fakeDeck.profile.shortcuts = [{ id: "f", label: "Fremd", type: "app", target: "", confirm: true, imported: true, steps: [{ type: "url", target: "https://example.com", imported: true }, { type: "hotkey", target: "CTRL+T", imported: true }] } as unknown as Shortcut];
    await render(<ShortcutSettings />);
    const open = () => click(document.querySelector(".shortcut-card")!);
    const every = () => getByRole("switch", "Jedes Mal fragen") as HTMLInputElement;
    await open();
    expect([shown(), every().checked]).toEqual([true, false]);
    await type(getByRole("textbox", "Name"), "Anders");
    await click(getByRole("button", "Speichern"));
    expect(fakeDeck.profile.shortcuts[0]).toMatchObject({ label: "Anders", confirm: true, imported: true, steps: [{ imported: true }, { imported: true }] });
    await open();
    await click(every());
    expect(shown()).toBe(false);
    await click(getByRole("button", "Speichern"));
    expect(fakeDeck.profile.shortcuts[0]).toMatchObject({ confirm: true, imported: "always" });
    await open();
    await click(every());
    expect(shown()).toBe(true);
    // Both steps do something else now: the person's own.
    await type(document.querySelector(".shortcut-advanced textarea")!, '[{"type":"url","target":"https://example.com/mine","imported":true}]');
    await click(getByRole("button", "Speichern"));
    expect(fakeDeck.profile.shortcuts[0]).toEqual({ id: "f", label: "Anders", type: "app", target: "", steps: [{ type: "url", target: "https://example.com/mine" }] });
  });

  it("names the reorder controls in English and supports keyboard navigation", async () => {
    const [first, second] = fakeDeck.profile.settings.dockItems;
    setLanguage("en");
    try {
      await render(<DockSettings />);
      const handle = getByRole("button", `Move ${dockLabels[second]} with the arrow keys`);
      expect(getByRole("button", `Move ${dockLabels[first]} with the arrow keys`)).toBeTruthy();
      await key(handle, "Home");
      expect(fakeDeck.profile.settings.dockItems[0]).toBe(second);
      await key(handle, "End");
      expect(fakeDeck.profile.settings.dockItems.at(-1)).toBe(second);
      expect(document.querySelector('.dock-line [aria-label*="verschieben"]')).toBeNull();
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
    const summaries = [...document.querySelectorAll("details.pref-service > summary")];
    expect(summaries.map((summary) => summary.querySelector("strong")?.textContent)).toEqual(["Spiele & Artwork", "Discord-Anwendung"]);
    await click(summaries[1]);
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

  // Ruling R45 (Nutzertest 1): the settings behave like the setup. "Wetter anzeigen" comes first, the place after it, a
  // place never switches the weather on by itself, and the switch says honestly what is on.
  const weatherSwitch = () => getByRole("switch", "Wetter anzeigen") as HTMLInputElement;
  const placeField = () => document.querySelector<HTMLInputElement>('input[role="combobox"]');
  it("switches the weather on with its own switch, the place after it; a chosen place does not switch it on by itself", async () => {
    const place: Place = { id: 7, name: "Sampletown", latitude: 50.5, longitude: 10.25, country: "Exampleland" };
    answer({ "weather.search": [place] });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await render(<WeatherLocation />);
    expect(getByRole("heading", "Dein Wetter")).toBeTruthy();
    // Off, and not locked: no field to type a place into while it is off.
    expect(weatherSwitch().disabled).toBe(false);
    expect(weatherSwitch().checked).toBe(false);
    expect(placeField()).toBeNull();
    expect(text()).toContain("Aus. Eingeschaltet wählst du einen Ort; das Wetter kommt dann von Open-Meteo.");
    await click(weatherSwitch());
    // On without a place: it says that it waits for one, and the profile keeps the weather off (no weather at 0/0).
    expect(weatherSwitch().checked).toBe(true);
    expect(fakeDeck.profile.settings.weather.enabled).toBe(false);
    expect(text()).toContain("Noch ohne Ort: Wähle einen Ort oder trage Koordinaten ein, sonst bleibt das Wetter aus.");
    await type(placeField()!, "Sampletown");
    // Searched only after a pause in typing.
    expect(fakeDeck.actions.run).not.toHaveBeenCalledWith("weather.search", expect.anything());
    await act(async () => { vi.advanceTimersByTime(600); });
    await settle();
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("weather.search", { name: "Sampletown" });
    await click(getByRole("option", /^Sampletown/));
    expect(fakeDeck.profile.settings.weather).toMatchObject({ enabled: true, name: "Sampletown", latitude: 50.5, longitude: 10.25 });
    expect(text()).toContain("An: Wetter für Sampletown.");
    // Off keeps the place for later and says so.
    await click(weatherSwitch());
    expect(fakeDeck.profile.settings.weather).toMatchObject({ enabled: false, name: "Sampletown", latitude: 50.5, longitude: 10.25 });
    expect(placeField()).toBeNull();
    expect(text()).toContain("Aus. Eingeschaltet zeigt EmberDeck das Wetter für Sampletown.");
  });

  it("keeps an existing profile's weather on, and coordinates typed with the switch on count as a place", async () => {
    const profile = fakeDeck.profile;
    profile.settings.weather = { ...profile.settings.weather, enabled: true, name: "Sampletown", latitude: 50.5, longitude: 10.25 };
    fakeDeck.reset({ profile });
    await render(<WeatherLocation />);
    expect(weatherSwitch().checked).toBe(true);
    expect(text()).toContain("An: Wetter für Sampletown.");
    expect(placeField()!.value).toBe("Sampletown");
    // Coordinates at 0/0 are no place: the switch stays on and waits; real ones switch the weather on again.
    const coordinate = (name: string) => [...document.querySelectorAll<HTMLInputElement>('input[type="number"]')].find((i) => i.closest("label")?.textContent?.startsWith(name))!;
    await type(coordinate("Breitengrad"), "0");
    await type(coordinate("Längengrad"), "0");
    expect(fakeDeck.profile.settings.weather.enabled).toBe(false);
    expect(weatherSwitch().checked).toBe(true);
    await type(coordinate("Breitengrad"), "48.1");
    expect(fakeDeck.profile.settings.weather).toMatchObject({ enabled: true, latitude: 48.1, longitude: 0 });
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
