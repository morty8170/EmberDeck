// Component tests (happy-dom, no host): the settings window. The open section is marked for screen readers, search hits
// are plain buttons in a list with an announced count, the five groups expose their sections, and on a 1280 x 720
// panel the quick actions sit below the group list and the search in the title bar (more room for the section).
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile, Snapshot } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useDeckStatus: () => ({ ready: true, connected: true, version: "", app: null, loadError: "", initError: "" }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
  };
});

import { defaultProfile } from "./profile";
import { SettingsDialog } from "./dialogs/SettingsDialog";
import { forgetSettingsPlace } from "./dialogs/settingsPlace";

const snapshot = (): Snapshot => ({
  sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet",
  codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] },
});

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  (window as unknown as { happyDOM: { setViewport: (v: { width: number; height: number }) => void } }).happyDOM.setViewport({ width: 1280, height: 720 });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  forgetSettingsPlace();
  deck.value = { profile: defaultProfile(), snapshot: snapshot(), run: vi.fn(async () => undefined), update: vi.fn(), toast: vi.fn(), replace: vi.fn(), undo: vi.fn() };
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});
async function render(node: ReactNode) {
  await act(async () => { root.render(<StrictMode>{node}</StrictMode>); });
  await act(async () => { await Promise.resolve(); });
}
async function type(input: HTMLInputElement, text: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const settings = (tab = "notifications") => <SettingsDialog mode="standard" initialTab={tab} onClose={() => undefined}
  actions={<div className="settings-actions"><button>Layout anpassen</button><button>EmberDeck beenden</button></div>} />;
const searchInput = () => document.querySelector<HTMLInputElement>('input[type="search"]');

const click = async (element: Element) => { await act(async () => { (element as HTMLElement).click(); }); };
const searchToggle = () => document.querySelector<HTMLButtonElement>(".dialog-header .settings-search-toggle")!;

describe("settings sections", () => {
  it("marks the open section as the current page", async () => {
    await render(settings("notifications"));
    expect(document.querySelector(".u-groups [aria-current=true]")?.textContent).toBe("Verbindungen");
    // One current page only: the group around it is marked as current, not as a second page.
    expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    const nav = document.querySelector('nav[aria-label="Verbindungen"]')!;
    const current = [...nav.querySelectorAll("button")].filter((b) => b.getAttribute("aria-current") === "page");
    expect(current.map((b) => b.textContent)).toEqual(["Meldungen"]);
  });

  it("organizes sections in five groups and keeps every section id", async () => {
    await render(settings("notifications"));
    const nav = document.querySelector('nav[aria-label="Einstellungsbereiche"]')!;
    const order: string[] = [];
    for (const group of nav.querySelectorAll("button")) {
      await click(group);
      expect(group.getAttribute("aria-current")).toBe("true");
      order.push("# " + group.textContent);
      const sections = document.querySelector(".u-sections")!;
      expect(sections.getAttribute("aria-label")).toBe(group.textContent);
      for (const entry of sections.querySelectorAll("button")) order.push(entry.getAttribute("data-tour")!.replace("settings-tab-", ""));
    }
    expect(order).toEqual([
      "# Aussehen", "themes", "appearance", "background",
      "# Dashboard", "layouts", "pages", "navigation", "shortcuts",
      "# System", "display", "remote", "hotkeys", "capture", "automation",
      "# Verbindungen", "integrations", "agents", "ha", "weather", "notifications",
      "# Hilfe & Sicherheit", "security", "report", "help",
    ]);
  });

  it("stays in the section when its group is tapped again, and opens the beginning for a section it does not know", async () => {
    await render(settings("notifications"));
    const group = [...document.querySelectorAll(".u-groups button")].find((b) => b.textContent === "Verbindungen")!;
    await click(group);
    expect(document.querySelector('[aria-current="page"]')?.textContent).toBe("Meldungen");
    act(() => root.render(<div />));
    await render(settings("no-such-section"));
    expect(document.querySelector('[aria-current="page"]')?.textContent).toBe("Themes");
    expect(document.querySelector(".settings-pane")!.childElementCount).toBeGreaterThan(0);
  });

  it("puts the quick actions below the group list and the search behind a magnifier in the title bar (1280 x 720)", async () => {
    await render(settings("notifications"));
    const side = document.querySelector(".settings-layout > .settings-side")!;
    expect(side.lastElementChild?.classList.contains("settings-quick")).toBe(true);
    expect(side.querySelector("nav.settings-tabs + .settings-quick")).not.toBeNull();
    expect(document.querySelector(".dialog-content > .settings-quick, .dialog-content > .settings-search")).toBeNull();
    expect(searchInput()).toBeNull();
    expect(searchToggle().getAttribute("aria-expanded")).toBe("false");
  });

  it("shows the beginning of the side list whenever the chosen section is visible from there", async () => {
    await render(settings("help"));
    const side = document.querySelector<HTMLElement>(".settings-layout > .settings-side")!;
    // happy-dom has no layout: a 500 px high list, scrolled by 53 px (it was opened at "Hilfe & Info" further down).
    Object.defineProperty(side, "clientHeight", { configurable: true, value: 500 });
    let scrollTop = 53;
    Object.defineProperty(side, "scrollTop", { configurable: true, get: () => scrollTop, set: (v: number) => { scrollTop = v; } });
    side.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
    const entry = (name: string) => [...side.querySelectorAll<HTMLElement>("nav button")].find((button) => button.textContent === name)!;
    entry("Aussehen").getBoundingClientRect = () => ({ top: 190 - 53, bottom: 240 - 53 }) as DOMRect;
    await click(entry("Aussehen"));
    expect(scrollTop).toBe(0);
    // A section that is out of view from the top: scrolled just far enough, not to the middle.
    const help = entry("Hilfe & Sicherheit");
    help.getBoundingClientRect = () => ({ top: 860, bottom: 900 }) as DOMRect;
    help.scrollIntoView = vi.fn();
    await click(help);
    expect(help.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });

  it("shows the quick actions on the overview of a small panel, not inside a section", async () => {
    (window as unknown as { happyDOM: { setViewport: (v: { width: number; height: number }) => void } }).happyDOM.setViewport({ width: 800, height: 480 });
    await render(settings(""));
    expect(document.querySelector(".settings-overview .settings-quick")).not.toBeNull();
    expect([...document.querySelectorAll(".settings-overview .settings-group-title")].map((h) => h.textContent))
      .toEqual(["Aussehen", "Dashboard", "System", "Verbindungen", "Hilfe & Sicherheit"]);
    await click(document.querySelector('[data-tour="settings-tab-weather"]')!);
    expect(document.querySelector(".settings-quick")).toBeNull();
  });
});

describe("settings follow the usage", () => {
  const withUsage = (usage: "panel" | "devices" | "both") => {
    (deck.value as { run: unknown }).run = vi.fn(async (method: string) => (method === "remote.status" ? { usage, devices: [], enabled: true } : undefined));
    (deck.value as { snapshot: Snapshot }).snapshot.monitors = [{ id: "m1", deviceName: "\\\\.\\DISPLAY4", number: 1, width: 1920, height: 1080, primary: true }] as Snapshot["monitors"];
  };
  const pane = () => document.querySelector(".settings-pane")!.textContent ?? "";
  const panelOnly = ["Dashboard-Monitor", "Vollbild ohne Titelleiste", "Monitorzuordnung übernehmen", "Mauszeiger bleibt auf dem Hauptmonitor",
    "Keine Windows-Taskleiste auf dem Panel", "Hardwarehelligkeit"];

  it("keeps brightness visible by the monitor assignment and reads only the selected monitor", async () => {
    withUsage("both");
    const run = vi.fn(async (method: string) => method === "display.brightness" ? 62 : undefined);
    deck.value.run = run;
    await render(settings("display"));
    const section = document.querySelector(".display-brightness")!;
    expect(section.closest("details")).toBeNull();
    expect(section.textContent).toContain("Wähle oben den Dashboard-Monitor");
    expect(run).not.toHaveBeenCalledWith("display.brightness", expect.anything());
    await click(document.querySelector('.display-target [role="radio"]')!);
    expect(run).toHaveBeenCalledWith("display.brightness", { id: "m1" });
    expect(section.textContent).toContain("Monitor 1");
    expect(section.textContent).toContain("Monitorzuordnung übernehmen");
    expect(section.querySelector<HTMLInputElement>('input[type="range"]')?.value).toBe("62");
    expect(run).not.toHaveBeenCalledWith("display.apply", expect.anything());
  });

  it("can put the window back on its monitor although nothing was changed here", async () => {
    withUsage("panel");
    (deck.value.profile as Profile).settings.displayId = "m1";
    const shot = (deck.value as { snapshot: Snapshot }).snapshot;
    shot.monitors = [...shot.monitors, { id: "m2", deviceName: "\\\\.\\DISPLAY2", width: 1280, height: 800, primary: false }] as Snapshot["monitors"];
    const apply = () => [...document.querySelectorAll<HTMLButtonElement>(".display-target button")].find((b) => b.textContent?.includes("Monitorzuordnung übernehmen"))!;
    shot.dashboardDeviceName = "\\\\.\\DISPLAY4";
    await render(settings("display"));
    expect(apply().disabled).toBe(true);
    act(() => root.render(<div />));
    shot.dashboardDeviceName = "\\\\.\\DISPLAY2";
    await render(settings("display"));
    expect(apply().disabled).toBe(false);
    await click(apply());
    expect((deck.value as { run: ReturnType<typeof vi.fn> }).run).toHaveBeenCalledWith("display.apply", expect.objectContaining({ id: "m1" }));
  });

  it("does not promise a working slider on a monitor without DDC/CI", async () => {
    withUsage("panel");
    (deck.value.profile as Profile).settings.displayId = "m1";
    await render(settings("display"));
    const section = document.querySelector(".display-brightness")!;
    expect(section.textContent).toContain("Monitor 1");
    expect(section.textContent).toContain("keine DDC/CI-Helligkeitssteuerung");
    expect(section.textContent).not.toContain("ändert sich sofort");
    expect(section.querySelector("input")).toBeNull();
  });

  it("devicesModeHidesPanelOnlySections: the panel's monitor options go, the rest stays, nothing is changed", async () => {
    withUsage("devices");
    await render(settings("display"));
    for (const text of panelOnly) expect(pane(), text).not.toContain(text);
    expect(pane()).toContain("Nur für einen Bildschirm am PC – oben unter „EmberDeck zeigen auf“ auf „Zweiter Bildschirm“ oder „Beides“ umstellen.");
    // What also applies to the normal window stays.
    expect(pane()).toContain("Auch in der Taskleiste anzeigen");
    expect(pane()).toContain("EmberDeck zeigen auf");
    // Hiding is not switching: no setting was written and no command sent for them.
    expect((deck.value as { update: ReturnType<typeof vi.fn> }).update).not.toHaveBeenCalled();
  });

  it("bothModeShowsEverything (and so do the panel and an unknown usage)", async () => {
    for (const usage of ["both", "panel"] as const) {
      withUsage(usage);
      await render(settings("display"));
      for (const text of panelOnly) expect(pane(), `${usage}: ${text}`).toContain(text);
      expect(pane()).not.toContain("Nur für einen Bildschirm am PC");
      act(() => root.render(<div />));
    }
    (deck.value as { run: unknown }).run = vi.fn(async () => undefined);
    await render(settings("display"));
    for (const text of panelOnly) expect(pane(), `unknown: ${text}`).toContain(text);
  });

  it("hides the panel brightness per view, Standby and its OLED option with devices alone, shows them otherwise", async () => {
    const hidden = ["Panel-Helligkeit je Ansicht", "Sekunden an der Uhr"];
    withUsage("devices");
    await render(settings("pages"));
    for (const text of hidden) expect(pane(), text).not.toContain(text);
    expect(pane()).toContain("Schnellschalter");
    act(() => root.render(<div />));
    await render(settings("automation"));
    expect(pane()).not.toContain("Auch OLED-Schutz einschalten");
    expect(pane()).toContain("Der passende Modus");
    act(() => root.render(<div />));
    withUsage("both");
    await render(settings("pages"));
    for (const text of hidden) expect(pane(), text).toContain(text);
    act(() => root.render(<div />));
    await render(settings("automation"));
    expect(pane()).toContain("Auch OLED-Schutz einschalten");
  });

  it("keeps every gaming value in its place while switching; the number shows the order", async () => {
    const profile = deck.value.profile as Profile;
    (deck.value as { update: unknown }).update = vi.fn((change: (p: Profile) => void) => { change(profile); });
    await render(settings("pages"));
    const picks = () => [...document.querySelectorAll(".stat-pick")];
    const names = () => picks().map((pick) => pick.querySelector("button")!.lastChild!.textContent);
    const numbers = () => Object.fromEntries(picks().flatMap((pick) => pick.querySelector(".tile-order") ? [[pick.querySelector("button")!.lastChild!.textContent, pick.querySelector(".tile-order")!.textContent]] : []));
    const before = names(), on = Object.keys(numbers());
    expect(Object.values(numbers()).sort()).toEqual(on.map((_, i) => String(i + 1)));
    const first = Object.entries(numbers()).find(([, n]) => n === "1")![0]!;
    await click(picks()[before.indexOf(first)].querySelector("button")!);
    await render(settings("pages"));
    expect(names()).toEqual(before);
    expect(Object.keys(numbers())).not.toContain(first);
    // Switched on again it comes last in the order, but not in the list.
    await click(picks()[before.indexOf(first)].querySelector("button")!);
    await render(settings("pages"));
    expect(names()).toEqual(before);
    expect(numbers()[first]).toBe(String(on.length));
  });

  it("names the right place for the portrait raster with devices alone", async () => {
    withUsage("devices");
    await render(settings("layouts"));
    expect(pane()).toContain("Handy und Tablet gestaltest du unter „Handy & Tablet“.");
    expect(pane()).not.toContain("„Layout anpassen“ im Hochformat");
    act(() => root.render(<div />));
    withUsage("panel");
    await render(settings("layouts"));
    expect(pane()).toContain("„Layout anpassen“ im Hochformat");
  });

  it("brings the options back when the usage changes again", async () => {
    withUsage("devices");
    await render(settings("display"));
    expect(pane()).not.toContain("Dashboard-Monitor");
    act(() => root.render(<div />));
    withUsage("both");
    await render(settings("display"));
    expect(pane()).toContain("Dashboard-Monitor");
  });
});

describe("appearance section", () => {
  it("shows no developer note about the glass skill", async () => {
    await render(settings("appearance"));
    const pane = document.querySelector(".settings-pane")!;
    expect(pane.textContent).toContain("Audio-Insel");
    expect(pane.textContent).not.toMatch(/Liquid-Glass|Skill/);
  });
});

describe("settings search", () => {
  it("opens from the title bar and Escape closes only the search", async () => {
    const onClose = vi.fn();
    await render(<SettingsDialog mode="standard" initialTab="notifications" onClose={onClose} actions={<div />} />);
    await click(searchToggle());
    expect(searchToggle().getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(searchInput());
    await act(async () => { searchInput()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    expect(searchInput()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(searchToggle());
  });

  it("lists hits as plain buttons and announces their number", async () => {
    await render(settings());
    await click(searchToggle());
    await type(searchInput()!, "Helligkeit");
    const results = document.querySelector(".settings-search-results")!;
    expect(results.querySelector('[role="listbox"], [role="option"]')).toBeNull();
    const buttons = results.querySelectorAll("ul > li > button");
    expect(buttons.length).toBeGreaterThan(0);
    const status = document.querySelector('.settings-search [role="status"]')!;
    expect(status.textContent).toBe(`${buttons.length} Treffer`);
    await type(searchInput()!, "xqzvw");
    expect(status.textContent).toBe("Nichts gefunden.");
  });
});
