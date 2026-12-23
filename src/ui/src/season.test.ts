// A theme with a season (themePacks.ts, season.ts): "Weihnachtsabend" and its picture are there from 1 December to 6 January,
// every year again. What was there before is remembered when the person chooses it, and comes back once the season is over.
// Every date is given, so the tests say the same in July.
import { describe, expect, it } from "vitest";
import { setLanguage } from "./i18n";
import { defaultProfile, loadRepairedProfile, validateProfile } from "./profile";
import { shareableProfile } from "./profileShare";
import { endSeason, remembering, seasonNews } from "./season";
import { profile034 } from "./test/savedProfiles";
import { available, availablePacks, inSeason, packById, resolveDecor, seasonal, themePacks } from "./themePacks";
import { applyScheme, applyStyle, applyTheme, currentValues, packValues } from "./themes";
import type { Profile, Scheme } from "./types";

type Settings = Profile["settings"];
const december = new Date(2026, 11, 24, 18), january = new Date(2027, 0, 7), july = new Date(2027, 6, 15);
/** Changes one after the other as the app makes them (DeckContext.update): on a copy, remembered, then checked. */
const after = (profile: Profile, ...changes: ((s: Settings) => void)[]) => changes.reduce((now, change) => {
  const next = structuredClone(now);
  remembering((p) => change(p.settings))(next);
  return validateProfile(next);
}, profile);
/** The profile once the season is over; it still passes the check, and a second run finds nothing more to do. */
const over = (profile: Profile, now = january) => {
  const next = structuredClone(profile);
  expect(endSeason(next, now)).toBe(true);
  expect(next.settings.beforeSeason, "nothing remembered is left").toBeUndefined();
  const checked = validateProfile(next), again = structuredClone(checked);
  expect(endSeason(again, now), "a second run").toBe(false);
  expect(again).toEqual(checked);
  return checked.settings;
};
const xmas = (scheme?: Scheme) => (s: Settings) => applyStyle(s, "xmas", scheme);
const room = (s: Settings) => { s.background = "xmas"; s.backgroundMedia = null; };
const picture = { type: "image" as const, url: "https://media.emberdeck.local/demo-0123456789abcdef.jpg", name: "demo.jpg" };

describe("the season of a theme", () => {
  it.each([
    ["30 November, the last moment", new Date(2026, 10, 30, 23, 59, 59, 999), false],
    ["1 December, 0:00", new Date(2026, 11, 1), true],
    ["New Year's Eve", new Date(2026, 11, 31, 23, 59, 59, 999), true],
    ["New Year", new Date(2027, 0, 1), true],
    ["6 January, the last moment", new Date(2027, 0, 6, 23, 59, 59, 999), true],
    ["7 January, 0:00", new Date(2027, 0, 7), false],
    ["6 January of a leap year", new Date(2028, 0, 6, 23, 59, 59), true],
    ["7 January of a leap year", new Date(2028, 0, 7), false],
    ["29 February", new Date(2028, 1, 29), false],
    ["July", july, false],
    ["the next December", new Date(2027, 11, 1), true],
  ])("Weihnachtsabend on %s", (_, now, there) => {
    expect(inSeason(packById("xmas"), now)).toBe(there);
    expect(availablePacks(now).map((pack) => pack.id)).toEqual(themePacks.map((pack) => pack.id).filter((id) => there || id !== "xmas"));
  });

  it("also lies within one year, and a theme without one is always there", () => {
    const autumn = { season: { from: [10, 1], until: [10, 31] } } as Parameters<typeof inSeason>[0];
    expect([new Date(2026, 8, 30), new Date(2026, 9, 1), new Date(2026, 9, 31, 23, 59), new Date(2026, 10, 1)].map((now) => inSeason(autumn, now))).toEqual([false, true, true, false]);
    for (const pack of themePacks) if (pack.id !== "xmas") expect([december, july].map((now) => inSeason(pack, now)), pack.id).toEqual([true, true]);
  });

  it("counts for a look by its theme or by the picture shown, not for one under a picture of the person's own", () => {
    for (const look of [{ style: "xmas" as const }, { background: "xmas" as const }, { style: "winter" as const, background: "xmas" as const }, packValues(packById("xmas"))]) {
      expect(seasonal(look)).toBe(true);
      expect([december, july].map((now) => available(look, now))).toEqual([true, false]);
    }
    for (const look of [{}, { style: "ember" as const, background: "dusk" as const }, { style: "winter" as const, background: "xmas" as const, backgroundMedia: picture }]) {
      expect(seasonal(look)).toBe(false);
      expect(available(look, july)).toBe(true);
    }
  });
});

describe("the look from before", () => {
  const mine = () => validateProfile(profile034());

  it("is remembered with the theme, as a whole", () => {
    const before = mine(), now = after(before, xmas());
    expect(now.settings.style).toBe("xmas");
    expect(now.settings.beforeSeason).toEqual({ look: currentValues(before.settings) });
    // Nothing of it gets into a theme the person saves or exports.
    expect(currentValues(now.settings)).not.toHaveProperty("beforeSeason");
    expect(before.settings.beforeSeason).toBeUndefined();
  });

  it("stays the first one while the theme or its picture is there: light or dark, the theme again, other colours and pictures", () => {
    const before = mine(), first = { look: currentValues(before.settings) };
    const steps: ((s: Settings) => void)[] = [xmas(), (s) => applyScheme(s, "dark"), (s) => applyScheme(s, "light"), xmas("dark"), (s) => { s.accent = "#d1394a"; },
      (s) => { s.background = "peaks"; }, (s) => { s.backgroundMedia = picture; }, room, (s) => applyStyle(s, "winter"), room];
    // (The last two: something else in between, so a new one is remembered then.)
    let now = before;
    for (const [i, step] of steps.slice(0, 8).entries()) { now = after(now, step); expect(now.settings.beforeSeason, `step ${i}`).toEqual(first); }
    now = after(now, steps[8]);
    expect(now.settings.beforeSeason).toBeUndefined();
    const winter = currentValues(now.settings);
    expect(after(now, steps[9]).settings.beforeSeason).toEqual({ look: winter });
  });

  it("is remembered with the picture alone, and stays when the theme follows", () => {
    const before = mine(), first = { look: currentValues(before.settings) };
    const shown = after(before, room);
    expect([shown.settings.style, shown.settings.background, shown.settings.beforeSeason]).toEqual(["ocean", "xmas", first]);
    expect(after(shown, xmas()).settings.beforeSeason).toEqual(first);
    // Under the person's own picture nothing of the motif shows: it is remembered once it does.
    const under = after(before, (s) => { s.background = "xmas"; });
    expect(under.settings.beforeSeason).toBeUndefined();
    expect(after(under, (s) => { s.backgroundMedia = null; }).settings.beforeSeason?.look?.backgroundMedia).toEqual(before.settings.backgroundMedia);
  });

  it("goes when the person chooses something else", () => {
    for (const other of [(s: Settings) => applyStyle(s, "winter"), (s: Settings) => applyTheme(s, profile034().settings.themes![0].values)]) expect(after(mine(), xmas(), other).settings.beforeSeason).toBeUndefined();
    for (const other of [(s: Settings) => { s.background = "dunes"; }, (s: Settings) => { s.backgroundMedia = picture; }]) expect(after(mine(), room, other).settings.beforeSeason).toBeUndefined();
  });

  it("is remembered with an own theme made from it, too", () => {
    const before = after(mine(), (s) => { s.themes!.push({ id: "own-xmas", name: "Mein Fest", values: { ...packValues(packById("xmas")), accent: "#ffffff" } }); });
    expect(before.settings.beforeSeason).toBeUndefined();
    const now = after(before, (s) => applyTheme(s, s.themes!.at(-1)!.values));
    expect(now.settings.beforeSeason).toEqual({ look: currentValues(before.settings) });
  });

  it("is remembered for each view with a theme of its own, also that it had none", () => {
    const set = (views: Settings["modeThemes"]) => (s: Settings) => { s.modeThemes = { ...s.modeThemes, ...views }; };
    const now = after(mine(), set({ gaming: "preset:xmas" }), set({ media: "preset:xmas:light" }));
    expect(now.settings.beforeSeason).toEqual({ views: { gaming: "preset:cyber", media: "" } });
    // The other brightness of it keeps the first one; another theme, or none, ends it.
    const light = after(now, set({ gaming: "preset:xmas:light" }), set({ media: "preset:xmas" }));
    expect(light.settings.beforeSeason).toEqual(now.settings.beforeSeason);
    expect(after(now, set({ gaming: "preset:bear" })).settings.beforeSeason).toEqual({ views: { media: "" } });
    expect(after(now, (s) => { s.modeThemes = {}; }).settings.beforeSeason).toBeUndefined();
    // Together with the whole app's.
    expect(after(now, xmas()).settings.beforeSeason).toEqual({ look: currentValues(mine().settings), views: { gaming: "preset:cyber", media: "" } });
  });
});

describe("the end of the season", () => {
  const mine = () => validateProfile(profile034());

  it("brings the whole look back: accent, picture, fonts, cards", () => {
    const before = mine();
    const back = over(after(before, xmas(), (s) => { s.accent = "#d1394a"; s.radius = 4; s.fontFamily = "Candara"; delete s.colors; }));
    expect(currentValues(back)).toEqual(currentValues(before.settings));
    expect(back.backgroundMedia).toEqual(profile034().settings.backgroundMedia);
    expect([back.style, back.accent, back.fontFamily, back.clockFont, back.cardStyle]).toEqual(["ocean", "#4fc3f7", "Bahnschrift", "Consolas", "outline"]);
    // Nothing else of the profile moved.
    expect({ ...back, ...before.settings }).toEqual(before.settings);
  });

  it("keeps the brightness of now, with the theme's own accent for it, and an accent of the person's own", () => {
    for (const [was, now] of [["dark", "light"], ["light", "dark"], ["dark", "dark"]] as const) {
      const before = after(defaultProfile(), (s) => applyStyle(s, "bear", was));
      const back = over(after(before, xmas(), (s) => applyScheme(s, now)));
      expect([back.style, resolveDecor(back.style, back.decor).scheme, back.accent], `${was} to ${now}`).toEqual(["bear", now, packById("bear").accent[now]]);
      const own = over(after(before, (s) => { s.accent = "#123456"; }, xmas(), (s) => applyScheme(s, now)));
      expect([own.accent, resolveDecor(own.style, own.decor).scheme]).toEqual(["#123456", now]);
    }
  });

  it("keeps the personal preferences of now: particles' amount, motion, touch feedback, mascot, card decoration", () => {
    const before = after(defaultProfile(), (s) => { applyStyle(s, "winter"); s.decor = { ...s.decor, particles: "stars", amount: 1, feedback: "off", mascot: false }; });
    // During the season: more particles, calm motion, no card decoration. (The particles themselves belong to the look.)
    const back = over(after(before, xmas(), (s) => { s.decor = { ...s.decor, amount: 3, motion: 1, cardDecor: false, particles: "hearts" }; }));
    expect(back.decor).toEqual({ particles: "stars", amount: 3, motion: 1, cardDecor: false, feedback: "off", mascot: false });
    // An own theme brings no preferences: those from before are back with the look.
    const own = over(after(before, xmas(), (s) => applyTheme(s, packValues(packById("xmas")))));
    expect(own.decor).toEqual(before.settings.decor);
  });

  it("shows Ember in the brightness of now when nothing was remembered, or nothing valid", () => {
    for (const scheme of ["dark", "light"] as const) for (const kept of [undefined, null, 7, "ember", { look: { style: "winter" } }, { look: packValues(packById("xmas")) }]) {
      const saved = defaultProfile();
      applyStyle(saved.settings, "xmas", scheme);
      saved.settings.decor = { ...saved.settings.decor, amount: 3, feedback: "ripple" };
      (saved.settings as { beforeSeason?: unknown }).beforeSeason = kept;
      const { profile, repairs } = loadRepairedProfile(saved);
      expect(repairs, "never counted as a repair").toEqual([]);
      const back = over(profile), ember = packValues(packById("ember"), scheme);
      expect({ ...currentValues(back), decor: undefined }).toEqual({ ...ember, decor: undefined });
      expect([resolveDecor(back.style, back.decor).scheme, back.decor?.amount, back.decor?.feedback]).toEqual([scheme, 3, "ripple"]);
    }
  });

  it("changes only the background when only that was Christmas: the one from before, and what was set since stays", () => {
    const before = mine();
    const back = over(after(before, room, (s) => { s.accent = "#d1394a"; s.radius = 4; s.backgroundDim = .6; }));
    expect(currentValues(back)).toEqual({ ...currentValues(before.settings), accent: "#d1394a", radius: 4 });
    // Nothing remembered: the picture that belongs to the theme.
    const saved = defaultProfile();
    applyStyle(saved.settings, "bear", "light");
    Object.assign(saved.settings, { background: "xmas", radius: 4 });
    const own = over(validateProfile(saved));
    expect([own.style, own.background, own.radius, own.accent]).toEqual(["bear", "bearwood", 4, packById("bear").accent.light]);
  });

  it("brings the look from before back as a whole when another theme came with that picture", () => {
    const before = mine();
    const back = over(after(before, room, (s) => applyTheme(s, { ...packValues(packById("cozy")), background: "xmas" })));
    expect(currentValues(back)).toEqual({ ...currentValues(before.settings), decor: { ...before.settings.decor, scheme: undefined }, accent: "#4fc3f7" });
    expect(back.style).toBe("ocean");
  });

  it("changes the motif under a picture of the person's own, which stays, and says nothing", () => {
    const now = after(mine(), (s) => { s.background = "xmas"; });
    expect(seasonNews(now, january)).toBe("");
    const back = over(now);
    expect([back.background, back.backgroundMedia]).toEqual(["ocean", now.settings.backgroundMedia]);
    // Also when that was the look from before.
    const later = over(after(now, xmas()));
    expect([later.style, later.background, later.backgroundMedia]).toEqual(["ocean", "ocean", now.settings.backgroundMedia]);
  });

  it("gives each view its theme from before, or none", () => {
    const now = after(mine(), (s) => { s.modeThemes = { gaming: "preset:xmas", media: "preset:xmas:light", standby: "preset:xmas", discord: "preset:winter" }; });
    const back = over(now);
    expect(back.modeThemes).toEqual({ gaming: "preset:cyber", standby: "theme-own-1", discord: "preset:winter" });
    expect(currentValues(back)).toEqual(currentValues(now.settings));
    // The theme from before was deleted meanwhile, or what was remembered says nothing: none.
    const gone = after(now, (s) => { s.themes = s.themes!.filter((theme) => theme.id !== "theme-own-1"); });
    expect(over(gone).modeThemes).toEqual({ gaming: "preset:cyber", discord: "preset:winter" });
    const saved = mine();
    saved.settings.modeThemes = { gaming: "preset:xmas" };
    expect(over(validateProfile(saved)).modeThemes).toEqual({});
  });

  it("keeps the person's own themes made from it, and a view that used one gets its theme from before", () => {
    const now = after(mine(), (s) => { s.themes!.push({ id: "own-xmas", name: "Mein Fest", values: packValues(packById("xmas"), "light") }); }, (s) => { s.modeThemes = { ...s.modeThemes, gaming: "own-xmas" }; });
    expect(now.settings.beforeSeason).toEqual({ views: { gaming: "preset:cyber" } });
    const back = over(now);
    expect(back.themes?.map((theme) => theme.id)).toEqual(["theme-own-1", "theme-own-2", "own-xmas"]);
    expect(back.modeThemes).toEqual(mine().settings.modeThemes);
  });

  it("does nothing during the season, and nothing for a profile without the theme", () => {
    const now = after(mine(), xmas(), (s) => { s.modeThemes = { gaming: "preset:xmas" }; }), copy = structuredClone(now);
    for (const day of [new Date(2026, 11, 1), december, new Date(2027, 0, 6, 23, 59, 59, 999)]) {
      expect(seasonNews(copy, day)).toBeUndefined();
      expect(endSeason(copy, day)).toBe(false);
    }
    expect(copy).toEqual(now);
    const other = mine();
    expect([seasonNews(other, july), endSeason(other, july)]).toEqual([undefined, false]);
    expect(other).toEqual(mine());
    expect(endSeason(copy, january)).toBe(true);
  });

  it("says so, in both languages, and that the look from before is back only when it is", () => {
    const now = after(mine(), xmas()), bare = structuredClone(now);
    delete bare.settings.beforeSeason;
    const view = after(mine(), (s) => { s.modeThemes = { gaming: "preset:xmas" }; });
    expect(seasonNews(now, january)).toBe("Das Weihnachts-Theme ist bis zum 1. Dezember in der Pause. Dein vorheriges Design ist wieder da.");
    expect(seasonNews(view, january)).toBe(seasonNews(now, january));
    expect(seasonNews(bare, january)).toBe("Das Weihnachts-Theme ist bis zum 1. Dezember in der Pause.");
    setLanguage("en");
    try { expect(seasonNews(now, january)).toBe("The Christmas theme is taking a break until 1 December. Your previous design is back."); }
    finally { setLanguage("de"); }
  });
});

describe("what is remembered in a profile", () => {
  it("is dropped when it is not valid or counts no more, never an error and never a repair", () => {
    const look = currentValues(profile034().settings), views = { gaming: "preset:cyber" };
    const wrong: [string, unknown][] = [["nothing", null], ["a number", 7], ["a text", "winter"], ["a list", []], ["empty", {}], ["a look without colours", { look: { style: "winter" } }],
      ["a look of the season", { look: packValues(packById("xmas")) }], ["an address of someone else", { look: { ...look, backgroundMedia: { type: "image", url: "https://evil.example/a.png", name: "a" } } }],
      ["views as a text", { views: "gaming" }], ["an unknown view", { views: { kitchen: "preset:cyber" } }], ["a view that shows something else", { views: { media: "preset:cyber" } }],
      ["an unknown theme", { views: { gaming: "preset:carnival" } }], ["a theme of the season", { views: { gaming: "preset:xmas:light" } }], ["a number as a theme", { views: { gaming: 7 } }]];
    for (const [what, kept] of wrong) {
      const saved = profile034();
      applyStyle(saved.settings, "xmas");
      Object.assign(saved.settings, { modeThemes: { gaming: "preset:xmas" }, beforeSeason: kept });
      expect(validateProfile(saved).settings, what).not.toHaveProperty("beforeSeason");
      const { profile, repairs } = loadRepairedProfile(saved);
      expect([profile.settings.beforeSeason, repairs], what).toEqual([undefined, []]);
    }
    // One half valid: that one stays. And without the theme there is nothing to remember.
    const saved = profile034();
    applyStyle(saved.settings, "xmas");
    Object.assign(saved.settings, { modeThemes: { gaming: "preset:xmas" }, beforeSeason: { look, views: { gaming: "preset:carnival" } } });
    expect(validateProfile(saved).settings.beforeSeason).toEqual({ look });
    saved.settings.beforeSeason = { look: { ...look, radius: 999 }, views };
    expect(validateProfile(saved).settings.beforeSeason).toEqual({ views });
    applyStyle(saved.settings, "winter");
    saved.settings.modeThemes = {};
    expect(validateProfile(saved).settings).not.toHaveProperty("beforeSeason");
  });

  it("goes into a backup as it is, and into a profile for sharing without the person's own picture", () => {
    const now = after(validateProfile(profile034()), xmas());
    expect(JSON.parse(JSON.stringify(now)).settings.beforeSeason.look.backgroundMedia).toEqual(profile034().settings.backgroundMedia);
    const shared = validateProfile(shareableProfile(now));
    expect(shared.settings.beforeSeason?.look?.style).toBe("ocean");
    expect(JSON.stringify(shared)).not.toContain("demo-0123456789abcdef");
  });
});
