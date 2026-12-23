// Component tests (happy-dom, no host): the light reflex under the pointer writes its position at most once per frame
// (until 0.25 every pointer event wrote two style properties and repainted the card with its filter) and not at all
// while motion is reduced or the decoration is paused, nor in Classic, which draws none. Animation frames are run by hand here.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "./test/fakeDeck";
import { cleanup, getByRole, render } from "./test/dom";
import { GlassSurface } from "./GlassSurface";
import { defaultProfile } from "./profile";

let frames: FrameRequestCallback[] = [];
const runFrames = () => act(() => { const due = frames; frames = []; due.forEach((frame) => frame(0)); });

beforeEach(() => {
  // Opaque cards: no lens texture is measured, so every frame requested here belongs to the light reflex.
  const profile = defaultProfile();
  Object.assign(profile.settings, { reducedTransparency: true, interfaceDesign: "glass" });
  fakeDeck.reset({ profile });
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
});
afterEach(() => { runFrames(); cleanup(); vi.unstubAllGlobals(); });

async function card(wrapper = "") {
  await render(<div className={wrapper}><GlassSurface role="region" aria-label="Karte">Inhalt</GlassSurface></div>);
  const surface = getByRole("region", "Karte");
  surface.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
  return surface;
}
const move = (target: Element, x: number, y: number) => act(() => {
  target.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true, pointerType: "mouse" }));
});
const light = (surface: HTMLElement) => [surface.style.getPropertyValue("--light-x"), surface.style.getPropertyValue("--light-y")];

describe("light reflex", () => {
  it("writes once per frame, with the last pointer position", async () => {
    const surface = await card();
    for (let x = 20; x <= 100; x += 20) await move(surface, x, 25);
    expect(frames).toHaveLength(1);
    expect(light(surface)).toEqual(["", ""]);
    await runFrames();
    expect(light(surface)).toEqual(["50%", "25%"]);
    await move(surface, 150, 50);
    await move(surface, 180, 75);
    expect(frames).toHaveLength(1);
    await runFrames();
    expect(light(surface)).toEqual(["90%", "75%"]);
  });

  it("writes nothing while motion is reduced", async () => {
    const surface = await card("reduce-motion");
    await move(surface, 100, 50);
    expect(frames).toHaveLength(0);
    await runFrames();
    expect(light(surface)).toEqual(["", ""]);
  });

  it("writes nothing while the decoration is paused (a game, standby, auto pause)", async () => {
    const surface = await card("fx-paused");
    await move(surface, 100, 50);
    expect(frames).toHaveLength(0);
    expect(light(surface)).toEqual(["", ""]);
  });

  it("writes nothing in Classic", async () => {
    const profile = defaultProfile();
    profile.settings.interfaceDesign = "classic";
    fakeDeck.reset({ profile });
    const surface = await card();
    await move(surface, 100, 50);
    expect(frames).toHaveLength(0);
    expect(light(surface)).toEqual(["", ""]);
  });

  it("drops a position that is still waiting when the pointer leaves the card", async () => {
    const surface = await card();
    await move(surface, 100, 50);
    await act(() => { surface.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, relatedTarget: document.body })); });
    await runFrames();
    expect(light(surface)).toEqual(["", ""]);
  });
});
