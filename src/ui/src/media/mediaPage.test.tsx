// The media page and window (MediaPage.tsx, Stage.tsx, MediaRoom.tsx) on the PC: only what the player offers, a video as a wide picture
// with a plain timeline, the soft cover behind it only where it is wanted and there is one, and the other open players' titles.
// Invented data.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
const answers = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../bridge", async (original) => ({ ...(await original<object>()), call: vi.fn(async (method: string) => answers.value[method]) }));
const covers = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../coverSample", async (original) => ({ ...(await original<object>()), useCover: (src: string | null | undefined) => (src ? covers.value[src] ?? { state: "reading" } : { state: "none" }) }));
import { call } from "../bridge";
import { SIDE } from "../coverSample";
import { forgetMusicApps } from "../musicApps";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { setSpotifyStatus } from "../Spotify";
import { allByRole, cleanup, click, getByRole, key, nameOf, queryByRole, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Media, Profile, Snapshot } from "../types";
import { forgetPlace } from "../useSeek";
import { MediaPage } from "./MediaPage";
import { CoverRoom } from "./MediaRoom";
import { PLAYERS_EVERY } from "./useOpenPlayers";

const pixels = (r: number, g: number, b: number) => { const data = new Uint8ClampedArray(SIDE * SIDE * 4); for (let i = 0; i < data.length; i += 4) data.set([r, g, b, 255], i); return data; };
const everything = { play: true, next: true, previous: true, seek: true, shuffle: true, repeat: true };
const track: Media = { available: true, source: "Demo.Player", title: "Slow Ember", artist: "Demo Band", cover: "warm", playing: true, position: 30, positionAt: 0, duration: 200, controls: everything };
const speaker = { id: "out-1", name: "Speakers (Demo Audio)", flow: "Render", active: true, volume: .6, mute: false };
function deck(media: Media | undefined, { profile = defaultProfile(), rest = {} }: { profile?: Profile; rest?: Partial<Snapshot> } = {}) {
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, media, audio: { devices: [speaker], sessions: [] }, ...rest } as unknown as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps" ? [] : true);
}
const page = () => render(<div className="app"><MediaPage onOpen={() => undefined} /></div>);
const names = () => allByRole("button").map(nameOf);

beforeEach(() => {
  forgetMusicApps(); forgetPlace(); setSpotifyStatus(null); answers.value = {}; vi.mocked(call).mockClear();
  covers.value = { warm: { state: "read", spot: "#e06a2c", ratio: 1, pixels: pixels(200, 90, 40) }, blue: { state: "read", spot: "#3060e0", ratio: 1, pixels: pixels(30, 60, 180) }, film: { state: "read", spot: "#e0a060", ratio: 16 / 9, pixels: pixels(60, 70, 90) }, closed: { state: "closed" } };
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200); vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(680);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ measureText: (text: string) => ({ width: 7 * text.length }), putImageData: () => undefined, drawImage: () => undefined, createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) })) as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,c29mdA==");
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("the media page", () => {
  it("is a record with everything the player offers around it", async () => {
    deck(track);
    await page();
    expect(document.querySelector(".mp-record .disc")).not.toBeNull();
    expect(queryByRole("slider", "Position im Titel")).not.toBeNull();
    for (const name of ["Vorheriger Titel", "5 Sekunden zurück", "5 Sekunden vor", "Nächster Titel", "Shuffle umschalten", "Wiederholung umschalten", "Sleep-Timer"]) expect(names(), name).toContain(name);
    await click(getByRole("button", "Shuffle umschalten"));
    await click(getByRole("button", "Nächster Titel"));
    expect(fakeDeck.actions.run.mock.calls.filter(([method]) => method === "media.control").map(([, args]) => args)).toEqual([{ action: "shuffle", source: "Demo.Player" }, { action: "next", source: "Demo.Player" }]);
    // One fader for the volume, the shared one.
    expect(queryByRole("slider", "Lautstärke der Ausgabe")).not.toBeNull();
  });

  it("has the volume as one lying fader below the buttons everywhere, with the output's name in the same row", async () => {
    for (const [width, height] of [[1200, 680], [784, 394], [1896, 394], [460, 706], [708, 316]] as const) {
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width); vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
      deck(track);
      await page();
      const row = document.querySelector(".mp-loud")!;
      expect(row.querySelector(".fader")?.getAttribute("data-axis"), `${width} x ${height}`).toBe("x");
      expect(row.querySelector(".mp-out")?.textContent).toBe("Speakers");
      // In this order for the keyboard, too.
      expect(row.previousElementSibling?.className).toBe("mp-keys");
      cleanup();
    }
  });

  it("leaves the block of the other apps out when there is none, and offers the choice in words when somebody took them all off", async () => {
    const app = (id: string, name: string) => ({ id, name, icon: null, running: false }), only = [app("spotify", "Spotify")], two = [...only, app("demo-radio", "Demo Radio")];
    const spotify = { ...track, source: "Spotify.exe", sessions: ["Spotify.exe"], sessionNames: ["Spotify"] };
    const show = async (apps: typeof two, hidden?: string[]) => {
      const profile = defaultProfile();
      if (hidden) profile.settings.musicAppsHidden = hidden;
      forgetMusicApps();
      deck(spotify, { profile });
      fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps" ? apps : true);
      await page();
      const block = document.querySelector(".mp-apps");
      return [block && [...block.querySelectorAll(".mp-app")].map(nameOf), block?.textContent?.includes("Musik-Apps auswählen") ?? false, !!queryByRole("button", "Musik-Apps auswählen"), !!queryByRole("button", "Player und Apps")];
    };
    // The one that plays is the only one there is: nobody deselected anything.
    expect(await show(only)).toEqual([null, false, false, false]);
    cleanup();
    expect(await show(two)).toEqual([["Demo Radio öffnen"], false, true, false]);
    cleanup();
    expect(await show(two, ["demo-radio"])).toEqual([[], true, true, false]);
  });

  it("unmutes a muted output with a new volume, as its fader says and Windows does", async () => {
    const told = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "audio.set").map(([, args]) => args);
    for (const mute of [true, false]) {
      deck(track, { rest: { audio: { devices: [{ ...speaker, mute }], sessions: [] } } as unknown as Partial<Snapshot> });
      await page();
      await key(getByRole("slider", "Lautstärke der Ausgabe"), "ArrowUp");
      expect(told().at(-1)).toEqual({ deviceId: "out-1", volume: expect.any(Number), ...(mute ? { mute: false } : {}) });
      expect(Object.keys(told().at(-1) as object).includes("mute")).toBe(mute);
      cleanup();
    }
  });

  it("leaves out what the player does not offer: a radio station has no ring, no jumps, no order", async () => {
    deck({ ...track, duration: 0, controls: { ...everything, seek: false, shuffle: false, repeat: false } });
    await page();
    expect(queryByRole("slider", "Position im Titel")).toBeNull();
    for (const name of ["5 Sekunden zurück", "5 Sekunden vor", "Shuffle umschalten", "Wiederholung umschalten"]) expect(names(), name).not.toContain(name);
  });

  it("ends the row of the apps with a whole button: “+N” leads to every player and app", async () => {
    deck(track);
    const many = Array.from({ length: 14 }, (_, i) => ({ id: `app-${i}`, name: `Demo App ${i}`, icon: null, running: false }));
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps" ? many : true);
    await page();
    const row = document.querySelector(".mp-line")!, shown = row.querySelectorAll(".mp-app:not(.mp-rest)").length;
    expect(shown).toBeGreaterThan(1);
    await click(getByRole("button", `${14 - shown} weitere anzeigen`));
    const layer = getByRole("dialog", "Player und Apps");
    expect(allByRole("button", layer).map(nameOf).filter((name) => /^Demo App/.test(name))).toHaveLength(14);
  });

  it("keeps what a button opened when the room, the title or the player takes the button away", async () => {
    setSpotifyStatus({ connected: true, redirectUri: "", signingIn: false });
    deck({ ...track, source: "Spotify.exe" });
    await page();
    await click(getByRole("button", "Spotify-Bibliothek öffnen"));
    expect(queryByRole("dialog", "Spotify")).not.toBeNull();
    // Another player without Spotify: "Als Nächstes" goes, the library stays.
    await act(async () => { fakeDeck.actions.patchSnapshot({ media: { ...track, source: "Demo.Browser", title: "Ein Film", cover: "film" } }); });
    expect([!!document.querySelector(".mp-record"), !!queryByRole("dialog", "Spotify")]).toEqual([false, true]);
    await click(getByRole("button", "Schließen", getByRole("dialog", "Spotify")));
    expect(queryByRole("dialog", "Spotify")).toBeNull();
  });

  it("shows a video as a wide picture with a plain timeline", async () => {
    deck({ ...track, cover: "film" });
    await page();
    expect([!!document.querySelector(".mp-screen img"), !!document.querySelector(".disc"), !!document.querySelector(".mp-under .media-timeline")]).toEqual([true, false, true]);
  });

  it("keeps the same cover picture when it is paused", async () => {
    deck(track);
    await page();
    const cover = document.querySelector(".disc-cover img");
    expect(cover?.getAttribute("src")).toBe("warm");
    await act(async () => { fakeDeck.actions.patchSnapshot({ media: { ...track, playing: false } }); });
    expect(document.querySelector(".disc-cover img")).toBe(cover);
    expect(document.querySelector(".mp-play")?.getAttribute("aria-label")).toBe("Abspielen");
  });

  it("takes its accent from the cover only while something plays", async () => {
    deck(track);
    await page();
    const accent = () => document.querySelector<HTMLElement>(".mp")!.style.getPropertyValue("--accent");
    expect(accent()).not.toBe("");
    await act(async () => { fakeDeck.actions.patchSnapshot({ media: { ...track, cover: undefined } }); });
    expect(accent()).toBe("");
    await act(async () => { fakeDeck.actions.patchSnapshot({ media: { available: false } }); });
    expect(accent()).toBe("");
  });

  it("says what is missing when Spotify plays without an account, and names the way", async () => {
    deck({ ...track, source: "Spotify.exe" });
    await page();
    expect(document.body.textContent).toContain("Spotify verbinden");
    expect(queryByRole("button", "Spotify-Bibliothek öffnen")).toBeNull();
  });
});

describe("the other open players on the PC", () => {
  const two = { ...track, sessions: ["Demo.Player", "Demo.Radio"], sessionNames: ["Demo Player", "Sample Radio"] };
  const asked = () => vi.mocked(call).mock.calls.filter(([method]) => method === "media.players").length;

  it("say what they play: as a tooltip, for a screen reader and with a mark while they do", async () => {
    answers.value = { "media.players": { players: [{ source: "Demo.Player", name: "Demo Player", title: "Slow Ember", artist: "Demo Band", cover: null, playing: true }, { source: "Demo.Radio", name: "Sample Radio", title: "Second Ember", artist: "Night Band", cover: null, playing: true }] } };
    deck(two);
    await page();
    await settle();
    const [shown, other] = allByRole("button", getByRole("group", "Wiedergabequelle"));
    expect([other.title, other.getAttribute("aria-description"), other.hasAttribute("data-plays")]).toEqual(["Sample Radio: Second Ember · Night Band", "Second Ember · Night Band", true]);
    // The shown one's title stands on the page.
    expect([shown.title, shown.hasAttribute("data-plays")]).toEqual(["Demo Player", false]);
  });

  it("are asked only while there are several, every 5 seconds, never a second time while one is still thinking", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    deck(track);
    await page();
    expect(asked()).toBe(0);
    cleanup();
    vi.mocked(call).mockImplementation(((method: string) => method === "media.players" ? new Promise(() => undefined) : Promise.resolve(undefined)) as never);
    deck(two);
    await page();
    const first = asked();
    // (StrictMode starts an effect twice.)
    expect(first).toBeGreaterThan(0);
    await act(async () => { await vi.advanceTimersByTimeAsync(3 * PLAYERS_EVERY); });
    expect(asked()).toBe(first);
    vi.mocked(call).mockImplementation((async (method: string) => answers.value[method]) as never);
  });
});

describe("the room behind the player", () => {
  const room = () => [...document.querySelectorAll<HTMLElement>(".media-room > i")].map((layer) => layer.style.backgroundImage ? "cover" : "theme");
  const show = () => render(<CoverRoom />);

  it("is the soft cover while there is one, else the theme's own ground", async () => {
    deck(track);
    await show();
    expect(room().at(-1)).toBe("cover");
    for (const media of [{ ...track, cover: null }, { ...track, cover: "closed" }, { available: false }] as Media[]) {
      cleanup();
      deck(media);
      await show();
      expect(room().at(-1)).toBe("theme");
    }
  });

  it("stays the theme's with „Albumcover als Hintergrund“ switched off", async () => {
    const profile = defaultProfile();
    profile.settings.dynamicBackground = false;
    deck(track, { profile });
    await show();
    expect(room()).toEqual(["theme"]);
  });

  it("lays the next cover over the one before and lets that go once the fade is over; a new title with the same cover does nothing", async () => {
    deck(track);
    await show();
    await act(async () => { fakeDeck.actions.patchSnapshot({ media: { ...track, title: "Second Ember" } }); });
    expect(room()).toEqual(["cover"]);
    vi.mocked(HTMLCanvasElement.prototype.toDataURL).mockReturnValue("data:image/png;base64,Ymx1ZQ==");
    await act(async () => { fakeDeck.actions.patchSnapshot({ media: { ...track, cover: "blue" } }); });
    expect(room()).toEqual(["cover", "cover"]);
    await act(async () => { document.querySelector(".media-room > i[data-new]")!.dispatchEvent(new Event("animationend", { bubbles: true })); });
    expect(room()).toEqual(["cover"]);
  });
});
