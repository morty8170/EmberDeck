// The dashboard around the editor of an own widget (App.tsx): what it holds back while the editor is open, and that nothing is held
// back any more once it is gone, whatever ended it. happy-dom, no host; pages and names are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
/** The host's event "hotkey": a key for another view, or a button that changes it. */
const pressed = vi.hoisted(() => new Set<(data: { action: string }) => void>());
vi.mock("../bridge", async (original) => {
  const real = await original<typeof import("../bridge")>();
  return { ...real, subscribe: (event: string, handler: (data: never) => void) => { if (event !== "hotkey") return real.subscribe(event as never, handler as never); pressed.add(handler as never); return () => { pressed.delete(handler as never); }; } };
});
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import App from "../App";
import { sampleCustom } from "../custom";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Page, Snapshot, Widget } from "../types";
import { editWidget } from "./entrances";

const own = (id: string): Widget => ({ ...newWidget("custom"), id, config: { title: "Mein PC", custom: sampleCustom() } }), page = (id: string, ...widgets: Widget[]): Page => ({ id, name: id, widgets });
async function open(autoMode = false) {
  const profile = defaultProfile();
  Object.assign(profile.settings, { autoMode, onboarding: { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true }, seenVersion: "0.0.0-test" } });
  profile.layouts.standard = [page("eins", { ...newWidget("clock"), id: "clock" }), page("zwei", own("own"))];
  fakeDeck.reset({ profile });
  await render(<App />);
}
const edit = async (id = "own") => { await act(async () => { editWidget({ id }); }); await settle(); };
const ask = async (action: string) => { await act(async () => { for (const handler of pressed) handler({ action }); }); await settle(); };
const layer = () => document.querySelector(".we-layer"), workspace = () => document.querySelector<HTMLElement>(".workspace")!, view = () => workspace().dataset.view;
const wait = (ms: number) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("while the editor is open", () => {
  it("its page is in view, the dashboard below is out of reach, and steps are kept", async () => {
    await open();
    expect(fakeDeck.recorder).toBeNull();
    await edit();
    expect(layer()).not.toBeNull();
    expect(workspace().hasAttribute("inert")).toBe(true);
    expect(fakeDeck.recorder).toBe("panel");
    await click(getByRole("button", "Fertig"));
    expect([layer(), workspace().hasAttribute("inert"), fakeDeck.recorder]).toEqual([null, false, null]);
  });
  it("no view changes by itself; afterwards it does again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await open(true);
    await edit();
    const game = async () => { for (let i = 0; i < 4; i++) { vi.setSystemTime(Date.now() + 60_000); await act(async () => { fakeDeck.actions.setSnapshot({ ...emptySnapshot, time: `${Date.now()}`, game: { title: "Demo", running: true } } as unknown as Snapshot); }); } };
    await game();
    expect([view(), !!layer()]).toEqual(["standard", true]);
    await click(getByRole("button", "Fertig"));
    await game();
    expect(view()).toBe("gaming");
  });
});

describe("the editor goes, and with it everything it held back", () => {
  it.each(["viewGaming", "nextView", "viewStandby"])("when another view is asked for (%s), and it does not come back by itself", async (action) => {
    await open();
    await edit();
    await ask(action);
    expect(view()).not.toBe("standard");
    expect([layer(), workspace().hasAttribute("inert"), fakeDeck.recorder]).toEqual([null, false, null]);
    await ask("viewStandard");
    expect([layer(), workspace().hasAttribute("inert"), fakeDeck.recorder]).toEqual([null, false, null]);
  });
  it("when its card is gone", async () => {
    await open();
    await edit();
    await act(async () => { fakeDeck.actions.update((p) => { p.layouts.standard[1].widgets = []; }); });
    await settle();
    expect([layer(), fakeDeck.recorder]).toEqual([null, null]);
  });
  it("when its page goes out of view, and it does not wait there unseen", async () => {
    await open();
    await edit();
    // Another card of this name on a page further on: the one shown has none any more.
    await act(async () => { fakeDeck.actions.update((p) => { p.layouts.standard[1].widgets = []; p.layouts.standard.push({ id: "drei", name: "drei", widgets: [own("own")] }); }); });
    await settle();
    await wait(30);
    expect([layer(), fakeDeck.recorder]).toEqual([null, null]);
  });
});
