// Component test (happy-dom, no host): the own triggers of an automatic view in Settings → Automatic modes write the
// foreground programs and the time window into the profile's mode rules. Development only gets the time window here,
// its programs stay under "Weitere Programme". useDeck is replaced, so the WebView bridge is never reached.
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

import { defaultProfile } from "./profile";
import { ModeTriggerFields } from "./ModeTriggerSettings";
import type { AutoMode } from "./modes";

let container: HTMLDivElement;
let root: Root;
let shown: { mode: AutoMode; label: string };
const view = () => <ModeTriggerFields mode={shown.mode} label={shown.label} />;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  deck.value = {
    profile: defaultProfile(),
    snapshot: { sensors: [], oledActive: false, monitors: [], haStatus: "", codex: { status: "", sessions: [] }, claude: { status: "", sessions: [] } },
    run: vi.fn(async () => undefined), toast: vi.fn(),
    // Like DeckContext: the recipe changes a copy, and the settings show the new profile.
    update: vi.fn((recipe: (p: Profile) => void) => {
      const next = structuredClone(deck.value.profile as Profile);
      recipe(next);
      deck.value.profile = next;
      root.render(view());
    }),
  };
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
async function render(mode: AutoMode, label: string) {
  shown = { mode, label };
  await act(async () => { root.render(view()); });
}
const triggers = () => (deck.value.profile as Profile).settings.modeRules?.triggers ?? {};
const byLabel = <T extends HTMLElement>(label: string) => container.querySelector<T>(`[aria-label="${label}"]`)!;
async function type(area: HTMLTextAreaElement, text: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, text);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function click(element: HTMLElement) {
  await act(async () => { element.click(); });
}

describe("own triggers of an automatic view", () => {
  it("saves programs in the foreground for Media, one per line, and keeps a new line while typing", async () => {
    await render("media", "Medien");
    expect(container.querySelector("details")!.open).toBe(false);
    const area = byLabel<HTMLTextAreaElement>("Programme, die Medien einschalten");
    await type(area, "vlc\n");
    expect(triggers().media).toEqual({ apps: ["vlc"] });
    expect(byLabel<HTMLTextAreaElement>("Programme, die Medien einschalten").value).toBe("vlc\n");
    await type(byLabel<HTMLTextAreaElement>("Programme, die Medien einschalten"), "vlc\n mpc-hc64.exe ");
    expect(triggers().media).toEqual({ apps: ["vlc", "mpc-hc64.exe"] });
    await type(byLabel<HTMLTextAreaElement>("Programme, die Medien einschalten"), "");
    expect(triggers().media).toBeUndefined();
  });

  it("switches a time window on, changes it with the steppers and removes it again", async () => {
    await render("standby", "Standby");
    await click(byLabel("Standby zu festen Uhrzeiten"));
    expect(triggers().standby).toEqual({ time: { from: 23, to: 7 } });
    await click(byLabel("Ab (Stunde) verringern"));
    await click(byLabel("Bis (Stunde) erhöhen"));
    expect(triggers().standby).toEqual({ time: { from: 22, to: 8 } });
    expect(container.textContent).toContain("Eigene Auslöser · 22–8 Uhr");
    expect(container.textContent).toContain("Den OLED-Schutz startet weiterhin nur die Inaktivität.");
    await click(byLabel("Standby zu festen Uhrzeiten"));
    expect(triggers().standby).toBeUndefined();
  });

  it("warns when both hours are the same, because such a window never applies", async () => {
    (deck.value.profile as Profile).settings.modeRules = { triggers: { media: { time: { from: 9, to: 10 } } } };
    await render("media", "Medien");
    expect(container.querySelector("details")!.open).toBe(true);
    expect(container.textContent).not.toContain("So greift das Zeitfenster nie");
    await click(byLabel("Bis (Stunde) verringern"));
    expect(triggers().media).toEqual({ time: { from: 9, to: 9 } });
    expect(container.textContent).toContain("Ab und Bis sind gleich: So greift das Zeitfenster nie.");
  });

  it("offers Development only the time window, its programs stay in the list above", async () => {
    await render("development", "Entwicklung");
    expect(container.querySelector("textarea")).toBeNull();
    await click(byLabel("Entwicklung zu festen Uhrzeiten"));
    expect(triggers().development).toEqual({ time: { from: 20, to: 23 } });
    // The other rules stay as they were.
    expect((deck.value.profile as Profile).settings.modeRules?.developmentEditors).toBe(true);
  });
});
