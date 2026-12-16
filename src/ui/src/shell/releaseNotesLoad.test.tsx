// Component tests (happy-dom, no host): the release notes load when first needed (onboarding/releaseNotes.ts, lane B15).
// While they load for what's new, useTour says so (`newsPending`), so App keeps the other cards back (`calm`) instead of
// showing one for those milliseconds; the settings window starts loading them as it opens ("Hilfe & Info"). The notes'
// file arrives when the test lets it. DeckContext is a fake; versions are invented except the shipped release notes.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
const notesFile = vi.hoisted(() => {
  let release = () => undefined as void;
  const ready = new Promise<void>((resolve) => { release = () => resolve(); });
  return { ready, open: () => release() };
});
vi.mock("../onboarding/whatsNew", async (original) => { await notesFile.ready; return original(); });
const preload = vi.hoisted(() => ({ calls: 0 }));
vi.mock("../onboarding/releaseNotes", async (original) => {
  const real = await original<typeof import("../onboarding/releaseNotes")>();
  const releaseNotes = Object.assign(() => real.releaseNotes(), real.releaseNotes, { preload: () => { preload.calls++; real.releaseNotes.preload(); } });
  return { ...real, releaseNotes };
});

import { useProfile } from "../DeckContext";
import { SettingsDialog } from "../dialogs/SettingsDialog";
import { partsLoading } from "../lazyPart";
import { releaseNotes } from "../onboarding/releaseNotes";
import { defaultProfile } from "../profile";
import { cleanup, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { useTour } from "./useTour";

let tour: ReturnType<typeof useTour>;
function Probe() {
  tour = useTour({ profile: useProfile(), version: "0.25.2", ready: true, blocked: false, setupOpen: false, leave: () => undefined });
  return null;
}

beforeEach(() => {
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", seenVersion: "0.25.1", tour: { done: ["basics"] } };
  fakeDeck.reset({ profile });
});
afterEach(cleanup);

describe("the release notes, loaded when first needed", () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); });

  it("keep what's new pending while they load, then offer it; nothing is pending after", async () => {
    await act(async () => { root.render(<Probe />); });
    expect(releaseNotes.now()).toBeNull();
    expect(tour.newsPending).toBe(true);
    expect(tour.hint).toBeNull();
    notesFile.open();
    await act(async () => { await partsLoading(); });
    expect(tour.hint).toBe("news");
    expect(tour.newsPending).toBe(false);
    await act(async () => tour.closeNews());
    expect(tour.newsPending).toBe(false);
  });

  it("are asked for as the settings window opens, for \"Hilfe & Info\"", async () => {
    preload.calls = 0;
    notesFile.open();
    fakeDeck.actions.run.mockResolvedValue(undefined);
    await render(<SettingsDialog mode="standard" initialTab="display" onClose={vi.fn()} actions={null} help={null} />);
    // StrictMode runs the opening effect twice; the notes load once (lazyModule).
    expect(preload.calls).toBeGreaterThan(0);
    expect(releaseNotes.now()).not.toBeNull();
  });
});
