// Component tests (happy-dom, no host): where a theme or a background is chosen, the Christmas theme "Weihnachtsabend" and its picture
// "Weihnachtszimmer" are in the lists from 1 December to 6 January and nowhere else in the year (themePacks.ts). An own theme made
// from them is not shown then, but never deleted. The profile is invented, every date is given.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { backgroundCatalog } from "./Backgrounds";
import { SettingsDialog } from "./dialogs/SettingsDialog";
import { setLanguage, t } from "./i18n";
import { Setup } from "./onboarding/Setup";
import { firstRunProfile } from "./onboarding/state";
import { defaultProfile } from "./profile";
import { sceneCatalog } from "./Scenes";
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, nameOf, queryByRole, render } from "./test/dom";
import { themePacks } from "./themePacks";
import { packValues } from "./themes";
import type { Theme } from "./types";

const christmas = new Date(2026, 11, 24, 18), summer = new Date(2027, 6, 15);
const own: Theme[] = [{ id: "own-winter", name: "Mein Winter", values: packValues(themePacks.find((pack) => pack.id === "winter")!) },
  { id: "own-fest", name: "Mein Fest", values: { ...packValues(themePacks.find((pack) => pack.id === "xmas")!), accent: "#ffffff" } },
  { id: "own-room", name: "Mein Zimmer", values: { ...packValues(themePacks[0]), background: "xmas" } }];
const settings = async (tab: string, now: Date) => {
  vi.setSystemTime(now);
  await render(<SettingsDialog mode="standard" initialTab={tab} onClose={vi.fn()} actions={null} />);
  return document.querySelector(".settings-pane")!;
};
const names = (elements: Iterable<Element>) => [...elements].map((element) => element.querySelector("strong")?.textContent ?? element.textContent!.trim());
const except = <T,>(all: readonly T[], ...without: T[]) => all.filter((one) => !without.includes(one));

beforeEach(() => {
  (window as unknown as { happyDOM: { setViewport: (v: { width: number; height: number }) => void } }).happyDOM.setViewport({ width: 1280, height: 720 });
  const profile = defaultProfile();
  profile.settings.themes = structuredClone(own);
  fakeDeck.reset({ profile });
});
afterEach(() => { cleanup(); setLanguage("de"); vi.useRealTimers(); });

describe("the settings", () => {
  it("list the theme, its picture and the own themes made from it at Christmas only", async () => {
    const lists = (pane: Element) => ({
      gallery: names(pane.querySelectorAll(".style-card")),
      pictures: [...pane.querySelectorAll(".scene-picker button > span:last-child")].map((name) => name.firstChild!.textContent),
      own: names(pane.querySelectorAll(".theme-choice")),
      // (The first view: "Start". Every view has the same list.)
      views: [...new Set([...pane.querySelectorAll(".mode-theme-row select")].map((select) => [...select.querySelectorAll("option")].slice(1).map((o) => o.textContent).join("|")))],
    });
    const all = { gallery: themePacks.map((pack) => pack.name), pictures: Object.values(sceneCatalog).map((scene) => scene.name as string), own: own.map((theme) => theme.name) };
    expect(lists(await settings("themes", christmas))).toEqual({ ...all, views: [[...all.gallery, ...all.own].join("|")] });
    cleanup();
    const some = { gallery: except(all.gallery, "Weihnachtsabend"), pictures: except(all.pictures, "Weihnachtszimmer"), own: ["Mein Winter"] };
    const pane = await settings("themes", summer);
    expect(lists(pane)).toEqual({ ...some, views: [[...some.gallery, ...some.own].join("|")] });
    expect(pane.textContent).not.toMatch(/Weihnacht|Mein Fest|Mein Zimmer/);
    // They wait for the next December.
    expect(fakeDeck.profile.settings.themes).toEqual(own);
  });

  it("list the picture under the backgrounds at Christmas only", async () => {
    const all = Object.values(backgroundCatalog).map((entry) => entry.name as string);
    expect(names((await settings("background", christmas)).querySelectorAll(".background-choice"))).toEqual(all);
    cleanup();
    expect(names((await settings("background", summer)).querySelectorAll(".background-choice"))).toEqual(except(all, "Weihnachtszimmer"));
  });

  it.each([["de", "Bis 6. Januar"], ["en", "Until 6 January"]] as const)("say at the theme until when it is there, at no other one (%s)", async (language, until) => {
    setLanguage(language);
    const pane = await settings("themes", christmas), hints = [...pane.querySelectorAll(".style-card")].filter((card) => card.textContent!.includes(until));
    expect(names(hints)).toEqual([t("Weihnachtsabend")]);
    // Also for whoever does not see it.
    expect(nameOf(hints[0].querySelector(".style-main")!)).toContain(until);
    // What the pictures for the documentation leave out (showcase/capture.showcase.ts): the card, its picture, and both elsewhere.
    expect(names(pane.querySelectorAll("[data-season]"))).toEqual([t("Weihnachtsabend"), t("Weihnachtszimmer")]);
    cleanup();
    expect(names((await settings("background", christmas)).querySelectorAll("[data-season]"))).toEqual([t("Weihnachtszimmer")]);
  });

  it("say where a theme from a file is when its season is over", async () => {
    const answer = (theme: Theme) => fakeDeck.actions.run.mockImplementation(async (method: string) => method === "theme.import" ? { file: 5, data: structuredClone(theme) } : undefined);
    const take = async (theme: Theme) => { answer(theme); await click(getByRole("button", "Theme importieren")); return fakeDeck.actions.toast.mock.calls.at(-1)![0]; };
    await settings("themes", summer);
    expect(await take({ ...own[1], name: "Vom Freund" })).toBe("„Vom Freund“ ist importiert und erscheint hier ab dem 1. Dezember.");
    expect(await take({ ...own[0], name: "Schnee" })).toBe("„Schnee“ importiert.");
    expect(fakeDeck.profile.settings.themes!.map((theme) => theme.name)).toEqual(["Mein Winter", "Mein Fest", "Mein Zimmer", "Vom Freund", "Schnee"]);
    // Done with each file, also with one that is no theme: what else stood in it is nobody's concern any more (threat model T2).
    expect(fakeDeck.actions.fileDone.mock.calls).toEqual([[5], [5]]);
    expect(await take({ name: "Keins" } as Theme)).toBe("Diese Datei ist kein gültiges EmberDeck-Theme.");
    expect(fakeDeck.actions.fileDone.mock.calls).toEqual([[5], [5], [5]]);
    await act(async () => { vi.setSystemTime(christmas); });
    expect(await take({ ...own[1], name: "Noch eins" })).toBe("„Noch eins“ importiert.");
  });
});

describe("the setup", () => {
  it("offers the theme at Christmas only", async () => {
    const themes = async (now: Date) => {
      vi.setSystemTime(now);
      const profile = firstRunProfile("de", {});
      profile.settings.onboarding = { step: "design", path: "custom", usage: "panel" };
      fakeDeck.reset({ profile });
      await render(<Setup onFinish={() => undefined} onCancelRerun={() => undefined} />);
      const group = getByRole("radiogroup", "Theme");
      return [names(group.querySelectorAll('[role="radio"]')), names(group.querySelectorAll("[data-season]"))];
    };
    const all = themePacks.map((pack) => pack.name);
    expect(await themes(christmas)).toEqual([all, ["Weihnachtsabend"]]);
    cleanup();
    expect(await themes(summer)).toEqual([except(all, "Weihnachtsabend"), []]);
    // The keyboard goes round the ones there are.
    expect(queryByRole("radio", "Weihnachtsabend")).toBeNull();
  });
});
