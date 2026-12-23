// The device's own page on the stage of the PC's window "Handy & Tablet" (devices/studio/Stage.tsx): the panel names the page
// of the Start view the studio shows ({t:"stage"}, remoteLink.ts), and the dashboard keeps showing it – whatever the
// automatic views would do now, and when a page is added. Otherwise it looks as on the device: the tablet's audio island
// with its row, no edit mode. Arranging happens over it, in the panel's own document. Invented data.
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({
  ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks, DeckProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, nameOf, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import type { DeviceLayout, Media, Page, Profile, Snapshot, WidgetKind } from "../types";
import type { DeviceInfo } from "./device";
import { RemoteApp } from "./RemoteApp";
import type { LinkState, RemoteLink } from "./remoteLink";

const pageOf = (name: string, kind: WidgetKind): Page => ({ id: `p-${name}`, name, widgets: [{ ...newWidget(kind), id: `w-${name}`, config: { title: name } }] });
const media = { available: true, source: "Demo-Player", title: "Slow Ember", artist: "Demo Ensemble", playing: true, duration: 200, position: 30,
  controls: { play: true, previous: true, next: true, seek: true } } as Media;

/** The preview's link; the panel names the page to keep showing. */
let state: LinkState;
const listeners = new Set<() => void>();
const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, pair: () => undefined, forget: () => undefined };
const stage = async (page: number | null) => { await act(async () => { state = { ...state, stage: page }; for (const fn of [...listeners]) fn(); }); await settle(); };

async function show({ form = "phone", snapshot = {}, change }: { form?: DeviceInfo["form"]; snapshot?: Partial<Snapshot>; change?: (profile: Profile) => void } = {}) {
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } };
  profile.deviceLayouts = [{ id: "dl-own", name: "Testgerät", form, mode: "custom", hidden: [], seenPanelWidgets: [], pages: [pageOf("Eins", "clock"), pageOf("Zwei", "timer")] } satisfies DeviceLayout];
  change?.(profile);
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, ...snapshot } });
  await render(<RemoteApp link={link} pairSecret={null} device={{ platform: form === "phone" ? "iphone" : "ipad", form, standalone: true }} />);
  await settle();
}
const cards = () => allByRole("article").map(nameOf);
const view = () => document.querySelector(".workspace")!.getAttribute("data-view");

beforeEach(() => {
  localStorage.clear();
  listeners.clear();
  state = { role: "preview", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["system", "media", "games"], secure: null, tier: "control",
    lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null, stage: null } as Partial<LinkState> as LinkState;
  asRole("preview");
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("the device's page on the studio's stage", () => {
  it("is the one the studio shows, also one just added", async () => {
    await show();
    expect(cards()).toEqual(["Eins"]);
    await stage(1);
    expect(cards()).toEqual(["Zwei"]);
    await stage(0);
    expect(cards()).toEqual(["Eins"]);
    // The new page comes with the next profile, its number may be there before.
    await stage(2);
    await act(async () => { fakeDeck.actions.update((p: Profile) => { p.deviceLayouts![0].pages!.push(pageOf("Drei", "clock")); }); });
    expect(cards()).toEqual(["Drei"]);
    // Nothing is edited in it.
    expect(document.querySelector(".grid-stack")!.classList.contains("editing")).toBe(false);
  });

  it("stays as it is while only its place among the pages changes", async () => {
    await show();
    await stage(0);
    const grid = document.querySelector(".grid-stack")!, dashboard = document.querySelector(".dashboard")!;
    // Sorting: the new order and the page's new number arrive together, and in turn.
    await act(async () => {
      fakeDeck.actions.update((p: Profile) => { p.deviceLayouts![0].pages!.reverse(); });
      state = { ...state, stage: 1 };
      for (const fn of [...listeners]) fn();
    });
    expect(cards()).toEqual(["Eins"]);
    expect(document.querySelector(".grid-stack")).toBe(grid);
    expect(dashboard.getAttribute("data-swipe")).toBeNull();
    // Another page slides in from its side.
    await stage(0);
    expect(cards()).toEqual(["Zwei"]);
    expect(dashboard.getAttribute("data-swipe")).toBe("prev");
    await stage(1);
    expect([cards(), dashboard.getAttribute("data-swipe")]).toEqual([["Eins"], "next"]);
  });

  it("keeps the Start view although a game runs on the PC; off the stage the device's view changes by itself", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const playing = { snapshot: { game: { id: "demo:1", name: "Demo Game" } } as unknown as Partial<Snapshot>, change: (p: Profile) => { p.settings.autoMode = true; p.settings.modeDelay = 1; } };
    const time = async () => { vi.setSystemTime(Date.now() + 5000); await act(async () => { fakeDeck.actions.patchSnapshot({ time: "10:00" }); }); vi.setSystemTime(Date.now() + 5000); await act(async () => { fakeDeck.actions.patchSnapshot({ time: "10:01" }); }); };
    await show(playing);
    await time();
    expect(view()).toBe("gaming");
    await stage(1);
    expect([view(), cards()]).toEqual(["standard", ["Zwei"]]);
    await time();
    expect([view(), cards()]).toEqual(["standard", ["Zwei"]]);
  });

  it("has the tablet's audio island, so its row and its look are the device's", async () => {
    await show({ form: "tablet", snapshot: { media } });
    await stage(0);
    expect(document.querySelector(".device-island")).not.toBeNull();
    expect(document.querySelector(".device-island-slot")).toBeNull();
  });
});
