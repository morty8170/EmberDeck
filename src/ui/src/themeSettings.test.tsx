// Component test (happy-dom, no host): the theme gallery and "Theme je Ansicht" keep the chosen brightness. Dark stays dark
// and light stays light while going through the themes; only the "Hell" and "Dunkel" buttons change it. On a day in December,
// when every theme is there (without the Christmas theme: seasonPickers.test.tsx).
import { act, StrictMode, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "./types";

const deck = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return { listeners, profile: undefined as unknown, value: {} as Record<string, unknown> };
});
vi.mock("./DeckContext", () => ({
  useDeckActions: () => deck.value,
  useProfile: () => useSyncExternalStore((notify) => { deck.listeners.add(notify); return () => deck.listeners.delete(notify); }, () => deck.profile),
}));

import { defaultProfile, validateProfile } from "./profile";
import { ThemeSettings } from "./ThemeSettings";
import { appearanceFor, applyScheme } from "./themes";
import { resolveDecor, themePacks } from "./themePacks";

let container: HTMLDivElement;
let root: Root;
const profile = () => deck.profile as Profile;
const style = () => profile().settings.style ?? "ember";
const scheme = () => resolveDecor(profile().settings.style, profile().settings.decor).scheme;
beforeEach(() => {
  vi.setSystemTime(new Date(2026, 11, 15, 12));
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  deck.value = {
    update: (change: (p: Profile) => void) => {
      const next = structuredClone(profile());
      change(next);
      deck.profile = validateProfile(next);
      for (const notify of [...deck.listeners]) notify();
    },
    run: vi.fn(async () => undefined), toast: vi.fn(),
  };
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); });
async function open(start: "light" | "dark") {
  const p = defaultProfile();
  applyScheme(p.settings, start);
  deck.profile = p;
  await act(async () => { root.render(<StrictMode><ThemeSettings mode="standard" /></StrictMode>); });
}
const cards = () => [...container.querySelectorAll<HTMLElement>(".style-card")];
const click = (element: Element) => act(async () => { (element as HTMLElement).click(); });

describe("theme gallery", () => {
  it.each(["dark", "light"] as const)("%s stays through every theme", async (start) => {
    await open(start);
    expect(cards()).toHaveLength(themePacks.length);
    for (const [index, pack] of themePacks.entries()) {
      await click(cards()[index].querySelector(".style-main")!);
      expect([style(), scheme()], pack.id).toEqual([pack.id, start]);
      expect(cards()[index].querySelector(`.style-schemes button.active`)?.getAttribute("aria-label"), pack.id).toBe(`${pack.name} ${start === "light" ? "hell" : "dunkel"}`);
    }
  });

  it("the brightness buttons change it, and the next theme keeps the new one", async () => {
    await open("dark");
    const [light] = cards()[1].querySelectorAll(".style-schemes button");
    await click(light);
    expect([style(), scheme()]).toEqual([themePacks[1].id, "light"]);
    await click(cards()[2].querySelector(".style-main")!);
    expect([style(), scheme()]).toEqual([themePacks[2].id, "light"]);
  });
});

describe("theme per view", () => {
  const row = () => container.querySelectorAll<HTMLElement>(".mode-theme-row")[1];
  const shown = () => { const select = row().querySelector("select")!; return [...select.options].find((o) => o.value === select.value)?.textContent; };
  const choose = (name: string) => act(async () => {
    const select = row().querySelector("select")!;
    select.value = [...select.options].find((o) => o.textContent === name)!.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  const view = () => {
    const look = appearanceFor(profile().settings, Object.keys(profile().settings.modeThemes ?? {})[0] as never);
    return [look.style, resolveDecor(look.style, look.decor).scheme];
  };

  it.each(["dark", "light"] as const)("a built-in theme comes in the app's brightness (%s) and keeps it", async (start) => {
    await open(start);
    for (const pack of themePacks) {
      await choose(pack.name);
      expect(view(), pack.id).toEqual([pack.id, start]);
      expect(shown()).toBe(pack.name);
    }
    const other = start === "dark" ? 0 : 1;
    await click(row().querySelectorAll(".mode-theme-schemes button")[other]);
    expect(view()[1]).toBe(start === "dark" ? "light" : "dark");
    await choose(themePacks[0].name);
    expect(view()).toEqual([themePacks[0].id, start === "dark" ? "light" : "dark"]);
    await choose("Wie Start");
    expect(profile().settings.modeThemes).toEqual({});
    expect(row().querySelector(".mode-theme-schemes")).toBeNull();
  });
});
