// Component tests (happy-dom, no host): every widget kind renders with an empty, a partial and a full demo state
// without throwing, the widget library names what a widget needs from outside, and the note card keeps its ticks out of
// any button. useDeck is replaced, so the WebView bridge is never reached. All data is invented (showcase demo data).
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Notification, PendingRequest, Profile, Snapshot, Widget, WidgetKind } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot; notifications: Notification[]; requests: PendingRequest[] };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useHistory: () => ({ past: [], present: value().profile, future: [] }),
    useSaving: () => "",
    useDeckStatus: () => ({ ready: true, connected: true, version: "", app: null, loadError: "", initError: "" }),
    useInbox: () => ({ requests: value().requests, notifications: value().notifications }),
    useToastState: () => ({ message: "", messageAction: null, toasts: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});

import { defaultProfile, newWidget, widgetCatalog } from "./profile";
import { WidgetContent } from "./widgets";
import { WidgetLibrary } from "./dialogs/WidgetLibrary";
import { normalizeSnapshot } from "./snapshotStore";
import { demoNotifications, demoSnapshot } from "../showcase/demo-data";
import { settle } from "./test/dom";

const kinds = Object.keys(widgetCatalog) as WidgetKind[];
const now = Date.now();
/** Content a person would have put into the widgets that keep their own data. */
const configs: Partial<Record<WidgetKind, Widget["config"]>> = {
  homecontrols: { haEntities: ["light.desk", "switch.fan", "scene.evening"] },
  notes: { notes: [{ id: "n1", title: "Einkauf", text: "# Heute\n- Milch\n- [ ] Brot\n- [x] Kaffee", updated: now }] },
  checklist: { lists: [{ id: "l1", title: "Wartung", items: [{ id: "i1", text: "Backup prüfen", done: false }, { id: "i2", text: "Treiber", done: true }] }] },
  news: { newsFeeds: [{ id: "f1", url: "https://example.com/feed.xml" }] },
  markets: { marketSymbols: [{ id: "m1", kind: "crypto", symbol: "ember-coin", name: "Ember Coin" }] },
  photos: { photoSource: { id: "0123456789abcdef", name: "Urlaub", kind: "folder" } },
};
const widget = (kind: WidgetKind): Widget => { const w = newWidget(kind); return { ...w, config: { ...w.config, ...configs[kind] } }; };
/** Every second field of the demo state is missing (an older host, an answer cut short), the rest as the host sends it. */
function partialSnapshot(): Snapshot {
  const full = demoSnapshot(false) as unknown as Record<string, unknown>;
  return normalizeSnapshot(Object.fromEntries(Object.entries(full).filter((_, i) => i % 2 === 1)) as Partial<Snapshot>);
}

function setDeck(values: { profile?: Profile; snapshot?: Snapshot; notifications?: Notification[]; run?: (method: string, args?: unknown) => Promise<unknown> } = {}) {
  deck.value = {
    profile: defaultProfile(), snapshot: normalizeSnapshot({}), notifications: [], requests: [],
    run: vi.fn(async () => undefined), call: vi.fn(async () => undefined), update: vi.fn(), toast: vi.fn(), ...values,
  };
}

let container: HTMLDivElement;
let root: Root;
const errors: unknown[] = [];
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  container.className = "app";
  document.body.append(container);
  root = createRoot(container, { onCaughtError: (e) => errors.push(e), onUncaughtError: (e) => errors.push(e) });
  errors.length = 0;
  setDeck();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});
async function render(node: ReactNode) {
  await act(async () => { root.render(<StrictMode>{node}</StrictMode>); });
  // With the cards that load when they are first shown (lazyPart.tsx).
  await settle();
}

describe("every widget kind", () => {
  const states: [string, () => Snapshot][] = [
    ["an empty state (nothing reported yet)", () => normalizeSnapshot({})],
    ["a partial state (half the fields missing)", partialSnapshot],
    ["the full demo state", () => normalizeSnapshot(demoSnapshot(false))],
  ];
  for (const [name, snapshot] of states)
    it(`renders with ${name} without an error`, async () => {
      const failed: string[] = [];
      for (const kind of kinds) {
        setDeck({ snapshot: snapshot(), notifications: demoNotifications() });
        errors.length = 0;
        try { await render(<WidgetContent widget={widget(kind)} />); }
        catch (error) { failed.push(`${kind}: ${String(error)}`); continue; }
        if (errors.length) failed.push(`${kind}: ${String(errors[0])}`);
        // Nothing at all would be a blank card (the media card waits for its size behind a hidden probe; happy-dom has no layout).
        else if (!container.childElementCount) failed.push(`${kind}: empty`);
      }
      expect(failed).toEqual([]);
    });
});

describe("widget library", () => {
  it("names the optional service each widget needs, and nothing for the ones that work on every PC", async () => {
    const profile = defaultProfile();
    setDeck({ profile });
    await render(<WidgetLibrary mode="standard" pageId={profile.layouts.standard[0].id} onClose={() => undefined} />);
    const card = (name: string) => [...document.querySelectorAll<HTMLElement>(".library-option")].find((c) => c.querySelector("strong")?.textContent === name);
    expect(card("Home-Schalter")?.querySelector(".library-needs")?.textContent).toBe("Optional: Home Assistant");
    expect(card("Wetter")?.querySelector(".library-needs")?.textContent).toBe("Optional: Wetterstandort (Open-Meteo)");
    expect(card("Discord")?.querySelector(".library-needs")?.textContent).toBe("Optional: eigene Discord-App");
    expect(card("Uhr & Datum")?.querySelector(".library-needs")).toBeNull();
    // Every widget that reaches beyond this PC says so.
    const outside: WidgetKind[] = ["weather", "news", "calendar", "homecontrols", "discord", "agents", "limits", "markets", "github", "friends", "game"];
    expect(outside.filter((kind) => !widgetCatalog[kind].needs)).toEqual([]);
  });
});

describe("PC actions", () => {
  it("shows a shorter name on narrow group tiles, keeps the full one for screen readers and the confirmation", async () => {
    await render(<WidgetContent widget={widget("power")} />);
    const tile = container.querySelector<HTMLButtonElement>(".power-shutdown")!;
    // One of the wordings, on one line (which one fits is measured in the browser; happy-dom has no layout).
    expect(["Herunterfahren", "Ausschalten", "Aus"]).toContain(tile.querySelector("strong .fit-label")?.textContent);
    expect(tile.getAttribute("aria-label")).toBe("Herunterfahren, PC ausschalten");
    await act(async () => { tile.click(); });
    expect(document.querySelector(".dialog h2")?.textContent).toBe("Herunterfahren?");
  });

  it("keeps the full name on a single tile", async () => {
    await render(<WidgetContent widget={{ ...widget("power"), config: { powerAction: "sleep" } }} />);
    expect(container.querySelector(".power-sleep strong")?.textContent).toBe("Energiesparen");
  });
});

describe("notes widget", () => {
  it("keeps its ticks out of any button and opens the editor with its own pencil button", async () => {
    await render(<WidgetContent widget={widget("notes")} />);
    const ticks = [...container.querySelectorAll('[role="checkbox"]')];
    expect(ticks).toHaveLength(2);
    // No interactive element inside another one (a screen reader would announce the ticks inside a button).
    for (const tick of ticks) expect(tick.parentElement?.closest('button, [role="button"]')).toBeNull();
    expect(container.querySelector('.note-read[role="button"], .note-read[tabindex]')).toBeNull();
    const edit = container.querySelector<HTMLButtonElement>('button[aria-label="Einkauf bearbeiten"]');
    expect(edit).not.toBeNull();
    await act(async () => { ticks[0].dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(document.querySelector(".note-dialog")).toBeNull();
    await act(async () => { edit!.click(); });
    expect(document.querySelector(".note-dialog")).not.toBeNull();
  });
});
