// The cover of a media card, on the PC and on a device: round with the music around it in the look the card has chosen, without a time
// ring at every size; while nothing plays it fills the circle, and a video keeps its square picture. What a tap on it does. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../bridge", async (original) => ({ ...(await original<object>()), call: vi.fn(() => new Promise(() => undefined)), nativeAvailable: () => true, subscribe: () => () => undefined }));
vi.mock("../coverSample", async (original) => ({ ...(await original<object>()), useCover: (src: string | null | undefined) => (src ? { state: "read", spot: "#e06a2c", ratio: src === "film" ? 16 / 9 : 1, pixels: new Uint8ClampedArray(64 * 64 * 4).fill(90) } : { state: "none" }) }));
import { visualizerStyles } from "../bars";
import { call } from "../bridge";
import { forgetMusicApps } from "../musicApps";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteLinkContext } from "../remote/useLink";
import type { Media, Snapshot, WidgetConfig } from "../types";
import { StillPreviewContext } from "../widgetContext";
import { MediaWidget } from "../widgets/Media";
import { LookChoice } from "./LookChoice";

const more = "Mehr: Player wechseln, Musik-Apps öffnen";
const track: Media = { available: true, source: "Demo.Player", title: "Slow Ember", artist: "Demo Band", cover: "warm", playing: true, position: 30, positionAt: 0, duration: 200, controls: { play: true, next: true, previous: true, seek: true, shuffle: true, repeat: true } };
const last = { title: "Slow Ember", artist: "Demo Band", cover: "warm", app: "demo-music", appName: "Demo Music" };
const state = { role: "remote", state: "open", paired: true, scopes: ["media"], tier: "launch" } as unknown as LinkState;
const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
const sizes = [[150, 74], [314, 184], [460, 74], [460, 137], [460, 236], [586, 236], [712, 236], [334, 440], [900, 440], [1468, 880]] as const;

async function card(media: Media | undefined, { width = 460, height = 236, config = {}, device = false, direct = false, onOpen }: { width?: number; height?: number; config?: WidgetConfig; device?: boolean; direct?: boolean; onOpen?: () => void } = {}) {
  asRole(device ? "remote" : "panel");
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, media: media ?? { available: false }, mediaLast: last } as unknown as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps" ? [{ id: "demo-music", name: "Demo Music", icon: null, running: false }] : true);
  const body = <div className="app"><MediaWidget widget={{ ...newWidget("media"), config }} size={{ width, height }} direct={direct} onOpen={onOpen} /></div>;
  await render(device ? <RemoteLinkContext.Provider value={link}>{body}</RemoteLinkContext.Provider> : body);
}
const round = () => document.querySelector<HTMLElement>(".round-cover"), asked = () => vi.mocked(call).mock.calls.filter(([method, args]) => method === "audio.spectrum" && (args as { enabled: boolean }).enabled).length;

beforeEach(() => { forgetMusicApps(); vi.mocked(call).mockClear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the round cover of a media card", () => {
  it("has the music around it at every size, playing and paused, fills its circle while nothing plays, and never has a time ring", async () => {
    for (const device of [false, true]) for (const [width, height] of sizes) for (const media of [track, { ...track, playing: false }, undefined]) {
      await card(media, { width, height, device });
      const at = `${device ? "device" : "PC"} ${width}x${height} ${media ? media.playing : "idle"}`;
      // (The flattest card of the PC beside three buttons has no room for a cover at all.)
      if (width > 150 || device) {
        expect(round()?.dataset.look, at).toBe(media ? "wave" : undefined);
        if (media) expect(round()!.querySelector(".ring-edge")?.getAttribute("d"), at).toMatch(/^M.*Z$/);
        expect(round()!.querySelector("img")?.getAttribute("src"), at).toBe("warm");
      }
      expect(document.querySelector(".disc, .disc-gone, .disc-knob"), at).toBeNull();
      cleanup();
    }
  });

  it("takes the look the card has chosen, or has none and a larger cover", async () => {
    for (const device of [false, true]) {
      for (const look of visualizerStyles) {
        await card(track, { config: { visualizer: look }, device });
        expect([round()?.dataset.look, round()?.querySelector(".ring-music")?.getAttribute("data-look")]).toEqual([look, look]);
        cleanup();
      }
      vi.mocked(call).mockClear();
      await card(track, { config: { visualizer: "bars", visualizerOff: true }, device });
      expect([round()?.dataset.look, round()?.querySelector("svg.ring-music, .ring-music"), asked()]).toEqual([undefined, null, 0]);
      cleanup();
    }
  });

  it("asks for the music only while it plays, and never for a small picture of a card", async () => {
    await card({ ...track, playing: false });
    expect(asked()).toBe(0);
    cleanup();
    await card(track);
    expect(asked()).toBeGreaterThan(0);
    cleanup();
    vi.mocked(call).mockClear();
    await render(<StillPreviewContext value={true}><div className="app"><MediaWidget widget={newWidget("media")} size={{ width: 460, height: 236 }} /></div></StillPreviewContext>);
    expect([asked(), !!round()?.querySelector(".ring-edge")?.getAttribute("d")]).toEqual([0, true]);
  });

  // In the layer of the cover, the disc and its shadow all of them would be drawn anew with every picture of the music.
  it("has a layer of its own exactly while it moves", async () => {
    const layer = () => round()?.querySelector(".ring-music")?.hasAttribute("data-live"), css = readFileSync(join(__dirname, "ringMusic.css"), "utf8");
    await card(track);
    expect(layer()).toBe(true);
    cleanup();
    await card({ ...track, playing: false });
    expect(layer()).toBe(false);
    cleanup();
    await render(<StillPreviewContext value={true}><div className="app"><MediaWidget widget={newWidget("media")} size={{ width: 460, height: 236 }} /></div></StillPreviewContext>);
    expect(layer()).toBe(false);
    expect(css).toMatch(/svg:has\(> \.ring-music\[data-live\]\) \{ will-change: transform; \}/);
  });

  it("opens the window with a tap, playing and at rest, and has a straight time line where there is room", async () => {
    const open = vi.fn();
    for (const media of [track, undefined]) {
      open.mockClear();
      await card(media, { onOpen: open });
      await click(round()!.querySelector("button")!);
      expect([open.mock.calls.length, nameOf(round()!.querySelector("button")!)]).toEqual([1, more]);
      cleanup();
    }
    await card(track, { width: 586, height: 236 });
    expect(queryByRole("slider", "Wiedergabeposition") ?? document.querySelector('input[aria-label="Wiedergabeposition"]')).not.toBeNull();
  });

  it("opens the sheet on a device with buttons, and plays and pauses where it is the play button itself", async () => {
    await card(track, { device: true });
    await click(round()!.querySelector("button")!);
    expect(queryByRole("dialog", "Mediensteuerung")).not.toBeNull();
    cleanup();
    await card(track, { device: true, direct: true });
    expect(nameOf(round()!.querySelector("button")!)).toBe("Pause");
    await click(round()!.querySelector("button")!);
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("media.control", { action: "toggle", source: "Demo.Player" });
    expect(queryByRole("dialog")).toBeNull();
  });

  it("is a square picture for a video, with the music in a strip of its own while it plays", async () => {
    for (const device of [false, true]) {
      const open = vi.fn();
      await card({ ...track, cover: "film" }, { device, onOpen: open });
      expect([round(), !!document.querySelector(device ? ".media-device-cover img" : ".media-art img"), !!document.querySelector(".media-visualizer.eq-wave")]).toEqual([null, true, true]);
      await click(document.querySelector(device ? ".media-device-cover" : ".media-art > button")!);
      expect(device ? !!queryByRole("dialog") : open.mock.calls.length === 1).toBe(true);
      cleanup();
      await card({ ...track, cover: "film", playing: false }, { device });
      expect(document.querySelector(".media-visualizer")).toBeNull();
      cleanup();
    }
  });
});

describe("the card of the Discord page (346 x 212 px)", () => {
  it("is cover, title and artist, and back, pause and next with pause in the middle, on the PC and on a tablet", async () => {
    await card(track, { width: 314, height: 184 });
    expect(allByRole("button", document.querySelector(".media-buttons")!).map(nameOf)).toEqual(["Vorheriger Titel", "Pause", "Nächster Titel"]);
    expect([document.querySelector<HTMLElement>(".media-panel")?.dataset.look, document.querySelector(".media-title")?.textContent]).toEqual(["stack", "Slow EmberDemo Band"]);
    cleanup();
    await card(track, { width: 346, height: 212, device: true });
    expect([document.querySelector<HTMLElement>(".media-device")?.dataset.form, document.querySelector(".media-device-time")]).toEqual(["foot", null]);
    for (const name of ["Vorheriger Titel", "Pause", "Nächster Titel"]) expect(queryByRole("button", name), name).not.toBeNull();
  });
});

describe("the choice of the look", () => {
  it("shows every look as a small round picture that stands still, and „Aus“ only for a card", async () => {
    const chosen = vi.fn();
    await render(<LookChoice none label="Visualizer" value="wave" onChange={chosen} />);
    const options = allByRole("radio", getByRole("radiogroup", "Visualizer"));
    expect(options.map(nameOf)).toEqual(["Aus", "Säulen", "Linie", "Blöcke", "Welle"]);
    expect(options.map((option) => option.getAttribute("aria-checked"))).toEqual(["false", "false", "false", "false", "true"]);
    expect(new Set(options.slice(1).map((option) => option.querySelector(".ring-edge")!.getAttribute("d"))).size).toBe(4);
    await click(options[0]!);
    await click(options[2]!);
    expect([chosen.mock.calls, asked()]).toEqual([[[null], ["line"]], 0]);
    await render(<LookChoice label="Visualizer" value="bars" onChange={chosen} />);
    expect(allByRole("radio").map(nameOf)).toEqual(["Säulen", "Linie", "Blöcke", "Welle"]);
  });
});
