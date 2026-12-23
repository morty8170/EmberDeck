// The Christmas theme over the end of its season in the running app (season.ts): the real profile with its real history
// (DeckContext.tsx) and a host that keeps profiles like the real one. After 6 January the look from before is there from the first
// picture on; while EmberDeck runs it comes back by itself at midnight, also when the PC slept over it; a profile switched to, a
// backup or an import changes at once; and Undo never brings the theme back. Profiles are invented, every date is given.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./bridge", async (original) => ({ ...(await original<object>()), ...(await import("./test/deskHost")).deskBridge }));

import { DeckProvider, useDeckActions, useDeckStatus, useHistory, useToastState, type DeckActions } from "./DeckContext";
import { ProfileSlotsSettings } from "./MoreSettings";
import { profileSchema, type History } from "./profile";
import { emptySnapshot } from "./snapshotStore";
import { host, resetHost } from "./test/deskHost";
import { cleanup, click, getByRole, render, settle } from "./test/dom";
import { profile034 } from "./test/savedProfiles";
import { resolveDecor } from "./themePacks";
import { appearanceFor, applyScheme, applyStyle, applyTheme, currentValues } from "./themes";
import type { Profile } from "./types";

const pause = "Das Weihnachts-Theme ist bis zum 1. Dezember in der Pause.", back = `${pause} Dein vorheriges Design ist wieder da.`;
let deck: DeckActions, history: History<Profile>;
/** Every look the dashboard was built with, and every message there was. */
const looks: string[] = [], said = new Map<number, string>();
const lookOf = ({ settings: s }: Profile) => [s.style, s.background, appearanceFor(s, "gaming").style].join(" ");
function Probe() {
  deck = useDeckActions();
  history = useHistory();
  for (const { id, text } of useToastState().toasts) said.set(id, text);
  const { ready } = useDeckStatus(), look = lookOf(history.present);
  if (ready && looks.at(-1) !== look) looks.push(look);
  return ready ? <ProfileSlotsSettings /> : null;
}
/** In small steps, as time passes: React renders what a timer changed before the next one. */
const wait = async (ms: number) => {
  for (let passed = 0; passed < ms; passed += 250) await act(async () => { await vi.advanceTimersByTimeAsync(Math.min(250, ms - passed)); });
  await settle();
};
const file = (profile: Profile) => JSON.parse(JSON.stringify(profile)) as Profile;
async function start(profile: Profile, now: Date) {
  cleanup();
  looks.length = 0;
  said.clear();
  vi.setSystemTime(now);
  Object.assign(host, { profile: file(profile), snapshot: emptySnapshot, saved: undefined });
  await render(<DeckProvider><Probe /></DeckProvider>, { strict: false });
}
const saved = () => host.saved as Profile;
const mine = () => { const profile = profile034(); profile.settings.schema = profileSchema; profile.settings.language = "de"; return profile; };
/** The profile as this person has it at Christmas: the theme chosen for the app and for the view "Gaming", then dark. */
async function atChristmas() {
  await start(mine(), new Date(2026, 11, 20, 12));
  await act(async () => { deck.update((p) => applyStyle(p.settings, "xmas")); });
  await act(async () => { deck.update((p) => { p.settings.modeThemes = { ...p.settings.modeThemes, gaming: "preset:xmas" }; }); });
  await act(async () => { deck.update((p) => applyScheme(p.settings, "dark")); });
  await wait(500);
  expect([lookOf(saved()), [...said.values()]]).toEqual(["xmas xmas xmas", []]);
  return file(saved());
}

beforeEach(() => { resetHost(); vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("at the start", () => {
  it("after the season the look from before is there from the first picture on; it is said once, and saved", async () => {
    const christmas = await atChristmas();
    await start(christmas, new Date(2027, 0, 7));
    expect(looks).toEqual(["ocean peaks cyber"]);
    // Everything of it, in the brightness chosen last.
    expect(currentValues(history.present.settings)).toEqual({ ...currentValues(mine().settings), decor: { ...mine().settings.decor, scheme: undefined } });
    expect([resolveDecor("ocean", history.present.settings.decor).scheme, history.present.settings.modeThemes]).toEqual(["dark", mine().settings.modeThemes]);
    await wait(500);
    expect([...said.values()]).toEqual([back]);
    expect(saved().settings).not.toHaveProperty("beforeSeason");
    expect(file(saved())).toEqual(file(history.present));
    // The next start has nothing to say.
    await start(saved(), new Date(2027, 0, 8, 9));
    await wait(30_000);
    expect([looks, [...said.values()]]).toEqual([["ocean peaks cyber"], []]);
  });

  it("without anything remembered it is Ember, and the message promises nothing else", async () => {
    const christmas = await atChristmas();
    delete christmas.settings.beforeSeason;
    await start(christmas, new Date(2027, 1, 1));
    // (The view has no theme of its own any more: like the start page.)
    expect(looks).toEqual(["ember dusk ember"]);
    expect([...said.values()]).toEqual([pause]);
  });

  it("during the season it stays, on every day of it", async () => {
    const christmas = await atChristmas();
    for (const now of [new Date(2026, 11, 1), new Date(2027, 0, 1), new Date(2027, 0, 6, 23, 59)]) {
      await start(christmas, now);
      await wait(20_000);
      expect([looks, [...said.values()]], now.toString()).toEqual([["xmas xmas xmas"], []]);
    }
  });
});

describe("while EmberDeck runs", () => {
  it("the look comes back by itself at midnight, said once, and stays", async () => {
    await start(await atChristmas(), new Date(2027, 0, 6, 23, 58));
    await wait(119_000);
    expect(looks).toEqual(["xmas xmas xmas"]);
    await wait(12_000);
    expect(looks).toEqual(["xmas xmas xmas", "ocean peaks cyber"]);
    await wait(500);
    expect(lookOf(saved())).toBe("ocean peaks cyber");
    await wait(60_000);
    expect([looks.length, [...said.values()]]).toEqual([2, [back]]);
  });

  it("also when the PC slept over it", async () => {
    await start(await atChristmas(), new Date(2027, 0, 5, 22));
    await wait(1000);
    // No timer ran meanwhile.
    vi.setSystemTime(new Date(2027, 0, 11, 7, 30));
    await wait(10_000);
    expect([lookOf(history.present), [...said.values()]]).toEqual(["ocean peaks cyber", [back]]);
  });

  it("Undo and Redo in the layout editor never bring it back", async () => {
    await start(await atChristmas(), new Date(2027, 0, 6, 23, 59));
    const rename = (name: string) => act(async () => { deck.update((p) => { p.layouts.standard[0].name = name; }); });
    await act(async () => { deck.setEditing(true); });
    await rename("Eins");
    await rename("Zwei");
    await act(async () => { deck.undo(); });
    expect([history.past.length, history.future.length, lookOf(history.present)]).toEqual([1, 1, "xmas xmas xmas"]);
    await wait(70_000);
    // It is no step of its own, and gone from every step there is.
    expect([history.past, [history.present], history.future].map((steps) => steps.map((p) => [p.layouts.standard[0].name, lookOf(p), p.settings.beforeSeason])))
      .toEqual([["Home"], ["Eins"], ["Zwei"]].map((names) => names.map((name) => [name, "ocean peaks cyber", undefined])));
    const seen = looks.length;
    await act(async () => { deck.undo(); });
    expect([history.present.layouts.standard[0].name, lookOf(history.present)]).toEqual(["Home", "ocean peaks cyber"]);
    await act(async () => { deck.redo(); });
    await act(async () => { deck.redo(); });
    expect([history.present.layouts.standard[0].name, lookOf(history.present)]).toEqual(["Zwei", "ocean peaks cyber"]);
    expect([looks.length, said.size]).toEqual([seen, 1]);
  });

  it("choosing it with an old list still open changes nothing for long", async () => {
    await start(mine(), new Date(2027, 0, 7, 0, 1));
    await act(async () => { deck.update((p) => applyStyle(p.settings, "xmas")); });
    expect([lookOf(history.present), [...said.values()]]).toEqual(["ocean peaks cyber", [back]]);
  });
});

describe("another profile", () => {
  /** After the season, in a profile of its own look, with another one and a backup from Christmas. */
  async function open(christmas: Profile) {
    host.profiles = { Fest: christmas };
    host.backups = { "2026-12-24": christmas };
    const other = mine();
    applyTheme(other.settings, other.settings.themes![0].values);
    delete other.settings.modeThemes;
    await start(other, new Date(2027, 0, 20));
    expect(looks).toEqual(["cozy dunes cozy"]);
  }

  it("switched to shows its own look from before at once and keeps it", async () => {
    await open(await atChristmas());
    await click(getByRole("button", "Wechseln"));
    expect([host.active, lookOf(history.present), [...said.values()]]).toEqual(["Fest", "ocean peaks cyber", expect.arrayContaining([back, "Profil gewechselt."])]);
    await wait(500);
    expect(file(saved())).toEqual(file(history.present));
    expect(saved().settings).not.toHaveProperty("beforeSeason");
  });

  it("restored from a backup does too", async () => {
    await open(await atChristmas());
    await click(getByRole("button", /24/));
    expect([lookOf(history.present), [...said.values()]]).toEqual(["ocean peaks cyber", expect.arrayContaining([back, expect.stringMatching(/^Stand vom 24\.12\.2026 wiederhergestellt/)])]);
  });

  it("taken over from a file does too, and the way back leads to the profile from before", async () => {
    const christmas = await atChristmas();
    await open(christmas);
    const before = history.present;
    let takeBack: ReturnType<DeckActions["replace"]> = false, took = false;
    await act(async () => { takeBack = deck.replace(file(christmas)); });
    expect(lookOf(history.present)).toBe("ocean peaks cyber");
    // (The change at the end of the season is the app's own, nothing newer of the person's.)
    await act(async () => { took = takeBack && takeBack(); });
    expect([took, history.present]).toEqual([true, before]);
  });
});
