// The one reading of a cover everything shares (coverSample.ts): it tells "no cover", "still reading", "nobody may read it" and
// "read, but without a colour" apart, reads each picture once, and keeps the last one while the next is read. Invented pixels.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetCovers, SIDE, useCover, type Cover } from "./coverSample";
import { cleanup, render } from "./test/dom";

/** Pictures by address: their pixel, or none that may be read. */
const pictures: Record<string, { rgb?: [number, number, number]; width?: number; height?: number; closed?: boolean; broken?: boolean }> = {
  warm: { rgb: [220, 90, 30] }, grey: { rgb: [120, 120, 120] }, video: { rgb: [30, 60, 200], width: 320, height: 180 }, closed: { closed: true }, broken: { broken: true },
};
let asked: string[] = [], waiting: (() => void)[] = [], last = "";
class FakeImage {
  onload: (() => void) | null = null; onerror: (() => void) | null = null; crossOrigin = "";
  naturalWidth = 300; naturalHeight = 300; private at = "";
  get src() { return this.at; }
  set src(value: string) {
    this.at = value; asked.push(value);
    const picture = pictures[value];
    this.naturalWidth = picture.width ?? 300; this.naturalHeight = picture.height ?? 300;
    waiting.push(() => { last = value; if (picture.broken) this.onerror?.(); else this.onload?.(); });
  }
}
const arrive = () => act(async () => { for (const load of waiting.splice(0)) load(); });

beforeEach(() => {
  asked = []; waiting = []; forgetCovers();
  vi.stubGlobal("Image", FakeImage);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({
    drawImage: () => undefined,
    getImageData: () => {
      const { rgb, closed } = pictures[last];
      if (closed) throw new Error("tainted");
      const data = new Uint8ClampedArray(SIDE * SIDE * 4);
      for (let i = 0; i < data.length; i += 4) data.set([...rgb!, 255], i);
      return { data };
    },
  })) as never);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

let seen: Cover[] = [];
function Show({ src }: { src: string | null }) { seen.push(useCover(src)); return null; }
const now = () => seen.at(-1)!;

describe("useCover", () => {
  beforeEach(() => { seen = []; });

  it("tells no cover, one still being read, one without a colour and one nobody may read apart", async () => {
    await render(<Show src={null} />);
    expect(now().state).toBe("none");
    await render(<Show src="grey" />);
    expect(now().state).toBe("reading");
    await arrive();
    expect(now()).toMatchObject({ state: "read", spot: null, ratio: 1 });
    for (const src of ["closed", "broken"]) {
      cleanup();
      await render(<Show src={src} />);
      await arrive();
      expect(now().state, src).toBe("closed");
    }
  });

  it("knows a coloured spot and a video's shape", async () => {
    await render(<Show src="video" />);
    await arrive();
    const cover = now();
    expect(cover.state === "read" && [cover.spot !== null, cover.ratio.toFixed(2), cover.pixels.length]).toEqual([true, "1.78", SIDE * SIDE * 4]);
  });

  it("reads one picture once for every place that shows it, and again only when it failed", async () => {
    await render(<><Show src="warm" /><Show src="warm" /></>);
    await arrive();
    cleanup();
    await render(<Show src="warm" />);
    // Known at once: no reading, no flicker.
    expect([asked, now().state]).toEqual([["warm"], "read"]);
    cleanup();
    await render(<Show src="broken" />);
    await arrive();
    cleanup();
    await render(<Show src="broken" />);
    expect(asked.filter((src) => src === "broken").length).toBe(2);
  });

  it("keeps the cover before while the next one is read, and drops it when there is none any more", async () => {
    await render(<Show src="warm" />);
    await arrive();
    await render(<Show src="video" />);
    expect(now()).toMatchObject({ state: "read", ratio: 1 });
    await arrive();
    expect(now()).toMatchObject({ state: "read", ratio: 320 / 180 });
    await render(<Show src={null} />);
    expect(now().state).toBe("none");
  });
});
