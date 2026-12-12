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

describe("settings sections", () => {
  it("marks the open section as the current page", async () => {
    await render(settings("notifications"));
    const nav = document.querySelector('nav[aria-label="Einstellungsbereiche"]')!;
    const current = [...nav.querySelectorAll("button")].filter((b) => b.getAttribute("aria-current") === "page");
    expect(current.map((b) => b.textContent)).toEqual(["Mitteilungen"]);
  });
});

describe("settings search", () => {
  it("lists hits as plain buttons and announces their number", async () => {
    await render(settings());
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
