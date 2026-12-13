// The drag strip at the top edge (R32): in window mode the PC window has the Windows title bar (host snapshot
// "titleBar"), so the strip is not there; borderless full screen on the panel keeps it as before (mouse only,
// "window.drag"). happy-dom, no host: the DeckContext hooks read a fake. Profiles are invented.
import { act } from "react";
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
vi.mock("./decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import App from "./App";
import { defaultProfile } from "./profile";

let container: HTMLDivElement;
let root: Root;
let run: ReturnType<typeof vi.fn>;
function setDeck(titleBar: boolean | undefined) {
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } };
  profile.settings.autoMode = false;
  run = vi.fn(async () => undefined);
  const snapshot = { sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet", codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] } } as Snapshot;
  if (titleBar !== undefined) snapshot.titleBar = titleBar;
  deck.value = { profile, snapshot, run, update: vi.fn(), toast: vi.fn(), undo: vi.fn(), redo: vi.fn(), replace: vi.fn(), setEditing: vi.fn(), restartHistory: vi.fn(), dismissToast: vi.fn() };
}
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});
async function render() {
  await act(async () => { root.render(<App />); });
  await act(async () => { await Promise.resolve(); });
}
const grip = () => document.querySelector<HTMLElement>(".window-grip");
const pointer = (type: string, pointerType: string) => {
  const event = new MouseEvent(type, { bubbles: true, button: 0 });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  return event;
};

describe("window grip", () => {
  it("is not there in window mode: the Windows title bar moves the window", async () => {
    setDeck(true);
    await render();
    expect(grip()).toBeNull();
    expect(document.querySelector(".workspace")).not.toBeNull();
  });

  it("stays in borderless full screen on the panel and moves the window with the mouse only", async () => {
    setDeck(false);
    await render();
    const strip = grip();
    expect(strip).not.toBeNull();
    expect(strip!.title).toBe("Fenster verschieben");
    await act(async () => { strip!.dispatchEvent(pointer("pointerdown", "touch")); });
    expect(run).not.toHaveBeenCalledWith("window.drag");
    await act(async () => { strip!.dispatchEvent(pointer("pointerdown", "mouse")); });
    expect(run).toHaveBeenCalledWith("window.drag");
  });

  it("stays as before when the host does not say (an older host, a browser preview)", async () => {
    setDeck(undefined);
    await render();
    expect(grip()).not.toBeNull();
  });
});
