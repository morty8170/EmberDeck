// Component tests (happy-dom, no host): the theme "Weihnachtsabend" (Christmas Eve). Its drawings load when the theme first
// shows (XmasArt.tsx). Until they are there the picture before them stays, so a change of the theme never blinks; the
// previews, the figures beside the menu bar and the phone page get them the same way.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const file = vi.hoisted(() => {
  let arrive!: () => void;
  const there = new Promise<void>((done) => { arrive = done; });
  return { there, arrive: () => arrive() };
});
vi.mock("./XmasArt", async (original) => { await file.there; return original(); });

import { BackgroundArt, type BackgroundId } from "./Backgrounds";
import { partsLoading } from "./lazyPart";
import { sceneCatalog, xmasArt } from "./Scenes";
import { Mascots } from "./ThemeArt";
import type { Scheme } from "./types";

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const show = (node: ReactNode) => act(async () => { root.render(node); });
const arrive = () => act(async () => { file.arrive(); await partsLoading(); });
const art = (index = 0) => container.querySelectorAll(".background-art")[index];

// (First: the file is asked for once and stays.)
describe("before the drawings are there", () => {
  it("the picture before them stays, a fresh one shows the plain ground, and the figures keep their places", async () => {
    // The wallpaper with another theme, light, and a preview tile that shows this theme from the start.
    const page = (id: BackgroundId, scheme: Scheme) => <><BackgroundArt id={id} scheme={scheme} /><BackgroundArt id="xmas" scheme="light" /><Mascots style="xmas" /></>;
    await show(page("cabin", "light"));
    const before = art().innerHTML;
    expect(before.length).toBeGreaterThan(5000);
    await show(page("xmas", "dark"));
    // The old scene in its old brightness, nothing of it changed: no empty frame, no half change.
    expect(art().innerHTML).toBe(before);
    expect([...art(1).children].map((el) => el.tagName.toLowerCase())).toEqual(["defs", "rect"]);
    expect(art(1).querySelector("rect[fill='var(--wall-base)']")).not.toBeNull();
    // The menu bar makes room for the figures by these boxes (design/details.css), so it does not jump when they come.
    expect(container.querySelectorAll(".mascot")).toHaveLength(2);
    expect(container.querySelector(".mascot svg")).toBeNull();

    await arrive();
    expect(art().querySelector(".xmas-tree")).not.toBeNull();
    expect(art().innerHTML).not.toBe(before);
    expect(art(1).querySelector(".xmas-tree")).not.toBeNull();
    expect(container.querySelectorAll(".mascot svg")).toHaveLength(2);
    // Two pictures on one page: every colour and pattern belongs to its own one.
    const ids = [...container.querySelectorAll(".background-art [id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("once they are there", () => {
  it("changes at once, to this theme and away from it", async () => {
    expect(xmasArt.now()).not.toBeNull();
    act(() => root.render(<BackgroundArt id="winter" scheme="dark" />));
    expect(art().querySelector(".xmas-tree")).toBeNull();
    act(() => root.render(<BackgroundArt id="xmas" scheme="dark" />));
    const night = art().innerHTML;
    expect(art().querySelector(".xmas-tree")).not.toBeNull();
    act(() => root.render(<BackgroundArt id="xmas" scheme="light" />));
    expect(art().querySelector(".xmas-tree")).not.toBeNull();
    // The light version is a drawing of its own: the morning, not the night with other shades around it.
    expect(art().innerHTML).not.toBe(night);
    act(() => root.render(<BackgroundArt id="dusk" scheme="dark" />));
    expect(art().querySelector(".xmas-tree")).toBeNull();
  });

  it("moves fewer things than the liveliest of the other scenes, all through the classes that stop with the wallpaper", () => {
    const moving = (id: BackgroundId, scheme: Scheme) => renderToStaticMarkup(<BackgroundArt id={id} scheme={scheme} />).match(/class="wl /g)?.length ?? 0;
    const others = (Object.keys(sceneCatalog) as BackgroundId[]).filter((id) => id !== "xmas");
    for (const scheme of ["dark", "light"] as const) {
      expect(moving("xmas", scheme)).toBeGreaterThan(5);
      expect(moving("xmas", scheme)).toBeLessThanOrEqual(15);
      expect(moving("xmas", scheme)).toBeLessThan(Math.max(...others.map((id) => moving(id, scheme))));
      expect(renderToStaticMarkup(<BackgroundArt id="xmas" scheme={scheme} />)).not.toMatch(/<animate|<style|animation-name/);
    }
  });

  it("is drawn in the code only, and every colour it refers to exists", () => {
    for (const scheme of ["dark", "light"] as const) {
      const markup = renderToStaticMarkup(<><BackgroundArt id="xmas" scheme={scheme} /><Mascots style="xmas" /></>);
      expect(markup).not.toMatch(/<image|<use|href=|https?:|data:|NaN|undefined/);
      const ids = new Set([...markup.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
      const used = new Set([...markup.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]));
      expect([...used].filter((id) => !ids.has(id))).toEqual([]);
    }
  });
});
