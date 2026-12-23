// The media widget's direct controls (lane L9m, "Das Ding selbst ist der Knopf"): on a phone or tablet whose media card
// uses the direct controls, the cover is play/pause, a swipe over the card changes the title (with real "previous/next"
// buttons beside it) and the title opens a sheet with what the player really offers (timeline, shuffle, repeat, the
// Spotify extras only with Spotify). Without "Bedienen" a tap names the way to it; the preview never sends; a tablet card
// with room keeps the normal player; the PC's panel is unchanged. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
// Spotify's player answers with the track on screen (the heart shows); every other read stays unanswered.
vi.mock("../bridge", async (original) => ({ ...(await original()), call: vi.fn(async (method: string, args?: { part?: string }) =>
  method === "spotify.read" && args?.part === "player"
    ? { connected: true, active: true, playing: true, track: { uri: "spotify:track:demo", name: "Slow Ember" }, liked: false }
    : new Promise(() => undefined)) }));
import type { RemoteTierName } from "../commands";
import { cssRules } from "../test/cssRules";
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteLinkContext } from "../remote/useLink";
import { emptySnapshot } from "../snapshotStore";
import { setSpotifyStatus, useSpotifyConnected } from "../Spotify";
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
const way = "Für dieses Gerät nicht freigegeben – am PC unter Handy & Tablet → „Demo-Pixel“ → Einstellungen → Rechte → Bedienen freigeben.";

/** The media card in a card of `width` × `height` px, on a device with a layout of `form` (or the panel). */
async function card({ role, form = "phone", tier = "control", width = 320, height = 160, controlMode, media = track(), linked = role !== "panel" }:
  { role: HostRole; form?: DeviceLayout["form"]; tier?: RemoteTierName; width?: number; height?: number; controlMode?: DeviceLayout["controlMode"]; media?: Media; linked?: boolean }) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), ...(controlMode ? { controlMode } : {}) }];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, media } as Snapshot });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<RemoteLinkContext.Provider value={linked ? link(tier) : null}>
    <RefusalTextContext.Provider value={role === "panel" ? null : () => way}>
      <div className="app"><div className="grid-stack-item-content"><div className="widget-body"><MediaCard widget={widget} /></div></div></div>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
}
const cardBox = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const cover = () => document.querySelector<HTMLButtonElement>(".media-direct-cover");
const runs = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "media.control").map(([, args]) => args);
const hintText = "Cover tippen · ⋯ für mehr. Tippe auf ⋯ für Lieblingssongs und Bibliothek, aufs Cover zum Abspielen.";
/** The visible way to the sheet beside the title (0.31.1: the title tap alone was not discoverable). */
const moreName = "Mehr: Warteschlange, Lieblingssongs, Bibliothek";
/** The title button's name keeps what it shows: title and artist (fix round 1). */
const titleName = "Slow Ember, Demo Band – Warteschlange und mehr";
const noPlay = "Der Player bietet gerade kein Abspielen oder Pausieren.";
const spotifyRuns = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "spotify.act");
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
    expect(document.querySelector(".media-panel")).not.toBeNull();
    expect(document.querySelector(".media-direct")).toBeNull();
    expect(cover()).toBeNull();
    expect(cardBox().dataset.controlStyle).toBeUndefined();
    expect(document.querySelector(".hint-chip")).toBeNull();
    expect(queryByRole("button", moreName)).toBeNull();
    expect(getByRole("button", "Pause").classList.contains("play-button")).toBe(true);
  });
});

describe("media with the direct controls on a phone", () => {
  it("makes the cover play/pause and flips it at once", async () => {
    await card({ role: "remote" });
    fakeDeck.actions.run.mockImplementation(async () => new Promise(() => undefined));
    expect(cardBox().dataset.controlStyle).toBe("direct");
    expect(document.querySelector(".media-panel")).toBeNull();
    // No separate play button: the cover is it.
    expect(document.querySelector(".play-button")).toBeNull();
    expect(cover()!.getAttribute("aria-label")).toBe("Pause");
    await click(cover()!);
    expect(runs()).toEqual([{ action: "toggle" }]);
    expect(cover()!.getAttribute("aria-label")).toBe("Abspielen");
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
    await click(getByRole("button", titleName));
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
    await click(getByRole("button", titleName));
    expect(queryByRole("button", "Spotify-Bibliothek öffnen", getByRole("dialog", "Slow Ember"))).not.toBeNull();
  });

  // Bug 0.31.1: on a phone the Spotify extras of the sheet (heart, queue, library) did not come when the first read of the
  // account failed (the link was not open yet) or the player's id was only a handle.
  it("finds the connected account by itself on a device (no status handed over), heart and library included", async () => {
    await card({ role: "remote", media: track({ source: "Spotify.exe" }) });
    await click(getByRole("button", titleName));
    const sheet = getByRole("dialog", "Slow Ember");
    expect(queryByRole("button", "Spotify-Bibliothek öffnen", sheet)).not.toBeNull();
    expect(queryByRole("button", "Zu Lieblingssongs hinzufügen", sheet)).not.toBeNull();
  });

  it("asks again when the first read of the account failed, so the sheet gets its Spotify extras later", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { call } = await import("../bridge");
    const answer = vi.mocked(call).getMockImplementation()!;
    vi.mocked(call).mockRejectedValue(new Error("Keine Verbindung"));
    await card({ role: "remote", media: track({ source: "Spotify.exe" }) });
    await click(getByRole("button", titleName));
    expect(queryByRole("button", "Spotify-Bibliothek öffnen", getByRole("dialog", "Slow Ember"))).toBeNull();
    vi.mocked(call).mockImplementation(answer);
    await act(async () => { await vi.advanceTimersByTimeAsync(31_000); });
    expect(queryByRole("button", "Spotify-Bibliothek öffnen", getByRole("dialog", "Slow Ember"))).not.toBeNull();
    vi.useRealTimers();
  });

  it("asks with one shared poll however many Spotify parts are on the device, and the PC's panel never polls", async () => {
    // Review H1 M-3/M-3b: one read per round for the whole device; the panel learns the status from its settings.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { call } = await import("../bridge");
    vi.mocked(call).mockClear();
    const answer = vi.mocked(call).getMockImplementation()!;
    vi.mocked(call).mockRejectedValue(new Error("Keine Verbindung"));
    const reads = () => vi.mocked(call).mock.calls.filter(([method]) => method === "spotify.read").length;
    function Parts() { useSpotifyConnected(); useSpotifyConnected(); useSpotifyConnected(); return null; }
    try {
      asRole("remote");
      fakeDeck.reset({ profile: defaultProfile() });
      await render(<Parts />);
      // One read at the start (StrictMode's remount in the tests starts it once more), then one per round for all three.
      const atStart = reads();
      expect(atStart).toBeLessThanOrEqual(2);
      await act(async () => { await vi.advanceTimersByTimeAsync(31_000); });
      expect(reads() - atStart).toBe(1);
      cleanup();
      vi.mocked(call).mockClear();
      asRole("panel");
      setSpotifyStatus({ connected: false, redirectUri: "", signingIn: false });
      await render(<Parts />);
      await act(async () => { await vi.advanceTimersByTimeAsync(61_000); });
      expect(reads()).toBe(0);
    } finally {
      vi.mocked(call).mockImplementation(answer);
      vi.useRealTimers();
    }
  });

  it("knows Spotify by the app's name when the player's id is only a handle on the device", async () => {
    await card({ role: "remote", media: track({ source: "h-3f9a", appName: "Spotify" }) });
    await click(getByRole("button", titleName));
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

  it("says that nothing plays, in the player's own form, without a button that could not do anything", async () => {
    await card({ role: "remote", media: { available: false } });
    expect(document.querySelector(".media-idle .media-title strong")?.textContent).toBe("Keine Wiedergabe");
    expect(cover()).toBeNull();
    expect(allByRole("button")).toEqual([]);
  });
});

describe("media direct controls, review fix round 1", () => {
  const spotifySheet = async (tier: RemoteTierName, role: HostRole = "remote") => {
    setSpotifyStatus({ connected: true, redirectUri: "", signingIn: false });
    await card({ role, tier, media: track({ source: "Spotify.exe" }) });
    await click(getByRole("button", titleName));
    return getByRole("dialog", "Slow Ember");
  };

  it("checks the right before the Spotify heart and library act, and names the way without it", async () => {
    const sheet = await spotifySheet("view");
    await click(getByRole("button", "Zu Lieblingssongs hinzufügen", sheet));
    await click(getByRole("button", "Spotify-Bibliothek öffnen", sheet));
    expect(spotifyRuns()).toEqual([]);
    expect(queryByRole("dialog", /Spotify/)).toBeNull();
    expect(fakeDeck.actions.toast.mock.calls.map(([text]) => text)).toEqual([way, way]);
  });

  it("lets the Spotify heart act with the right", async () => {
    const sheet = await spotifySheet("control");
    await click(getByRole("button", "Zu Lieblingssongs hinzufügen", sheet));
    expect(spotifyRuns()).toEqual([["spotify.act", { action: "like", uri: "spotify:track:demo" }]]);
  });

  it("never lets the Spotify heart act in the preview", async () => {
    const sheet = await spotifySheet("control", "preview");
    await click(getByRole("button", "Zu Lieblingssongs hinzufügen", sheet));
    expect(spotifyRuns()).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("says why the cover does nothing when the player offers no play/pause", async () => {
    await card({ role: "remote", media: track({ controls: { ...all, play: false } }) });
    const c = cover()!;
    expect(c.disabled).toBe(false);
    expect(c.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(c.getAttribute("aria-describedby") ?? "")?.textContent).toBe(noPlay);
    await click(c);
    expect(runs()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(noPlay);
  });

  it("keeps the artist in the title button's name, also while the hint stands in its line", async () => {
    await card({ role: "remote" });
    expect(document.querySelector(".hint-chip")).not.toBeNull();
    expect(queryByRole("button", titleName)).not.toBeNull();
  });

  it("stays quiet in a preview without a link: no refusal, nothing sent", async () => {
    await card({ role: "preview", linked: false });
    await click(cover()!);
    await swipe(240, 150);
    await click(getByRole("button", "Nächster Titel"));
    expect(runs()).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("shows previous on every card with room for a third button; on the smallest it steps out of sight, not out of reach", async () => {
    await card({ role: "remote", width: 145, height: 102 });
    const previous = getByRole("button", "Vorheriger Titel");
    expect(previous.classList.contains("tucked")).toBe(true);
    await click(previous);
    expect(runs()).toEqual([{ action: "previous" }]);
    // Hidden only while it has no focus (keyboard, screen reader).
    const hidden = cssRules(readFileSync(join(__dirname, "mediaDirect.css"), "utf8")).filter((r) => r.selector.includes(".tucked"));
    expect(hidden.length).toBeGreaterThan(0);
    expect(hidden.every((r) => r.selector.includes(".tucked:not(:focus-visible)"))).toBe(true);
    for (const [width, height] of [[162, 190], [197, 102], [220, 156], [336, 156], [616, 102]]) {
      cleanup();
      await card({ role: "remote", width, height });
      expect(getByRole("button", "Vorheriger Titel").classList.contains("tucked"), `${width} × ${height}`).toBe(false);
    }
  });
});

describe("media direct controls, the visible menu button (0.31.1)", () => {
  it("opens the same sheet from a visible button beside next, and the title tap still works", async () => {
    setSpotifyStatus({ connected: true, redirectUri: "", signingIn: false });
    await card({ role: "remote", media: track({ source: "Spotify.exe" }) });
    const more = getByRole("button", moreName);
    expect(more.getAttribute("aria-haspopup")).toBe("dialog");
    expect(more.closest(".media-device-buttons")).not.toBeNull();
    await click(more);
    const sheet = getByRole("dialog", "Slow Ember");
    expect(queryByRole("button", "Spotify-Bibliothek öffnen", sheet)).not.toBeNull();
    expect(queryByRole("button", "Zu Lieblingssongs hinzufügen", sheet)).not.toBeNull();
    // Opening the sheet sends nothing by itself.
    expect(runs()).toEqual([]);
    await click(getByRole("button", "Schließen", sheet));
    await click(getByRole("button", titleName));
    expect(queryByRole("dialog", "Slow Ember")).not.toBeNull();
  });

  it("keeps every button as high as a finger, and as wide except on the smallest cards; long names end with an ellipsis", () => {
    const rules = cssRules(readFileSync(join(__dirname, "mediaDirect.css"), "utf8"));
    const values = (prop: string, selector = "") => rules.filter((r) => r.selector.includes(selector)).flatMap((r) => r.declarations.filter((d) => d.prop === prop).map((d) => ({ in: r.selector, value: d.value })));
    expect(values("min-height", ".media-device-buttons button").map((d) => d.value)).toEqual(["44px"]);
    const least = (value: string) => Number(/^(?:clamp\()?(\d+)px/.exec(value)?.[1]);
    for (const size of [...values("--button"), ...values("--first")])
      expect(least(size.value), `${size.in} ${size.value}`).toBeGreaterThanOrEqual(size.in.includes('"stack"') ? 40 : 44);
    // Titles break between words; a word longer than the line ends with "…" instead of breaking in its middle.
    expect(values("text-overflow", ".media-device-text :is(strong,small)").map((d) => d.value)).toEqual(["ellipsis"]);
    expect(values("overflow-wrap", ".media-device")).toEqual([]);
  });

  it("makes the length and the title as large to hit as a finger, however small they are drawn", () => {
    const rules = cssRules(readFileSync(join(__dirname, "mediaDirect.css"), "utf8"));
    const value = (selector: string, prop: string) => rules.find((r) => r.selector.endsWith(selector))!.declarations.find((d) => d.prop === prop)!.value.replace(/\s+/g, " ");
    expect(value(".time-toggle::before", "--edge")).toBe("calc(var(--media-pad, 16px) - 2px)");
    expect(value(".time-toggle::before", "inset")).toBe("-14px calc(-1 * var(--edge)) -14px min(-8px, 100% + var(--edge) - 44px)");
    expect(value(".media-direct-title::before", "inset")).toBe("min(-4px, (100% - 44px) / 2) 0");
    // "3:58" is about 22 px wide, "1:02:47" 40; the card's edge is 6 to 16 px and stays clear of the area by 2 px.
    for (const width of [18, 22, 30, 40, 60]) for (const pad of [6, 10, 16]) {
      const right = pad - 2, left = -Math.min(-8, width + right - 44);
      expect(left + width + right, `${width} px, edge ${pad} px`).toBeGreaterThanOrEqual(44);
    }
    // One line of the title and one of the artist: 34 px.
    for (const height of [30, 34, 40, 60]) expect(height - 2 * Math.min(-4, (height - 44) / 2), `${height} px`).toBeGreaterThanOrEqual(44);
  });
});

describe("the media card's parts on a device", () => {
  /** The buttons that show (previous on the smallest cards is out of sight), by row. */
  const rows = () => {
    const shown = (box: string) => [...document.querySelectorAll(`${box} button:not(.tucked)`)].length;
    return { main: shown(".media-device-main"), side: shown(".media-device-side"), split: !!document.querySelector("[data-split]") };
  };
  const sizes: [form: DeviceLayout["form"], width: number, height: number][] = [["phone", 162, 212], ["phone", 220, 156], ["phone", 278, 324], ["phone", 336, 662],
    ["phone", 220, 662], ["phone", 616, 102], ["tablet", 382, 277], ["tablet", 382, 565], ["tablet", 511, 218], ["tablet", 618, 430], ["tablet", 776, 1142]];

  it("tells the cover how many buttons share the row, so both have their room", async () => {
    for (const spotify of [false, true]) for (const [form, width, height] of sizes) {
      cleanup();
      setSpotifyStatus({ connected: spotify, redirectUri: "", signingIn: false });
      await card({ role: "remote", form, width, height, media: track(spotify ? { source: "Spotify.exe" } : {}) });
      const { main, side, split } = rows(), style = document.querySelector<HTMLElement>(".media-device")!.style;
      expect(`${width} × ${height}: ${style.getPropertyValue("--count")}`).toBe(`${width} × ${height}: ${split ? side : main + side}`);
      expect(Number(style.getPropertyValue("--word"))).toBeGreaterThan(1);
      // (Of two rows the first one's too.)
      if (split) expect(`${width} × ${height}: ${style.getPropertyValue("--main")}`).toBe(`${width} × ${height}: ${main}`);
    }
  });

  it("lets a file name's line end after its underscores and keeps its text", async () => {
    const title = "Mitschnitt_2026-05-17_Probe.flac";
    await card({ role: "remote", media: track({ title }) });
    const shown = document.querySelector(".media-direct-title strong")!;
    expect(shown.textContent).toBe(title);
    expect(shown.querySelectorAll("wbr").length).toBe(2);
  });

  it("shows the timeline, shuffle and repeat only for a player that has them", async () => {
    await card({ role: "remote", width: 336, height: 662 });
    expect(document.querySelector(".media-device-time")).not.toBeNull();
    for (const name of ["Shuffle umschalten", "Wiederholung umschalten"]) expect(queryByRole("button", name)).not.toBeNull();
    cleanup();
    // A radio station: no length, no order.
    await card({ role: "remote", width: 336, height: 662, media: track({ duration: 0, controls: { ...all, seek: false, shuffle: false, repeat: false } }) });
    expect(document.querySelector(".media-device-time")).toBeNull();
    for (const name of ["Shuffle umschalten", "Wiederholung umschalten"]) expect(queryByRole("button", name)).toBeNull();
    // One button more is no row of its own.
    expect(rows()).toEqual({ main: 2, side: 1, split: false });
  });

  it("seeks on the timeline without changing the title", async () => {
    await card({ role: "remote", width: 336, height: 662 });
    const slider = document.querySelector<HTMLElement>('.media-device-time input[type="range"]')!;
    expect(slider.getAttribute("aria-label")).toBe("Wiedergabeposition");
    await swipe(240, 150, slider);
    expect(runs().filter((args) => (args as { action?: string }).action !== "seek")).toEqual([]);
  });

  it("leaves „⋯“ out only where the card shows everything the sheet has", async () => {
    const more = async (width: number, height: number, spotify: boolean) => {
      cleanup();
      setSpotifyStatus({ connected: spotify, redirectUri: "", signingIn: false });
      await card({ role: "remote", form: "tablet", width, height, media: track(spotify ? { source: "Spotify.exe" } : {}) });
      const button = queryByRole("button", moreName);
      if (!button) for (const name of ["Shuffle umschalten", "Wiederholung umschalten", ...(spotify ? ["Zu Lieblingssongs hinzufügen", "Spotify-Bibliothek öffnen"] : [])])
        expect(queryByRole("button", name), `${width} × ${height} ${name}`).not.toBeNull();
      return !!button;
    };
    expect(await more(511, 218, false)).toBe(true);
    expect(await more(828, 530, false)).toBe(false);
    expect(await more(511, 218, true)).toBe(true);
    expect(await more(828, 530, true)).toBe(false);
  });
});

describe("media with the normal controls on a device", () => {
  it("keeps a tablet card with room as on the PC (automatic), and follows „Direkt“", async () => {
    await card({ role: "remote", form: "tablet", width: 400, height: 240 });
    expect(cardBox().dataset.controlStyle).toBe("normal");
    // The same player as with the direct controls, with a play button; its cover is a picture.
    expect(document.querySelector(".media-device:not(.media-direct)")).not.toBeNull();
    expect(cover()).toBeNull();
    fakeDeck.actions.run.mockImplementation(async () => true);
    await click(getByRole("button", "Pause"));
    expect(runs()).toEqual([{ action: "toggle" }]);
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
