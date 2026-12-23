// "Neu in EmberDeck" with the question about the design in the whole interface (happy-dom, no host): it never holds an
// automatic update back while nobody can see it, the update never starts over the layout editor or the setup, a stray tap
// is no answer, and "Weiter" is remembered. Profile, versions and dates are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile, Snapshot, UpdateState } from "./types";

vi.mock("./DeckContext", async (original) => {
  const { fakeDeckHooks } = await import("./test/fakeDeck");
  return { ...(await original<object>()), ...fakeDeckHooks, useDeckStatus: () => ({ ready: true, connected: true, version: "0.35.0", app: null, loadError: "", initError: "" }) };
});
vi.mock("./remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
vi.mock("./preview/PreviewFrame", () => ({ PreviewFrame: () => <div className="preview-stub" /> }));
// The decoration clock steps real CSS animations, which happy-dom does not have.
vi.mock("./decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
// happy-dom's inline style cannot be iterated (App clears old theme variables that way).
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import App from "./App";
import { defaultProfile } from "./profile";
import { emptySnapshot } from "./snapshotStore";
import { cleanup, click, getByRole, key, queryByRole, render, settle } from "./test/dom";
import { fakeDeck } from "./test/fakeDeck";
import { confirmArmMs } from "./twoStep";

const update = { status: "available", current: "0.35.0", latest: "0.35.1", canInstall: true, prepared: "ready", perUser: true, publishedAt: "2026-01-01T00:00:00Z" } as UpdateState;
let hidden = false;
Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
const show = async (visible: boolean) => { hidden = !visible; await act(async () => { document.dispatchEvent(new Event("visibilitychange")); }); await settle(); };
const live = async (patch: Partial<Snapshot>) => { await act(async () => { fakeDeck.actions.patchSnapshot(patch); }); await settle(); };

/** EmberDeck right after the update from 0.34. */
async function start({ change, snapshot = {} }: { change?: (p: Profile) => void; snapshot?: Partial<Snapshot> } = {}) {
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", seenVersion: "0.34.0", tour: { done: ["basics"], dismissed: true }, community: { done: true }, remoteOffer: { done: true } };
  change?.(profile);
  await open(profile, snapshot);
}
async function open(profile: Profile, snapshot: Partial<Snapshot> = {}) {
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, ...snapshot } });
  await render(<App />, { strict: false });
  for (let i = 0; i < 4; i++) await settle();
}
const restart = async () => { const profile = structuredClone(fakeDeck.profile); cleanup(); await open(profile); };
const card = () => queryByRole("region", "Neu in Version 0.35.0");
const question = () => queryByRole("group", "Welches Design gefällt dir?");
const countdown = () => queryByRole("region", "Update wird installiert");
const beside = () => click(document.querySelector(".hint-backdrop")!);
const wait = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
const settings = () => fakeDeck.profile.settings;

beforeEach(() => { hidden = false; vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("what's new and the automatic update", () => {
  for (const [name, change] of [["with the question", undefined], ["with the list only", (p: Profile) => { p.settings.interfaceDesign = "classic"; }]] as const)
    it(`started hidden (${name}): the update does not wait, and the card is there when EmberDeck is opened`, async () => {
      hidden = true;
      await start({ change, snapshot: { update } });
      expect([!!card(), !!countdown()]).toEqual([false, true]);
      await show(true);
      expect([!!card(), !!countdown()]).toEqual([true, false]);
      expect(!!question()).toBe(change === undefined);
      expect(settings().onboarding?.seenVersion).toBe("0.34.0");
      // Hidden again without an answer: the next update does not wait either.
      await show(false);
      expect([!!card(), !!countdown()]).toEqual([false, true]);
      await wait(61_000);
      expect(fakeDeck.actions.run).toHaveBeenCalledWith("update.install", { automatic: true });
    });

  it("visible: the card comes first, the update after its answer", async () => {
    await start({ snapshot: { update } });
    expect([!!question(), !!countdown()]).toEqual([true, false]);
    await click(getByRole("button", "Schließen", card()!));
    expect([!!card(), !!countdown()]).toEqual([false, true]);
  });

  it("under OLED protection the update does not wait, but never starts over the layout editor", async () => {
    await start({ change: (p) => { p.layouts.standard[0].widgets = []; }, snapshot: { oledActive: true, update } });
    expect([!!card(), !!countdown()]).toEqual([false, true]);
    await click(getByRole("button", "Erstes Widget hinzufügen"));
    expect(document.querySelector(".app.is-editing")).not.toBeNull();
    expect(countdown()).toBeNull();
    // Hidden while the editor is open: neither.
    await show(false);
    expect(countdown()).toBeNull();
    await wait(120_000);
    expect(fakeDeck.actions.run.mock.calls.some(([method]) => method === "update.install")).toBe(false);
  });

  it("nor over the setup, run again while the question waits", async () => {
    await start({ snapshot: { oledActive: true } });
    await act(async () => { fakeDeck.actions.update((p: Profile) => { p.settings.onboarding = { ...p.settings.onboarding, setup: undefined, step: "welcome", rerun: true }; }); });
    for (let i = 0; i < 3; i++) await settle();
    expect(document.querySelector(".setup")).not.toBeNull();
    await live({ update });
    expect(countdown()).toBeNull();
    await show(false);
    expect(countdown()).toBeNull();
  });
});

describe("every other card and the automatic update", () => {
  // The installation of 0.35 itself: nothing new to show, the setup done long ago.
  const settled = (more: (p: Profile) => void) => (p: Profile) => { p.settings.interfaceDesign = "classic"; p.settings.onboarding!.seenVersion = "0.35.0"; more(p); };
  const region = (name: string) => queryByRole("region", name);
  const answers = (host: Record<string, unknown>) => fakeDeck.actions.run.mockImplementation(async (method) => host[method]);

  it("the tour offer after the setup: not in the way while hidden, there again when opened, also after the update's restart", async () => {
    await start({ change: settled((p) => { p.settings.onboarding!.tourOffer = true; p.settings.onboarding!.tour = undefined; }), snapshot: { update } });
    expect([!!region("Tour anbieten"), !!countdown()]).toEqual([true, false]);
    // Brought back once: ignored on a visible panel, it does not return at every start.
    expect(settings().onboarding?.tourOffer).toBeUndefined();
    await show(false);
    expect([!!region("Tour anbieten"), !!countdown()]).toEqual([false, true]);
    await show(true);
    expect([!!region("Tour anbieten"), !!countdown()]).toEqual([true, false]);
    await click(getByRole("button", "Nein, danke", region("Tour anbieten")!));
    expect([!!region("Tour anbieten"), !!countdown()]).toEqual([false, true]);
    await restart();
    expect(region("Tour anbieten")).toBeNull();
  });

  // These come after an update by themselves (offersCalm in App.tsx): seen or hidden, none holds it back.
  for (const [name, offer, host] of [
    ["phone and tablet", (p: Profile) => { p.settings.onboarding!.remoteOffer = {}; }, { "remote.status": { usage: "panel", enabled: false, devices: [] } }],
    ["the community", (p: Profile) => { p.settings.onboarding!.community = { since: 1 }; }, {}],
    ["the usage numbers", () => undefined, { "usage.consent": { state: "unknown", at: null, source: null, previous: null, prompt: true, sends: true } }],
  ] as [string, (p: Profile) => void, Record<string, unknown>][])
    it(`${name}: the card waits for the update, visible and hidden, and is there without one`, async () => {
      const shown = () => !!region("Neu: EmberDeck auf Handy oder Tablet") || !!region("EmberDeck-Community auf Discord") || !!queryByRole("dialog");
      const profile = defaultProfile();
      profile.settings.onboarding = { setup: "done", seenVersion: "0.35.0", tour: { done: ["basics"], dismissed: true }, community: { done: true }, remoteOffer: { done: true } };
      settled(offer)(profile);
      fakeDeck.reset({ profile, snapshot: { ...emptySnapshot } });
      answers(host);
      await render(<App />, { strict: false });
      for (let i = 0; i < 4; i++) await settle();
      // The invitation comes two minutes after the start; a live value then renders the offers again.
      await wait(130_000);
      await live({ oledActive: true });
      await live({ oledActive: false });
      expect(shown()).toBe(true);
      await live({ update });
      expect([shown(), !!countdown()]).toEqual([false, true]);
      await show(false);
      expect(countdown()).not.toBeNull();
      await show(true);
      await live({ update: undefined });
      expect([shown(), !!countdown()]).toEqual([true, false]);
    });
});

describe("the question ends only with an answer", () => {
  it("a tap beside the card as it appears does nothing; a later one waits for the next start", async () => {
    await start();
    await beside();
    expect(question()).not.toBeNull();
    await wait(confirmArmMs);
    await beside();
    expect(card()).toBeNull();
    expect(settings().onboarding?.seenVersion).toBe("0.34.0");
    expect("interfaceDesign" in settings()).toBe(false);
    await restart();
    expect(question()).not.toBeNull();
  });

  it("a design chosen and a tap beside it: not asked again, what's new still comes", async () => {
    await start();
    await click(getByRole("button", "Glass", card()!));
    await wait(confirmArmMs);
    await beside();
    await restart();
    expect([!!card(), !!question()]).toEqual([true, false]);
    expect(settings().interfaceDesign).toBe("glass");
  });

  it("Schließen and Escape answer it for good", async () => {
    for (const answer of [() => click(getByRole("button", "Schließen", card()!)), () => key(getByRole("button", "Glass", card()!), "Escape")]) {
      await start();
      await answer();
      expect(settings().onboarding?.seenVersion).toBe("0.35.0");
      await restart();
      expect(card()).toBeNull();
      cleanup();
    }
  });

  it("Weiter is remembered: not asked again after OLED protection, a hidden window or a restart", async () => {
    await start();
    await click(getByRole("button", "Weiter", card()!));
    expect([!!card(), !!question()]).toEqual([true, false]);
    await live({ oledActive: true });
    await live({ oledActive: false });
    expect([!!card(), !!question()]).toEqual([true, false]);
    await show(false);
    await show(true);
    expect([!!card(), !!question()]).toEqual([true, false]);
    // EmberDeck ends before the list was closed.
    await restart();
    expect([!!card(), !!question()]).toEqual([true, false]);
    expect("interfaceDesign" in settings()).toBe(false);
  });

  it("the question itself comes back after OLED protection and a hidden window", async () => {
    await start();
    for (const away of [() => live({ oledActive: true }), () => show(false)]) {
      await away();
      expect(card()).toBeNull();
      await live({ oledActive: false });
      await show(true);
      expect(question()).not.toBeNull();
    }
  });
});
