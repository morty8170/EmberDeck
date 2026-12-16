// The settings window loads when it is first needed (lazyPart.tsx), but on the panel it is fetched shortly after the
// dashboard shows, so opening it never shows an empty moment; a phone or tablet never fetches it (notOnPhone.ts).
// Component test (happy-dom, no host) with a fake DeckContext and fake timers. Profiles are invented.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));

import { partsLoading } from "../lazyPart";
import { fakeDeck } from "../test/fakeDeck";
import { setTransport, type HostTransport } from "../transport";
import type { Mode } from "../types";
import { PanelDialogs, settingsPreloadMs } from "./PanelDialogs";
import type { Panel } from "./panels";

const transport = { invoke: async () => undefined, subscribe: () => () => undefined } as unknown as HostTransport;
let container: HTMLDivElement;
let root: Root;
const props = (panel: Panel) => ({
  panel, onPanel: vi.fn(), mode: "standard" as Mode, page: fakeDeck.profile.layouts.standard[0], onSelectMode: vi.fn(), onPage: vi.fn(),
  settingsTab: "", onSettingsTab: vi.fn(), onStartTour: vi.fn(), onNewsTour: vi.fn(), onRerunSetup: vi.fn(), onEditLayout: vi.fn(),
  onQuit: vi.fn(), audioFrom: null, onAudioClosed: vi.fn(), onRequest: vi.fn(),
});
const settingsShown = () => [...document.querySelectorAll('[role="dialog"]')]
  .some((dialog) => document.getElementById(dialog.getAttribute("aria-labelledby") ?? "")?.textContent === "Dein EmberDeck");

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  fakeDeck.reset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.replaceChildren();
  vi.useRealTimers();
  setTransport(transport, "panel");
});

describe("settings window preload", () => {
  // First: the module keeps a loaded part for the rest of this file.
  it("is never fetched on a phone or tablet, nor in the device centre's preview frame", async () => {
    for (const role of ["remote", "preview"] as const) {
      setTransport(transport, role);
      await act(async () => { root.render(<PanelDialogs key={role} {...props(null)} />); });
      vi.advanceTimersByTime(settingsPreloadMs * 3);
      expect(partsLoading(), role).toBeNull();
    }
  });

  it("is fetched on the panel shortly after the start, so the window opens at once", async () => {
    setTransport(transport, "panel");
    await act(async () => { root.render(<PanelDialogs {...props(null)} />); });
    // Checked right after the timer, before any promise settles (a cached module can arrive within one act()).
    vi.advanceTimersByTime(settingsPreloadMs - 1);
    expect(partsLoading()).toBeNull(); // not at start
    vi.advanceTimersByTime(1);
    const loads = partsLoading();
    expect(loads).not.toBeNull();
    await act(async () => { await loads; });
    // Opened now: the window is there in the same render, no empty moment.
    await act(async () => { root.render(<PanelDialogs {...props("settings")} />); });
    expect(settingsShown()).toBe(true);
  });
});
