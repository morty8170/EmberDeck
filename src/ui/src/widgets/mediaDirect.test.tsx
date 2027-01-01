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
import type { DeviceLayout, Media, Snapshot, Widget, WidgetConfig } from "../types";
import { call } from "../bridge";
import { forgetMusicApps } from "../musicApps";
import { forgetPlace } from "../useSeek";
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
async function card({ role, form = "phone", tier = "control", width = 320, height = 160, controlMode, media = track(), linked = role !== "panel", config = {}, apps = [], onOpen }:
  { role: HostRole; form?: DeviceLayout["form"]; tier?: RemoteTierName; width?: number; height?: number; controlMode?: DeviceLayout["controlMode"]; media?: Media; linked?: boolean; config?: WidgetConfig; apps?: object[]; onOpen?: () => void }) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), ...(controlMode ? { controlMode } : {}) }];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, media } as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps" ? apps : method === "media.control" ? true : undefined);
  // The card has the size asked for, the player in its sheet that of a phone's sheet.
  const inSheet = (of: HTMLElement) => !!of.closest(".mp");
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return inSheet(this) ? 366 : width; });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) { return inSheet(this) ? 700 : height; });
  await render(<RemoteLinkContext.Provider value={linked ? link(tier) : null}>
    <RefusalTextContext.Provider value={role === "panel" ? null : () => way}>
      <div className="app"><div className="grid-stack-item-content"><div className="widget-body"><MediaCard widget={{ ...widget, config }} onOpen={onOpen} /></div></div></div>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
}
const cardBox = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const cover = () => document.querySelector<HTMLButtonElement>(".media-direct-cover");
/** What was sent to the player; each command names the one that is shown. */
const runs = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "media.control").map(([, args]) => { const { source, ...rest } = args as { source?: string }; expect(source).toBe("Demo.Player"); return rest; });
const hintText = "Cover tippen · ⋯ für mehr. Tippe auf ⋯ für andere Player und Musik-Apps, aufs Cover zum Abspielen.";
/** The visible way to the sheet beside the title (0.31.1: the title tap alone was not discoverable). */
const moreName = "Mehr: Player wechseln, Musik-Apps öffnen";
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

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); forgetMusicApps(); forgetPlace(); setSpotifyStatus(null); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); setSpotifyStatus(null); });

describe("media on the PC's panel", () => {
  it("is the panel's own player, nothing measured, marked or hinted; „⋯“ opens its window", async () => {
    const open = vi.fn();
    await card({ role: "panel", onOpen: open });
    expect(document.querySelector(".media-panel")).not.toBeNull();
    expect(document.querySelector(".media-direct")).toBeNull();
    expect(cover()).toBeNull();
    expect(cardBox().dataset.controlStyle).toBeUndefined();
    expect(document.querySelector(".hint-chip")).toBeNull();
    await click(getByRole("button", moreName));
    expect(open).toHaveBeenCalledOnce();
    expect(queryByRole("dialog")).toBeNull();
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
    const sheet = getByRole("dialog", "Mediensteuerung");
    expect(sheet.textContent).toContain("Demo Band");
    // The record of the view „Medien“, whose ring is the timeline.
    expect(queryByRole("slider", "Position im Titel", sheet)).not.toBeNull();
    expect(getByRole("button", "Pause", sheet).className).toBe("disc-cover");
    expect(queryByRole("button", "Wiederholung umschalten", sheet)).not.toBeNull();
    expect(queryByRole("button", "Shuffle umschalten", sheet)).toBeNull();
    // No Spotify: no heart, no library, no queue.
    expect(queryByRole("button", "Spotify-Bibliothek öffnen", sheet)).toBeNull();
    await click(getByRole("button", "Wiederholung umschalten", sheet));
    expect(runs()).toEqual([{ action: "repeat" }]);
    // Opening the sheet sends nothing by itself and plays nothing.
    await click(getByRole("button", "Schließen", sheet));
    expect(queryByRole("dialog", "Mediensteuerung")).toBeNull();
    expect(runs()).toEqual([{ action: "repeat" }]);
  });

  it("offers the Spotify library (queue, devices) in the sheet while Spotify plays with a connected account", async () => {
    setSpotifyStatus({ connected: true, redirectUri: "", signingIn: false });
    await card({ role: "remote", media: track({ source: "Spotify.exe" }) });
    await click(getByRole("button", titleName));
    expect(queryByRole("button", "Spotify-Bibliothek öffnen", getByRole("dialog", "Mediensteuerung"))).not.toBeNull();
  });

  // Bug 0.31.1: on a phone the Spotify extras of the sheet (heart, queue, library) did not come when the first read of the
  // account failed (the link was not open yet) or the player's id was only a handle.
  it("finds the connected account by itself on a device (no status handed over), heart and library included", async () => {
    await card({ role: "remote", media: track({ source: "Spotify.exe" }) });
    await click(getByRole("button", titleName));
    const sheet = getByRole("dialog", "Mediensteuerung");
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
    expect(queryByRole("button", "Spotify-Bibliothek öffnen", getByRole("dialog", "Mediensteuerung"))).toBeNull();
    vi.mocked(call).mockImplementation(answer);
    await act(async () => { await vi.advanceTimersByTimeAsync(31_000); });
    expect(queryByRole("button", "Spotify-Bibliothek öffnen", getByRole("dialog", "Mediensteuerung"))).not.toBeNull();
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
    expect(queryByRole("button", "Spotify-Bibliothek öffnen", getByRole("dialog", "Mediensteuerung"))).not.toBeNull();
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
    return getByRole("dialog", "Mediensteuerung");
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
    const sheet = getByRole("dialog", "Mediensteuerung");
    expect(queryByRole("button", "Spotify-Bibliothek öffnen", sheet)).not.toBeNull();
    expect(queryByRole("button", "Zu Lieblingssongs hinzufügen", sheet)).not.toBeNull();
    // Opening the sheet sends nothing by itself.
    expect(runs()).toEqual([]);
    await click(getByRole("button", "Schließen", sheet));
    await click(getByRole("button", titleName));
    expect(queryByRole("dialog", "Mediensteuerung")).not.toBeNull();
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

  // (That the boxes have this size in the browser: showcase/discord.showcase.ts.)
  // It never leaves the card: one that did would count as cut, and the phone would draw the whole card smaller (remote/fitLevel.ts controlCut).
  it("gives the title a box of its own, 48 px high where the card's edge has room for it, and takes no room for it", () => {
    const rules = cssRules(readFileSync(join(__dirname, "mediaDirect.css"), "utf8"));
    const of = (selector: string) => Object.fromEntries(rules.filter((r) => r.selector.replaceAll("( > ", "(> ") === `.app .media-device ${selector}`).flatMap((r) => r.declarations.map((d) => [d.prop, d.value.replace(/\s+/g, " ")])));
    expect(of(".media-direct-title")).toMatchObject({ "--high": "calc(1.2 * var(--title))", "--more": "min(var(--media-pad, 16px), max(4px, (48px - var(--high)) / 2))", "padding": "var(--more) 0", "margin-block": "calc(-1 * var(--more))" });
    expect(of(".media-direct-title:has(> small:not(:empty))")).toEqual({ "--high": "calc(1.2 * var(--title) + 1px + 1.28 * max(12px, .76 * var(--title)))" });
    // The hint stands right below the title: then the box grows upwards only, and not at all where the cover stands there, whose own tap plays.
    const hinted = (form: string) => Object.fromEntries(rules.filter((r) => r.selector.replaceAll("( > ", "(> ") === `.app .media-device${form} .media-direct-text:has(> .hint-chip) > .media-direct-title`).flatMap((r) => r.declarations.map((d) => [d.prop, d.value])));
    expect(hinted("")).toEqual({ "--high": "calc(1.2 * var(--title))", "--more": "0px", "position": "relative" });
    expect(hinted(':not([data-form="tall"],[data-form="stack"])')).toEqual({ "--more": "clamp(0px, 48px - var(--high), var(--media-pad, 16px))", "padding-bottom": "0", "margin-bottom": "0" });
  });

  it("has its buttons on a tablet's narrower card, too, when there is height for them below the cover; a phone's cover stays the play key", async () => {
    const play = () => !!document.querySelector(".play-button");
    for (const [form, width, height, buttons] of [["tablet", 260, 200, true], ["tablet", 260, 120, false], ["tablet", 220, 200, false], ["tablet", 300, 100, true], ["phone", 260, 200, false], ["phone", 366, 300, false]] as const) {
      await card({ role: "remote", form, width, height });
      expect([play(), !!cover()], `${form} ${width}x${height}`).toEqual([buttons, !buttons]);
      cleanup();
    }
  });

  it("makes the length as large to hit as a finger, however small it is drawn", () => {
    const rules = cssRules(readFileSync(join(__dirname, "mediaDirect.css"), "utf8"));
    const value = (selector: string, prop: string) => rules.find((r) => r.selector.endsWith(selector))!.declarations.find((d) => d.prop === prop)!.value.replace(/\s+/g, " ");
    expect(value(".time-toggle::before", "--edge")).toBe("calc(var(--media-pad, 16px) - 2px)");
    expect(value(".time-toggle::before", "inset")).toBe("-14px calc(-1 * var(--edge)) -14px min(-8px, 100% + var(--edge) - 44px)");
    // "3:58" is about 22 px wide, "1:02:47" 40; the card's edge is 6 to 16 px and stays clear of the area by 2 px.
    for (const width of [18, 22, 30, 40, 60]) for (const pad of [6, 10, 16]) {
      const right = pad - 2, left = -Math.min(-8, width + right - 44);
      expect(left + width + right, `${width} px, edge ${pad} px`).toBeGreaterThanOrEqual(44);
    }
    // Where it stands beside the line, its own box is that large.
    const box = Object.fromEntries(rules.filter((r) => r.selector.endsWith(".time-toggle") && r.declarations.some((d) => d.prop === "height")).flatMap((r) => r.declarations.map((d) => [d.prop, d.value])));
    expect(box).toMatchObject({ "min-width": "48px", "height": "48px" });
  });
});

type Sizes = [form: DeviceLayout["form"], width: number, height: number][];
describe("the media card's parts on a device", () => {
  /** The buttons that show (previous on the smallest cards is out of sight), by row. */
  const rows = () => {
    const shown = (box: string) => [...document.querySelectorAll(`${box} button:not(.tucked)`)].length;
    return { main: shown(".media-device-main"), side: shown(".media-device-side"), split: !!document.querySelector("[data-split]") };
  };
  const sizes: Sizes = [["phone", 162, 212], ["phone", 220, 156], ["phone", 278, 324], ["phone", 336, 662],
    ["phone", 220, 662], ["phone", 616, 102], ["tablet", 382, 277], ["tablet", 382, 565], ["tablet", 511, 218], ["tablet", 618, 430], ["tablet", 776, 1142]];

  it("tells the cover how many buttons share the row, so both have their room", async () => {
    for (const mediaSkip of [false, true]) for (const spotify of [false, true]) for (const [form, width, height] of sizes) {
      cleanup();
      setSpotifyStatus({ connected: spotify, redirectUri: "", signingIn: false });
      await card({ role: "remote", form, width, height, media: track(spotify ? { source: "Spotify.exe" } : {}), config: { mediaSkip } });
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

  it("seeks on the timeline without changing the title, on a small card and on a tall one; beside it a swipe still does", async () => {
    const others = () => runs().filter((args) => (args as { action?: string }).action !== "seek");
    for (const height of [200, 662]) {
      await card({ role: "remote", width: 336, height });
      // (The music around the cover is no timeline.)
      expect(queryByRole("slider", "Position im Titel")).toBeNull();
      const line = document.querySelector<HTMLElement>('.media-device-time input[type="range"]')!;
      expect(line.getAttribute("aria-label")).toBe("Wiedergabeposition");
      await swipe(240, 150, line);
      expect(others()).toEqual([]);
      await swipe(240, 150);
      expect(others()).toEqual([{ action: "next" }]);
      cleanup();
    }
  });

  it("has „⋯“ on every card: only its sheet changes over to another player and opens a music app", async () => {
    for (const spotify of [false, true]) for (const [form, width, height] of [...sizes, ["phone", 145, 102], ["tablet", 828, 530]] as typeof sizes) {
      cleanup();
      setSpotifyStatus({ connected: spotify, redirectUri: "", signingIn: false });
      await card({ role: "remote", form, width, height, media: track(spotify ? { source: "Spotify.exe" } : {}) });
      expect(queryByRole("button", moreName), `${width} × ${height}`).not.toBeNull();
    }
  });
});

describe("other players and music apps in the sheet", () => {
  const apps = [["spotify", "Spotify"], ["sample-radio", "Sample Radio"], ["podcast-box", "Podcast Box"]].map(([id, name]) => ({ id, name, icon: null, running: false }));
  const two = track({ source: "Demo.Browser", sessions: ["Demo.Browser", "Spotify.exe"], sessionNames: ["", "Spotify"] });
  const sheet = async (over: Partial<Parameters<typeof card>[0]> = {}) => { await card({ role: "remote", tier: "launch", media: two, apps, ...over }); await click(getByRole("button", moreName)); return getByRole("dialog", "Mediensteuerung"); };
  const sources = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "media.source").map(([, args]) => args);
  const launched = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "media.launch").map(([, args]) => args);
  /** The apps stand in a sheet of their own, which „Apps“ in the head opens. */
  const more = async (over: Partial<Parameters<typeof card>[0]> = {}) => { const first = await sheet(over), key = queryByRole("button", "Player und Apps", first); if (!key) return null; await click(key); return getByRole("dialog", "Player und Apps"); };
  const opens = (scope: ParentNode) => allByRole("button", scope).map((b) => b.getAttribute("aria-label")).filter((name) => /öffnen$/.test(name ?? "") && !/^Spotify-Bibliothek/.test(name ?? ""));
  beforeEach(() => { vi.mocked(call).mockClear(); });

  it("changes over to another player, and back to Windows' choice", async () => {
    const players = getByRole("group", "Wiedergabequelle", await sheet());
    expect(allByRole("button", players).map((b) => `${b.textContent} ${b.getAttribute("aria-pressed")}`)).toEqual(["Browser true", "Spotify false"]);
    await click(getByRole("button", "Spotify", players));
    expect(sources()).toEqual([{ source: "Spotify.exe" }]);
    cleanup();
    await click(getByRole("button", "Automatisch", await sheet({ media: { ...two, chosen: true } })));
    expect(sources()).toEqual([{ source: null }]);
    cleanup();
    // One player alone: nothing to choose, only its name.
    expect(queryByRole("group", "Wiedergabequelle", await sheet({ media: track() }))).toBeNull();
  });

  it("keeps Spotify's library behind the right too where it stands among the apps", async () => {
    setSpotifyStatus({ connected: true, redirectUri: "", signingIn: false });
    await click(getByRole("button", "Spotify-Bibliothek öffnen", (await more({ tier: "view" }))!));
    expect([!!document.querySelector(".sp-now, .sp-tabs"), fakeDeck.actions.toast.mock.calls]).toEqual([false, [[way]]]);
    cleanup();
    // The preview shows it, and nothing in it sends.
    const answer = fakeDeck.actions.run.getMockImplementation();
    const shown = (await more({ role: "preview" }))!;
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "spotify.read" ? { connected: true, active: true, playing: true, track: { uri: "spotify:track:demo", name: "Slow Ember" }, liked: false } : undefined);
    await click(getByRole("button", "Spotify-Bibliothek öffnen", shown));
    await click(getByRole("button", "Zu Lieblingssongs hinzufügen", getByRole("dialog", "Spotify")));
    expect([spotifyRuns(), fakeDeck.actions.toast.mock.calls]).toEqual([[], []]);
    if (answer) fakeDeck.actions.run.mockImplementation(answer);
  });

  it("opens a music app on the PC: not one that plays already, nor one taken off the card", async () => {
    const all = (await more())!;
    expect(opens(all)).toEqual(["Sample Radio öffnen", "Podcast Box öffnen"]);
    expect(all.textContent).toContain("Welche Apps hier stehen, wählst du am PC.");
    await click(getByRole("button", "Podcast Box öffnen", all));
    expect(launched()).toEqual([{ id: "podcast-box" }]);
    cleanup();
    expect(opens((await more({ config: { musicAppsHidden: ["sample-radio"] } }))!)).toEqual(["Podcast Box öffnen"]);
    cleanup();
    // Neither another app nor another player, nor an account with a library: no button that would open an empty sheet.
    const answer = vi.mocked(call).getMockImplementation()!;
    vi.mocked(call).mockImplementation(() => new Promise(() => undefined));
    setSpotifyStatus(null);
    expect(await more({ apps: [], media: track() })).toBeNull();
    vi.mocked(call).mockImplementation(answer);
  });

  it("names the way to the right instead of sending: „Programme starten“ for an app, „Bedienen“ for the player", async () => {
    await click(getByRole("button", "Sample Radio öffnen", (await more({ tier: "control" }))!));
    expect([launched(), fakeDeck.actions.toast.mock.calls]).toEqual([[], [[way]]]);
    cleanup();
    await click(getByRole("button", "Spotify", getByRole("group", "Wiedergabequelle", await sheet({ tier: "view" }))));
    expect([sources(), fakeDeck.actions.toast.mock.calls]).toEqual([[], [[way]]]);
  });

  it("never sends from the preview", async () => {
    const shown = await sheet({ role: "preview" });
    await click(getByRole("button", "Spotify", getByRole("group", "Wiedergabequelle", shown)));
    await click(getByRole("button", "5 Sekunden vor", shown));
    await click(getByRole("button", "Player und Apps", shown));
    await click(getByRole("button", "Sample Radio öffnen", getByRole("dialog", "Player und Apps")));
    expect([sources(), launched(), runs(), fakeDeck.actions.toast.mock.calls]).toEqual([[], [], [], []]);
  });
});

describe("a title without an artist on a device", () => {
  it.each([[{ source: "hAbCdEfGhIjKlMnOp" }, "Anderer Player"], [{ source: "hAbCdEfGhIjKlMnOp", appName: "iTunes" }, "iTunes"], [{ source: "Chrome" }, "Browser"]])("names the player instead of its id: %o", async (over, name) => {
    for (const buttons of [false, true]) {
      cleanup();
      await card({ role: "remote", width: 336, height: 200, controlMode: buttons ? "buttons" : "direct", media: track({ artist: "", ...over }) });
      // (The one-time hint stands in this line first.)
      if (buttons) expect(document.querySelector(".media-device-text small")?.textContent).toBe(name);
      expect(document.querySelector(".media-device")!.outerHTML).not.toContain("hAbCdEfGhIjKlMnOp");
      if (!buttons) expect(queryByRole("button", `Slow Ember, ${name} – Warteschlange und mehr`)).not.toBeNull();
    }
  });
});

describe("the rows of buttons in the sheet", () => {
  const rows = async (controls: Partial<Media["controls"]>) => {
    cleanup();
    await card({ role: "remote", media: track({ controls: { ...all, ...controls } }) });
    await click(getByRole("button", moreName));
    return [".mp-keys", ".mp-record"].map((row) => allByRole("button", document.querySelector(row)!).map((b) => b.getAttribute("aria-label")));
  };
  const [shuffle, repeat, back, on] = ["Shuffle umschalten", "Wiederholung umschalten", "5 Sekunden zurück", "5 Sekunden vor"];

  it("keep play in the middle and what jumps around it; the sleep timer, shuffle and repeat stand in the corners of the record, only what the player offers", async () => {
    expect(await rows({})).toEqual([["Vorheriger Titel", back, "Pause", on, "Nächster Titel"], ["Pause", "Sleep-Timer", shuffle, repeat]]);
    expect(await rows({ shuffle: false, repeat: false })).toEqual([["Vorheriger Titel", back, "Pause", on, "Nächster Titel"], ["Pause", "Sleep-Timer"]]);
    expect(await rows({ seek: false })).toEqual([["Vorheriger Titel", "Pause", "Nächster Titel"], ["Pause", "Sleep-Timer", shuffle, repeat]]);
  });
});

describe("5 seconds back and forward on a device", () => {
  const skips = (scope?: ParentNode) => allByRole("button", scope).map((b) => b.getAttribute("aria-label")).filter((name) => /5 Sekunden/.test(name ?? ""));
  const positions = () => runs().map((args) => (args as { position?: number }).position).map((at) => Math.round(at ?? -1));

  it("are on the card only where they are switched on and it has room, and always in the sheet", async () => {
    for (const [config, width, shown] of [[{}, 336, 0], [{ mediaSkip: true }, 336, 2], [{ mediaSkip: true }, 170, 0]] as const) {
      cleanup();
      await card({ role: "remote", width, height: 160, config });
      expect(skips(document.querySelector(".media-device")!).length, `${JSON.stringify(config)} ${width}`).toBe(shown);
      await click(getByRole("button", moreName));
      expect(skips(getByRole("dialog", "Mediensteuerung"))).toEqual(["5 Sekunden zurück", "5 Sekunden vor"]);
    }
    cleanup();
    await card({ role: "remote", width: 336, height: 160, config: { mediaSkip: true }, media: track({ controls: { ...all, seek: false } }) });
    await click(getByRole("button", moreName));
    expect(skips()).toEqual([]);
  });

  it("add up on the card and go on in the sheet from there", async () => {
    await card({ role: "remote", width: 336, height: 160, config: { mediaSkip: true }, media: track({ playing: false }) });
    await click(getByRole("button", "5 Sekunden vor"));
    await click(getByRole("button", "5 Sekunden vor"));
    await click(getByRole("button", moreName));
    await click(getByRole("button", "5 Sekunden zurück", getByRole("dialog", "Mediensteuerung")));
    expect(positions()).toEqual([35, 40, 35]);
  });

  it("name the way to „Bedienen“ while the device only views", async () => {
    await card({ role: "remote", tier: "view", width: 336, height: 160, config: { mediaSkip: true } });
    await click(getByRole("button", "5 Sekunden vor"));
    expect([runs(), fakeDeck.actions.toast.mock.calls]).toEqual([[], [[way]]]);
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
