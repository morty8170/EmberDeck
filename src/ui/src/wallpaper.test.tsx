// Component tests (happy-dom, no host): the dashboard background. A newly chosen slideshow folder takes effect at once
// and pictures that cannot be loaded leave the show; while the motion is paused (a game, standby, less motion) a web
// wallpaper is closed and shows its preview, a GIF stands still on its first frame and a video pauses, also while the
// window is hidden. happy-dom loads no pages, pictures or videos, so what is checked is what gets rendered and called.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { act } from "react";
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, render } from "./test/dom";
import { Wallpaper } from "./Wallpaper";
import type { BackgroundMedia, ThemeValues } from "./types";

const host = "https://background.emberdeck.local";
let shown: HTMLElement;
// Outside the document: happy-dom does not load frame pages (no network in tests) and would report each one it skips.
const show = async (media: BackgroundMedia, paused = false, hidden = false) => {
  shown = await render(<Wallpaper values={{ background: "dusk", backgroundMedia: media } as ThemeValues} paused={paused} hidden={hidden} scheme="dark" />, { detached: true });
};
const pictures = () => [...shown.querySelectorAll("img")].map((img) => img.getAttribute("src"));
const frame = () => shown.querySelector("iframe");
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method);

beforeEach(() => fakeDeck.reset());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("slideshow", () => {
  it("reads the pictures of a newly chosen folder at once instead of keeping the old file names", async () => {
    let folder = [`${host}/folder/a1.jpg`, `${host}/folder/a2.jpg`];
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "background.folder" ? folder : undefined);
    await show({ type: "folder", seconds: 60, name: "Urlaub" });
    expect(pictures()).toContain(`${host}/folder/a1.jpg`);
    const read = calls("background.folder").length;
    folder = [`${host}/folder/b1.jpg`, `${host}/folder/b2.jpg`];
    await show({ type: "folder", seconds: 60, name: "Berge" });
    expect(calls("background.folder").length).toBeGreaterThan(read);
    expect(pictures()).toContain(`${host}/folder/b1.jpg`);
    expect(pictures().some((src) => src?.includes("/a"))).toBe(false);
  });

  it("drops a picture that cannot be loaded and shows the next one", async () => {
    const folder = [`${host}/folder/1.jpg`, `${host}/folder/2.jpg`, `${host}/folder/3.jpg`];
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "background.folder" ? folder : undefined);
    await show({ type: "folder", seconds: 60, name: "Urlaub" });
    const broken = [...shown.querySelectorAll("img")].find((img) => img.getAttribute("src") === folder[0])!;
    await act(async () => { broken.dispatchEvent(new Event("error")); });
    expect(pictures()).not.toContain(folder[0]);
    expect(pictures()).toContain(folder[1]);
  });
});

describe("paused motion", () => {
  const web = (id: string): BackgroundMedia => ({ type: "wallpaper", id, kind: "web", url: "https://wallpaper.emberdeck.local/item/index.html", name: "Lichter" });
  const list = (id: string, preview: string | null) => async (method: string) => method === "wallpaper.list" ? { items: [{ id, preview }] } : undefined;

  it("runs a web wallpaper in its sandboxed frame while nothing is paused", async () => {
    await show(web("w-running"));
    expect(frame()?.getAttribute("src")).toBe("https://wallpaper.emberdeck.local/item/index.html");
    expect(frame()?.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin");
  });

  it("closes the web wallpaper and shows its preview picture while paused, and runs it again afterwards", async () => {
    fakeDeck.actions.run.mockImplementation(list("w-preview", `${host}/wallpaper/preview.jpg`));
    await show(web("w-preview"), true);
    expect(frame()).toBeNull();
    expect(calls("wallpaper.list")).toHaveLength(1);
    expect(pictures()).toEqual([`${host}/wallpaper/preview.jpg`]);
    await show(web("w-preview"), false);
    expect(frame()).not.toBeNull();
    expect(pictures()).toEqual([]);
  });

  it("leaves only the drawn motif when the paused web wallpaper has no preview", async () => {
    fakeDeck.actions.run.mockImplementation(list("w-none", null));
    await show(web("w-none"), true);
    expect(frame()).toBeNull();
    expect(pictures()).toEqual([]);
    expect(shown.querySelector("svg")).not.toBeNull();
  });

  it("shows a GIF's first frame standing still instead of the playing picture", async () => {
    const gif: BackgroundMedia = { type: "image", url: `${host}/image/flames.gif`, name: "flames.gif" };
    await show(gif, true);
    expect(pictures()).toEqual([]);
    expect(shown.querySelector("canvas")).not.toBeNull();
    await show(gif, false);
    expect(pictures()).toEqual([`${host}/image/flames.gif`]);
  });

  it("keeps a still picture as it is", async () => {
    await show({ type: "image", url: `${host}/image/lake.jpg`, name: "lake.jpg" }, true);
    expect(pictures()).toEqual([`${host}/image/lake.jpg`]);
  });

  it("pauses a video while paused and while the window is hidden, and plays it otherwise", async () => {
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    const video: BackgroundMedia = { type: "video", url: `${host}/video/rain.mp4`, name: "rain.mp4" };
    await show(video);
    expect(play).toHaveBeenCalled();
    expect(pause).not.toHaveBeenCalled();
    await show(video, false, true);
    expect(pause).toHaveBeenCalledTimes(1);
    play.mockClear();
    await show(video, false, false);
    expect(play).toHaveBeenCalled();
    await show(video, true, false);
    expect(pause).toHaveBeenCalledTimes(2);
  });
});
