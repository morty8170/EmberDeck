// The media widget's direct controls (lane L9m, "Das Ding selbst ist der Knopf"): on a phone or tablet whose media card
// uses the direct controls, the cover is play/pause, a swipe over the card changes the title (with real "previous/next"
// buttons beside it) and the title opens a sheet with what the player really offers (timeline, shuffle, repeat, the
// Spotify extras only with Spotify). Without "Bedienen" a tap names the way to it; the preview never sends; a tablet card
// with room keeps the normal player; the PC's panel is unchanged. Invented data.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import type { RemoteTierName } from "../commands";
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteLinkContext } from "../remote/useLink";
import { emptySnapshot } from "../snapshotStore";
import { setSpotifyStatus } from "../Spotify";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DeviceLayout, Media, Snapshot, Widget } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { forgetHintsForTests } from "./direct/OnceHint";
import { MediaCard } from "./Media";

const all = { play: true, next: true, previous: true, seek: true, shuffle: true, repeat: true };
const track = (over: Partial<Media> = {}): Media => ({ available: true, source: "Demo.Player", title: "Slow Ember", artist: "Demo Band", album: "Night Desk",
  playing: true, position: 30, positionAt: Date.now(), duration: 200, controls: all, shuffle: false, repeat: "None", ...over });
const widget: Widget = { id: "w-media", kind: "media", x: 0, y: 0, w: 6, h: 3, config: {} };
const link = (tier: RemoteTierName): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["media"], secure: false,
    tier, name: "Demo-Pixel", discordControl: false, lastConnected: null, everOpen: true, identify: null } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};
const way = "Für dieses Gerät nicht freigegeben – am PC unter Geräte & Layouts → „Demo-Pixel“ → Rechte → Bedienen freigeben.";

/** The media card in a card of `width` × `height` px, on a device with a layout of `form` (or the panel). */
async function card({ role, form = "phone", tier = "control", width = 320, height = 160, controlMode, media = track() }:
  { role: HostRole; form?: DeviceLayout["form"]; tier?: RemoteTierName; width?: number; height?: number; controlMode?: DeviceLayout["controlMode"]; media?: Media }) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), ...(controlMode ? { controlMode } : {}) }];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, media } as Snapshot });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<RemoteLinkContext.Provider value={role === "panel" ? null : link(tier)}>
    <RefusalTextContext.Provider value={role === "panel" ? null : () => way}>
      <div className="app"><div className="grid-stack-item-content"><div className="widget-body"><MediaCard widget={widget} /></div></div></div>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
}
const cardBox = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const cover = () => document.querySelector<HTMLButtonElement>(".media-direct-cover");
const runs = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "media.control").map(([, args]) => args);
const hintText = "Tippe aufs Cover für Play/Pause, wische zum Titelwechsel.";
/** A finger moving sideways over the card's surface from x0 to x1. */
async function swipe(x0: number, x1: number, on: Element = document.querySelector(".media-direct")!) {
  const at = (type: string, x: number) => act(async () => {
    on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 60, pointerId: 3, isPrimary: true, pointerType: "touch", button: 0 }));
  });
  await at("pointerdown", x0);
  await at("pointermove", x0 + (x1 - x0) / 2);
  await at("pointermove", x1);
  await at("pointerup", x1);
  await act(async () => { on.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
}

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); setSpotifyStatus(null); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); setSpotifyStatus(null); });

describe("media on the PC's panel", () => {
  it("is unchanged: the normal player, nothing measured, marked or hinted", async () => {
    await card({ role: "panel" });
    expect(document.querySelector(".media-player-small")).not.toBeNull();
    expect(document.querySelector(".media-direct")).toBeNull();
    expect(cover()).toBeNull();
    expect(cardBox().dataset.controlStyle).toBeUndefined();
    expect(document.querySelector(".hint-chip")).toBeNull();
    expect(getByRole("button", "Pause").classList.contains("play-button")).toBe(true);
  });
});

describe("media with the direct controls on a phone", () => {
  it("makes the cover play/pause and flips it at once", async () => {
    await card({ role: "remote" });
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    expect(cardBox().dataset.controlStyle).toBe("direct");
    expect(document.querySelector(".media-player-small")).toBeNull();
    // No separate play button: the cover is it.
    expect(document.querySelector(".play-button")).toBeNull();
    expect(cover()!.getAttribute("aria-label")).toBe("Pause");
    await click(cover()!);
    expect(runs()).toEqual([{ action: "toggle" }]);
    expect(cover()!.getAttribute("aria-label")).toBe("Wiedergabe");
  });

  it("changes the title with a swipe over the card, also when it starts on the cover, and never plays then", async () => {
    await card({ role: "remote" });
    await swipe(240, 150);
    expect(runs()).toEqual([{ action: "next" }]);
    await swipe(100, 200, cover()!);
    expect(runs()).toEqual([{ action: "next" }, { action: "previous" }]);
  });

  it("keeps real previous/next buttons for the swipe (keyboard, screen reader)", async () => {
    await card({ role: "remote" });
    await click(getByRole("button", "Vorheriger Titel"));
    await click(getByRole("button", "Nächster Titel"));
    expect(runs()).toEqual([{ action: "previous" }, { action: "next" }]);
    expect(document.querySelector(".media-direct")!.hasAttribute("data-direct-sideways")).toBe(true);
  });

  it("sends nothing the player does not offer", async () => {
    await card({ role: "remote", media: track({ controls: { ...all, next: false, previous: false } }) });
    await swipe(240, 150);
    await swipe(100, 200);
    expect(runs()).toEqual([]);
    expect((getByRole("button", "Nächster Titel") as HTMLButtonElement).disabled).toBe(true);
  });

  it("opens a sheet from the title with only what the player offers", async () => {
    await card({ role: "remote", media: track({ controls: { ...all, shuffle: false } }) });
    await click(getByRole("button", "Slow Ember – Warteschlange und mehr"));
    const sheet = getByRole("dialog", "Slow Ember");
    expect(sheet.textContent).toContain("Demo Band");
    expect(sheet.textContent).toContain("Night Desk");
    // The timeline goes sideways (values in a sheet never go up and down: the sheet scrolls).
    expect(sheet.querySelector('input[type="range"][aria-label="Wiedergabeposition"]')).not.toBeNull();
    expect(queryByRole("button", "Wiederholung umschalten", sheet)).not.toBeNull();
    expect(queryByRole("button", "Shuffle umschalten", sheet)).toBeNull();
    // No Spotify: no heart, no library, no queue.
    expect(queryByRole("button", "Spotify-Bibliothek öffnen", sheet)).toBeNull();
    await click(getByRole("button", "Wiederholung umschalten", sheet));
    expect(runs()).toEqual([{ action: "repeat" }]);
    // Opening the sheet sends nothing by itself and plays nothing.
    await click(getByRole("button", "Schließen", sheet));
    expect(queryByRole("dialog", "Slow Ember")).toBeNull();
    expect(runs()).toEqual([{ action: "repeat" }]);
  });

  it("offers the Spotify library (queue, devices) in the sheet while Spotify plays with a connected account", async () => {
    setSpotifyStatus({ connected: true, redirectUri: "", signingIn: false });
    await card({ role: "remote", media: track({ source: "Spotify.exe" }) });
    await click(getByRole("button", "Slow Ember – Warteschlange und mehr"));
    expect(queryByRole("button", "Spotify-Bibliothek öffnen", getByRole("dialog", "Slow Ember"))).not.toBeNull();
  });

  it("names the way to „Bedienen“ instead of sending while the device only views", async () => {
    await card({ role: "remote", tier: "view" });
    await click(cover()!);
    await swipe(240, 150);
    await click(getByRole("button", "Nächster Titel"));
    expect(runs()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
    expect(document.querySelector(".hint-chip")).toBeNull();
  });

  it("says it once in the artist line, until the cover is tapped", async () => {
    await card({ role: "remote" });
    fakeDeck.actions.run.mockImplementation(async () => true);
    const chip = getByRole("button", hintText);
    expect(chip.closest(".media-direct-text")).not.toBeNull();
    expect(chip.closest(".media-direct-cover")).toBeNull();
    expect(document.querySelector(".media-direct-artist")).toBeNull();
    await click(cover()!);
    expect(queryByRole("button", hintText)).toBeNull();
    expect(document.querySelector(".media-direct-artist")?.textContent).toBe("Demo Band");
    cleanup();
    await card({ role: "remote" });
    expect(document.querySelector(".hint-chip")).toBeNull();
  });

  it("shows it in the device centre's preview but never sends", async () => {
    await card({ role: "preview" });
    expect(cover()).not.toBeNull();
    await click(cover()!);
    await swipe(240, 150);
    expect(runs()).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("keeps the calm card while nothing plays", async () => {
    await card({ role: "remote", media: { available: false } });
    expect(document.querySelector(".media-rest")).not.toBeNull();
    expect(cover()).toBeNull();
  });
});

describe("media with the normal controls on a device", () => {
  it("keeps a tablet card with room as on the PC (automatic), and follows „Direkt“", async () => {
    await card({ role: "remote", form: "tablet", width: 400, height: 240 });
    expect(cardBox().dataset.controlStyle).toBe("normal");
    expect(cover()).toBeNull();
    expect(document.querySelector(".media-player-small")).not.toBeNull();
    cleanup();
    await card({ role: "remote", form: "tablet", width: 400, height: 240, controlMode: "direct" });
    expect(cover()).not.toBeNull();
  });

  it("switches a too small tablet card to the direct controls (the safety net)", async () => {
    await card({ role: "remote", form: "tablet", width: 220, height: 120 });
    expect(cover()).not.toBeNull();
    expect(allByRole("button").some((b) => b.classList.contains("play-button"))).toBe(false);
  });
});
