// "Audio-Insel" per device (lane L10, integration item 18): the device layout's own choice (DeviceLayout.island: "auto"
// follows the PC's setting, "on", "off"), checked like the layout's other optional values, and read by the tablet page
// for the island and its row in the strip (ruling R26: the row is kept whenever an island can appear, so cards never
// jump; with "off" no row). The DeckContext hooks read a fake; profiles and data are invented.
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile, Snapshot } from "../types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    DeckProvider: ({ children }: { children: ReactNode }) => children,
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
vi.mock("../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import { deviceIslandOn, invalidDeviceLayoutFields, islandModes, newDeviceLayout } from "../deviceLayouts";
import { setLanguage } from "../i18n";
import { defaultProfile, repairProfile, validateProfile } from "../profile";
import { shareableProfile } from "../profileShare";
import { cleanup, render, settle } from "../test/dom";
import { setTransport } from "../transport";
import type { DeviceLayout, IslandMode } from "../types";
import type { DeviceInfo } from "./device";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteApp } from "./RemoteApp";

const copy = <T,>(p: T) => JSON.parse(JSON.stringify(p)) as T;
const withIsland = (island: unknown): DeviceLayout => ({ ...newDeviceLayout("phone", "Handy"), island: island as IslandMode });

describe("the device layout's „Audio-Insel“", () => {
  it("knows exactly three choices, automatic first, and a new layout has none (automatic)", () => {
    expect(islandModes).toEqual(["auto", "on", "off"]);
    expect(newDeviceLayout("phone", "Handy").island).toBeUndefined();
    expect(newDeviceLayout("tablet", "Tablet").island).toBeUndefined();
  });

  it("accepts every known choice and flags anything else", () => {
    for (const island of islandModes) expect(invalidDeviceLayoutFields(withIsland(island))).toEqual([]);
    for (const bad of ["On", "", true, 1, null, { island: "on" }, ["off"]]) expect(invalidDeviceLayoutFields(withIsland(bad))).toEqual(["island"]);
  });

  it("is saved with the profile; a broken value is dropped on load and refused on save; a shared profile keeps it", () => {
    const p = defaultProfile();
    p.deviceLayouts = [withIsland("off"), { ...newDeviceLayout("tablet", "Tablet"), island: "on" }];
    expect(validateProfile(copy(p)).deviceLayouts!.map((l) => l.island)).toEqual(["off", "on"]);
    expect(shareableProfile(p).deviceLayouts!.map((l) => l.island)).toEqual(["off", "on"]);
    p.deviceLayouts = [withIsland("sometimes")];
    expect(() => validateProfile(copy(p))).toThrow();
    const { profile, repairs } = repairProfile(copy(p));
    expect(profile.deviceLayouts![0].island).toBeUndefined();
    expect(repairs).toContain("deviceLayout");
  });

  it("decides with the PC's setting only on automatic (a missing or unknown value is automatic)", () => {
    for (const global of [true, undefined]) {
      expect(deviceIslandOn({ island: "auto" }, global)).toBe(true);
      expect(deviceIslandOn({}, global)).toBe(true);
      expect(deviceIslandOn({ island: "off" }, global)).toBe(false);
      expect(deviceIslandOn({ island: "on" }, global)).toBe(true);
    }
    expect(deviceIslandOn({ island: "auto" }, false)).toBe(false);
    expect(deviceIslandOn({ island: "wild" }, false)).toBe(false);
    expect(deviceIslandOn({ island: "on" }, false)).toBe(true);
    expect(deviceIslandOn({ island: "off" }, false)).toBe(false);
    // The panel has no device layout: the PC's setting alone.
    expect(deviceIslandOn(null, undefined)).toBe(true);
    expect(deviceIslandOn(null, false)).toBe(false);
  });
});

// ---- The phone page ----
function fakeLink(): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["system", "media"], secure: false,
    tier: "view", lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null } as Partial<LinkState> as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: vi.fn() };
}
const tablet: DeviceInfo = { platform: "ipad", form: "tablet", standalone: true };
function setDeck(island: IslandMode | undefined, audioIsland: boolean | undefined) {
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } };
  profile.settings.autoMode = false;
  if (audioIsland !== undefined) profile.settings.audioIsland = audioIsland;
  // No media widget on the shown page (the island stays away from a page that has one).
  profile.layouts.standard = profile.layouts.standard.map((page) => ({ ...page, widgets: page.widgets.filter((w) => w.kind !== "media") }));
  profile.deviceLayouts = [{ id: "lay-1", name: "Tablet", form: "tablet", mode: "auto", hidden: [], ...(island ? { island } : {}) }];
  deck.value = {
    profile,
    snapshot: { sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet", codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] } },
    run: vi.fn(async () => undefined), update: vi.fn(), toast: vi.fn(), undo: vi.fn(), redo: vi.fn(), replace: vi.fn(), setEditing: vi.fn(), restartHistory: vi.fn(), dismissToast: vi.fn(),
  };
}
async function tabletPage(island: IslandMode | undefined, audioIsland: boolean | undefined) {
  setDeck(island, audioIsland);
  await render(<RemoteApp link={fakeLink()} pairSecret={null} device={tablet} />, { strict: false });
  await settle();
  const app = document.querySelector(".app");
  return {
    // The island's row is kept by the capsule or its empty slot (nothing plays here: the slot).
    row: !!document.querySelector(".device-island, .device-island-slot"),
    off: app?.getAttribute("data-island") ?? null,
  };
}

beforeEach(() => {
  localStorage.clear();
  setLanguage("de");
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 820 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 1180 });
  setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
});
afterEach(() => cleanup());

describe("the tablet page with the layout's „Audio-Insel“", () => {
  // First in this file on purpose: the island's own file (DeviceIsland.tsx) has not been loaded yet.
  it("keeps the island's row while the island's own file still loads (L4 request 1)", async () => {
    setDeck(undefined, undefined);
    const host = document.createElement("div");
    document.body.append(host);
    const { createRoot } = await import("react-dom/client");
    const root = createRoot(host);
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    await act(async () => { root.render(<RemoteApp link={fakeLink()} pairSecret={null} device={tablet} />); });
    const loading = !!document.querySelector(".app") && !document.querySelector(".device-island");
    const early = !!document.querySelector(".device-island-slot");
    await settle();
    act(() => root.unmount());
    host.remove();
    expect(loading).toBe(true);
    expect(early).toBe(true);
  });

  it("keeps the island's row on automatic while the PC's setting is on (the default)", async () => {
    expect(await tabletPage(undefined, undefined)).toEqual({ row: true, off: null });
    cleanup();
    expect(await tabletPage("auto", true)).toEqual({ row: true, off: null });
  });

  it("drops the row on automatic when the PC's setting is off", async () => {
    expect(await tabletPage("auto", false)).toEqual({ row: false, off: "off" });
  });

  it("shows the island with „An“ although the PC's setting is off", async () => {
    expect(await tabletPage("on", false)).toEqual({ row: true, off: null });
  });

  it("has no island and no row with „Aus“ although the PC's setting is on", async () => {
    expect(await tabletPage("off", true)).toEqual({ row: false, off: "off" });
    cleanup();
    expect(await tabletPage("off", undefined)).toEqual({ row: false, off: "off" });
  });
});

describe("phones do not reserve an audio row", () => {
  it.each(["iphone", "android"] as const)("ignores legacy and inherited settings on %s in both orientations", async (platform) => {
    const device: DeviceInfo = { platform, form: "phone", standalone: true };
    for (const [width, height] of [[390, 844], [844, 390]]) {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
      Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
      for (const value of [undefined, ...islandModes]) {
        setDeck(value, true);
        const profile = deck.value.profile as Profile;
        if (value === undefined) delete profile.deviceLayouts;
        else profile.deviceLayouts![0].form = "phone";
        await render(<RemoteApp link={fakeLink()} pairSecret={null} device={device} />, { strict: false });
        await settle();
        expect(document.querySelector(".app")?.getAttribute("data-island")).toBe("off");
        expect(document.querySelector(".device-island, .device-island-slot, .media-island")).toBeNull();
        expect(profile.deviceLayouts?.[0]?.island).toBe(value);
        cleanup();
      }
    }
  });

  it("uses the actual form even if a different layout was imported", () => {
    expect(deviceIslandOn({ form: "phone", island: "on" }, true)).toBe(false);
    expect(deviceIslandOn({ form: "tablet", island: "on" }, true, "phone")).toBe(false);
    expect(deviceIslandOn({ form: "tablet", island: "on" }, false, "tablet")).toBe(true);
  });
});
