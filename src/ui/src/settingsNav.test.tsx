// Component tests (happy-dom, no host): the settings window. The open section is marked for screen readers, search hits
// are plain buttons in a list with an announced count, the sections are grouped under headings, and on a 1280 x 720
// panel the quick actions sit above the section list and the search in the title bar (more room for the section).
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
import { SettingsDialog } from "./dialogs";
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
    const nav = document.querySelector('nav[aria-label="Einstellungsbereiche"]')!;
    const current = [...nav.querySelectorAll("button")].filter((b) => b.getAttribute("aria-current") === "page");
    expect(current.map((b) => b.textContent)).toEqual(["Mitteilungen"]);
  });

  it("groups the sections under five headings and keeps every section id", async () => {
    await render(settings("notifications"));
    const nav = document.querySelector('nav[aria-label="Einstellungsbereiche"]')!;
    const order = [...nav.children].map((e) => e.tagName === "H3" ? `# ${e.textContent}` : e.getAttribute("data-tour")!.replace("settings-tab-", ""));
    expect(order).toEqual([
      "# Aussehen", "themes", "appearance", "background",
      "# Dashboard", "layouts", "pages", "navigation", "shortcuts",
      "# System", "display", "remote", "hotkeys", "automation",
      "# Verbindungen", "integrations", "agents", "ha", "weather", "notifications",
      "# Hilfe & Sicherheit", "security", "report", "help",
    ]);
  });

  it("puts the quick actions above the section list and the search behind a magnifier in the title bar (1280 x 720)", async () => {
    await render(settings("notifications"));
    const side = document.querySelector(".settings-layout > .settings-side")!;
    expect(side.firstElementChild?.classList.contains("settings-quick")).toBe(true);
    expect(side.querySelector(".settings-quick + nav.settings-tabs")).not.toBeNull();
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
    const entry = (id: string) => document.querySelector<HTMLElement>(`nav [data-tour="settings-tab-${id}"]`)!;
    entry("themes").getBoundingClientRect = () => ({ top: 190 - 53, bottom: 240 - 53 }) as DOMRect;
    await click(entry("themes"));
    expect(scrollTop).toBe(0);
    // A section that is out of view from the top: scrolled just far enough, not to the middle.
    const help = entry("help");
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
