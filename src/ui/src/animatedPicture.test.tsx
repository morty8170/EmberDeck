// The own Discord avatar as a GIF: its frames follow the theme's motion instead of running at their own rate, so it never
// asks for a frame of its own and stands still with "Bewegung reduzieren". Decoder, canvas and clock are stand-ins.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const decor = vi.hoisted(() => ({ steps: new Set<(now: number) => void>() }));
vi.mock("./decorThrottle", () => ({ followDecor: (step: (now: number) => void) => { decor.steps.add(step); return () => { decor.steps.delete(step); }; } }));

import { AnimatedPicture, frameAt } from "./AnimatedPicture";
import { cleanup, render } from "./test/dom";

const step = (now: number) => act(async () => { for (const s of [...decor.steps]) s(now); await new Promise((r) => setTimeout(r, 0)); });
let decoded = 0, count = 0;
const drawn: unknown[] = [];
/** Three pictures of 100 ms, the middle one without a length of its own. */
class FakeDecoder {
  tracks = { ready: Promise.resolve(), selectedTrack: { frameCount: 3 } };
  decode({ frameIndex }: { frameIndex: number }) {
    decoded++;
    return Promise.resolve({ image: { displayWidth: 8, displayHeight: 8, duration: frameIndex === 1 ? 0 : 100_000, close: () => undefined, frameIndex } });
  }
  close() { /* nothing kept */ }
}
beforeEach(() => {
  decoded = 0; drawn.length = 0; count++;
  vi.stubGlobal("ImageDecoder", FakeDecoder);
  vi.stubGlobal("createImageBitmap", (image: { frameIndex: number }) => Promise.resolve({ width: 8, height: 8, index: image.frameIndex }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ clearRect: () => undefined, drawImage: (p: { index?: number }) => { drawn.push(p.index ?? "first"); } } as never);
});
afterEach(() => { cleanup(); decor.steps.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
/** Another address each time: the last animation stays decoded. */
const gif = () => `data:image/gif;base64,${btoa(`GIF89a${count}`)}`;

describe("a moving avatar", () => {
  it("shows the frame of the shared clock and starts over at the end", () => {
    const frames = [{ until: 100 }, { until: 200 }, { until: 300 }];
    expect([0, 99, 100, 250, 300, 720].map((now) => frameAt(frames, now))).toEqual([0, 0, 1, 2, 0, 1]);
  });
  it("draws only with the steps of the theme's motion, and only when the frame changes", async () => {
    await render(<AnimatedPicture src={gif()} />);
    expect(document.querySelector("img")).toBeNull();
    await step(0);
    expect(decoded).toBe(3);
    await step(10); await step(50); await step(120); await step(160); await step(210); await step(310);
    expect(drawn.filter((d) => d !== "first")).toEqual([0, 1, 2, 0]);
  });
  it("stands still and decodes nothing while the motion is paused, and lets go of the clock", async () => {
    await render(<AnimatedPicture src={gif()} />);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(decoded).toBe(0);
    expect(drawn.filter((d) => d !== "first")).toEqual([]);
    expect(decor.steps.size).toBe(1);
    cleanup();
    expect(decor.steps.size).toBe(0);
  });
  it("leaves still pictures and browsers without a decoder as they were", async () => {
    await render(<AnimatedPicture src="data:image/png;base64,AAAA" />);
    expect(document.querySelector("img")).not.toBeNull();
    cleanup();
    vi.stubGlobal("ImageDecoder", undefined);
    await render(<AnimatedPicture src={gif()} />);
    expect(document.querySelector("img")).not.toBeNull();
  });
});
