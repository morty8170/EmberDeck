// The phone page as the device centre's preview while a device layout is edited there (decision E19, task 19b): the
// panel says "edit" with a frame of its own, the page then shows its grid in edit mode (GridStack at scale 1 inside the
// frame) and sends moves, the gear of a widget, the page shown and Ctrl+Z/Ctrl+Y to the panel, through its parent window
// only (never the host: remoteEntrySource.test.ts). This part is loaded in the preview role only (previewOnly.test.tsx).
// The DeckContext hooks read a fake; layouts are invented.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Media, Profile, Snapshot } from "../../types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../../DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useHistory: () => ({ past: [], present: value().profile, future: [] }),
    useSaving: () => "",
    useDeckStatus: () => ({ ready: true, connected: true, version: "", app: null, loadError: "", initError: "" }),
    useInbox: () => ({ requests: [], notifications: [] }),
    useToastState: () => ({ message: "", messageAction: null, toasts: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});
vi.mock("../../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import App from "../../App";
import { partsLoading } from "../../lazyPart";
import { defaultProfile, newWidget } from "../../profile";
import { setTransport } from "../../transport";
import type { PreviewEdit, PreviewEditEvent } from "../previewEdit";
import { attachPreviewEditing, PreviewEditBridge } from "./previewEditing";

let container: HTMLDivElement;
let root: Root;

function setDeck() {
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } };
  profile.settings.autoMode = false;
  profile.deviceLayouts = [{ id: "dl-custom", name: "Testgerät", form: "phone", mode: "custom", hidden: [], seenPanelWidgets: [],
    pages: [{ id: "own-1", name: "Eins", widgets: [{ ...newWidget("clock"), id: "own-clock" }] }, { id: "own-2", name: "Zwei", widgets: [{ ...newWidget("timer"), id: "own-timer" }] }] }];
  deck.value = {
    profile, snapshot: { sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet", codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] } },
    run: vi.fn(async () => undefined), update: vi.fn(), toast: vi.fn(), undo: vi.fn(), redo: vi.fn(), replace: vi.fn(), setEditing: vi.fn(), restartHistory: vi.fn(), dismissToast: vi.fn(),
  };
}
async function render(node: ReactNode) {
  await act(async () => { root.render(node); });
  await act(async () => { await Promise.resolve(); });
}
const gearOf = (name: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.getAttribute("aria-label") === `${name} konfigurieren`);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  setTransport({ kind: "preview", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "preview");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  setDeck();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.replaceChildren();
});

describe("the preview page while the device centre edits", () => {
  it("hears the panel's edit frames and sends its edits to the panel only", () => {
    const handlers: ((data: unknown) => void)[] = [];
    const parent = { posted: [] as { data: unknown; origin: string }[], postMessage(data: unknown, origin: string) { parent.posted.push({ data, origin }); } };
    // The transport hands on only what came from the parent of this origin (previewTransport.ts, preview.test.ts).
    const editing = attachPreviewEditing({ onMessage: (handler) => { handlers.push(handler); } }, { parent, location: { origin: "https://emberdeck.local" } } as unknown as Window);
    const deliver = (data: unknown) => { for (const handler of handlers) handler(data); };
    const seen: unknown[] = [];
    editing.subscribe(() => seen.push(editing.get()));
    expect(editing.get()).toEqual({ on: false, page: null });
    deliver({ t: "edit", on: true });
    expect(editing.get()).toEqual({ on: true, page: null });
    deliver({ t: "edit", on: true, page: 1 });
    deliver({ t: "edit", on: true, page: 1 });
    expect(editing.get()).toEqual({ on: true, page: { index: 1, seq: 2 } });
    // Not in the shape: nothing changes.
    for (const data of [{ t: "edit", on: "no" }, { t: "edit", on: true, page: -1 }, { t: "edit", on: true, page: 1.5 }, { t: "scopes", scopes: [] }, null, "edit"]) deliver(data);
    expect(editing.get()).toEqual({ on: true, page: { index: 1, seq: 2 } });
    deliver({ t: "edit", on: false });
    expect(editing.get().on).toBe(false);
    expect(seen).toHaveLength(4);
    // What the page sends goes to its parent, to this origin only; a page that is not in a frame sends nothing.
    editing.send({ t: "page", index: 1 });
    expect(parent.posted).toEqual([{ data: { t: "page", index: 1 }, origin: "https://emberdeck.local" }]);
    const alone = { location: { origin: "https://emberdeck.local" }, parent: undefined as unknown, postMessage: vi.fn() };
    alone.parent = alone;
    attachPreviewEditing({ onMessage: () => undefined }, alone as unknown as Window).send({ t: "page", index: 0 });
    expect(alone.postMessage).not.toHaveBeenCalled();
  });

  it("shows its grid in edit mode and sends gear, page and history to the panel", async () => {
    const sent: PreviewEditEvent[] = [];
    const edit = (on: boolean, page: PreviewEdit["page"] = null): PreviewEdit => ({ on, page, send: (event) => { sent.push(event); }, Bridge: PreviewEditBridge });
    // Not editing: a calm dashboard, nothing is sent.
    await render(<App previewEdit={edit(false)} />);
    expect(document.querySelector(".grid-stack")!.classList.contains("editing")).toBe(false);
    expect(gearOf("Uhr & Datum")).toBeUndefined();
    expect(sent).toEqual([]);
    // Editing: the grid takes moves, the page tells which page it shows.
    await render(<App previewEdit={edit(true)} />);
    expect(document.querySelector(".grid-stack")!.classList.contains("editing")).toBe(true);
    expect(sent).toEqual([{ t: "page", index: 0 }]);
    // The gear opens the widget's settings on the panel.
    await act(async () => { gearOf("Uhr & Datum")!.click(); });
    expect(sent.at(-1)).toEqual({ t: "configure", widgetId: "own-clock" });
    // Ctrl+Z and Ctrl+Y (also Ctrl+Shift+Z) are the panel's history.
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "y", ctrlKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Z", ctrlKey: true, shiftKey: true, bubbles: true }));
    });
    expect(sent.slice(-3)).toEqual([{ t: "history", step: "undo" }, { t: "history", step: "redo" }, { t: "history", step: "redo" }]);
    // The panel asks for the second page: it is shown and reported.
    await render(<App previewEdit={edit(true, { index: 1, seq: 1 })} />);
    expect(sent.at(-1)).toEqual({ t: "page", index: 1 });
    expect(gearOf("Timer")).toBeDefined();
    // Editing ends: keys stay on the page.
    sent.length = 0;
    await render(<App previewEdit={edit(false)} />);
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true })); });
    expect(sent).toEqual([]);
  });

  it("keeps the audio island's row while editing, so the cards do not move (ruling R26)", async () => {
    const edit = (on: boolean): PreviewEdit => ({ on, page: null, send: () => undefined, Bridge: PreviewEditBridge });
    const slot = () => document.querySelector(".device-island-slot");
    const media = { available: true, source: "Demo-Player", title: "Slow Ember", artist: "Demo Ensemble", playing: true, duration: 200, position: 30,
      controls: { play: true, previous: true, next: true, seek: true } } as Media;
    (deck.value as { snapshot: Snapshot }).snapshot.media = media;
    // Not editing: the capsule in the strip.
    await render(<App previewEdit={edit(false)} />);
    await act(async () => { await partsLoading(); });
    expect(document.querySelector(".device-island")).not.toBeNull();
    // Editing: no capsule (it would lie over the editor), but its empty row stays – the strip keeps its height.
    await render(<App previewEdit={edit(true)} />);
    expect(document.querySelector(".grid-stack")!.classList.contains("editing")).toBe(true);
    expect(document.querySelector(".device-island")).toBeNull();
    expect(slot()).not.toBeNull();
    // Back from editing: the capsule again.
    await render(<App previewEdit={edit(false)} />);
    expect(document.querySelector(".device-island")).not.toBeNull();
    // "Audio-Insel" off: no row in either state.
    (deck.value as { profile: Profile }).profile.settings.audioIsland = false;
    await render(<App previewEdit={edit(true)} />);
    expect(slot()).toBeNull();
    expect(document.querySelector(".device-island")).toBeNull();
  });
});
