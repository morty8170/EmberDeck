// The games card on a phone or tablet: pictures with their names in the shared list, a tap starts a game only with the
// right, and the game being played with its picture in a place of its own and as many whole values as the card holds – in
// both languages and text sizes. Invented games.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { coverCache } from "../artworkCache";
import { newDeviceLayout } from "../deviceLayouts";
import { nameWidth } from "../evenRow";
import { setLanguage } from "../i18n";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { ControlMode, Snapshot } from "../types";
import { DeviceLaunchContext, RefusalTextContext } from "../widgetContext";
import { GameWidget } from "./Games";
import { gamesOn, playingValues } from "./GamesDirect";
import { coverFace, playingPlan, type PlayingPlan, type PlayingValue } from "./gamesPlan";
import { listFit } from "./direct/FitList";
import { flow, lettersOf } from "./direct/lines";

const fps = { value: 144.4, low1: 118, low01: 97, frameTime: 6.94, frames: [6.8, 7, 6.9, 14, 6.9], status: null, needsPermission: false };
const playing = (more: Partial<NonNullable<Snapshot["fps"]>> = {}) => ({ ...emptySnapshot, game: { title: "Demo Racer", source: "Steam", artwork: "https://example.com/hero.jpg" }, fps: { ...fps, ...more } }) as unknown as Snapshot;
const library = ["Demo Racer", "Demo Quest", "Demo Builder"].map((title, i) => ({ id: `steam:${i}`, title, source: "Steam", lastPlayed: 1_700_000_000 - i }));

/** The games card of `width` × `height` px on a phone. */
async function show({ snapshot = emptySnapshot, games = library, width = 340, height = 260, launch = true, controlMode = "auto", role = "remote" }:
  { snapshot?: Snapshot; games?: typeof library; width?: number; height?: number; launch?: boolean; controlMode?: ControlMode; role?: HostRole } = {}) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [{ ...newDeviceLayout("phone", "Gerät"), controlMode }];
  profile.settings.games = { ...profile.settings.games, favorites: ["steam:1"] } as typeof profile.settings.games;
  fakeDeck.reset({ profile, snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "games.library" ? games : null);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<div className="app"><div className="grid-stack-item-content"><header className="widget-title-bar" /><div className="widget-body">
    <RefusalTextContext.Provider value={() => "Am PC freigeben."}><DeviceLaunchContext.Provider value={launch}><GameWidget /></DeviceLaunchContext.Provider></RefusalTextContext.Provider>
  </div></div></div>);
}
/** Cells of the devices' grids (cell width and height in px, columns, rows). */
const grids = [[58, 56, 6, 12], [61, 47, 6, 12], [67, 67, 6, 12], [53, 41, 12, 6], [73, 60, 12, 6], [129, 94, 6, 12], [104, 107, 12, 6], [168, 152, 12, 6]];
/** Runs `check` for what `of` makes of every card and of the same one a cell wider and a cell higher. */
function eachStep<T>(of: (card: { width: number; height: number }) => T, check: (smaller: T, larger: T, card: { width: number; height: number }, at: string) => void, on = grids) {
  for (const [cw, ch, cols, rows] of on) {
    const card = (w: number, h: number) => ({ width: w * cw - 12, height: h * ch - 12 }), known = new Map<string, T>();
    const get = (w: number, h: number) => { const at = `${w}x${h}`; if (!known.has(at)) known.set(at, of(card(w, h))); return known.get(at)!; };
    for (let w = 3; w <= cols; w++) for (let h = 2; h <= rows; h++) for (const [W, H] of [[w + 1, h], [w, h + 1]])
      if (W <= cols && H <= rows) check(get(w, h), get(W, H), card(w, h), `${w}x${h} → ${W}x${H} of ${cw} × ${ch}`);
  }
}
/** The text size `scale` on a card: small cards limit it (design/cardText.css). */
const textOn = (scale: number, { width, height }: { width: number; height: number }) => Math.min(scale, width < 190 || height < 130 ? 1.08 : width < 260 || height < 180 ? 1.2 : Infinity);
const cells = () => [...document.querySelectorAll<HTMLElement>(".fit-list .fit-cell")];
const sheet = () => document.querySelector<HTMLElement>(".widget-sheet");

beforeEach(() => { localStorage.clear(); coverCache.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); asRole("panel"); });

describe("the library", () => {
  const titles = ["Skyline Drift", "Lantern Woods", "Rune", "The Long Dark Road to Somewhere", "Counterfactual: Reckoning", "Tide Runner II", "Orchard", "Moonlight Harbor"];
  const words = (count: number) => Array.from({ length: count }, (_, i) => ({ title: titles[i % 8], note: ["Heute gespielt", "Vor 3 Tagen", "Steam"][i % 3] }));
  /** The list on a card, and how its games stand: its padding and title line as measured. */
  const shown = (card: { width: number; height: number }, count: number, scale = 1) => {
    const low = card.height <= 124, { wall, spec, face } = gamesOn(card, words(count), { scale });
    const fit = listFit({ width: card.width - (low ? 20 : card.width < 260 ? 22 : 34), height: card.height - (low ? card.height < 91 ? 12 : 16 : card.height < 180 ? 44 : 62) }, count, spec, scale, !low);
    return { ...fit, wall, face: face({ width: fit.width / scale, height: fit.height / scale, badge: fit.more === "card" }) };
  };

  it("shows the covers whole, all with their names beside or below them or all without", () => {
    const face = (width: number, height: number, games: ReturnType<typeof words> = words(3), alone = false) => coverFace({ width, height }, games, { alone });
    expect(face(150, 60)).toMatchObject({ form: "side", cover: { width: 40, height: 60 } });
    expect(face(100, 260)).toMatchObject({ form: "top", cover: { width: 100, height: 150 }, noted: true });
    // A place of nearly the cover's shape is filled, any other shows it whole.
    expect(face(71, 101)).toMatchObject({ form: "bare", cover: { width: 71, height: 101 } });
    expect(face(80, 100).cover.width).toBeCloseTo(100 / 1.5);
    // One name with a word too long for its place: smaller letters for all, then "…" in that one – never a cover without its
    // name between others that have theirs.
    const long = [...words(3), { title: "Counterfactual", note: "" }];
    expect(face(80, 150, long)).toMatchObject({ form: "top", letters: 12 });
    expect(face(62, 150, long)).toMatchObject({ form: "top", letters: 12 });
    // Room for one line below the covers is enough.
    expect(face(62, 117, long)).toMatchObject({ form: "top" });
    // The only game always has its name in words, a long one in as many lines as there are.
    expect(face(132, 107, words(1), true)).toMatchObject({ form: "side" });
    expect(face(150, 300, words(1), true)).toMatchObject({ form: "top", noted: true });
    const road = [{ title: "The Long Dark Road to Somewhere", note: "Steam" }];
    for (const [width, height] of [[134, 105], [134, 142], [134, 193], [220, 90]]) expect(face(width, height, road, true).lines, `${width} × ${height}`).toBeGreaterThan(1);
    // The number of the others ends the line under the only one there is room for.
    expect(coverFace({ width: 118, height: 50 }, words(1), { alone: true, more: "+19" })).toMatchObject({ form: "side", tall: 50 });
  });

  it("has room for the line under a name as it is drawn: in at least 12 px, however small the text size", () => {
    // (gamesDirect.css .game-note: max(12px, 12px × text size), 1.4 high. A new phone starts at 90 %.)
    const games = words(3), note = Math.max(...games.map((game) => nameWidth(game.note, 1) * 1.05)) * 12;
    for (const scale of [.7, .9, 1]) for (let width = 80; width <= 240; width += 2) for (let height = 60; height <= 260; height += 5) {
      const { form, cover, letters, lines, noted } = coverFace({ width: width / scale, height: height / scale }, games, { scale }), at = `${form}, ${width} × ${height} px at ${scale}`;
      if (!noted) continue;
      expect(note, at).toBeLessThanOrEqual(form === "side" ? width - (cover.width + 16) * scale + .1 : width);
      expect(lines * letters * scale * 1.25 + 12 * 1.4, at).toBeLessThanOrEqual((form === "side" ? height : height - (cover.height + 8) * scale) + .1);
    }
  });

  it("writes the name on the plate of a game without a cover, the sign above it only where it leaves the name its room", () => {
    const plain = words(5).map((game) => ({ ...game, plain: true }));
    const small = coverFace({ width: 71, height: 101 }, plain.slice(0, 3)), narrow = coverFace({ width: 58, height: 77 }, plain.slice(0, 3)), large = coverFace({ width: 120, height: 180 }, plain.slice(0, 3));
    expect(small).toMatchObject({ form: "bare", lines: 2, sign: true });
    expect(narrow).toMatchObject({ form: "bare", sign: true });
    expect(large).toMatchObject({ sign: true });
    // A long name takes up to three lines and the whole plate, which is as wide as its longest word.
    expect(coverFace({ width: 90, height: 96 }, plain.slice(3, 4))).toMatchObject({ form: "bare", lines: 3 });
    expect(coverFace({ width: 90, height: 77 }, plain.slice(3, 4))).toMatchObject({ form: "bare", sign: false });
    const word = coverFace({ width: 130, height: 90 }, plain.slice(4, 5));
    expect(word.plate).toBeGreaterThan(word.cover.width);
  });

  it("shows more games on a larger card, large enough to tell apart, and never fewer than on a smaller one", () => {
    // The smallest card: one whole cover with its name beside it.
    expect(shown({ width: 147, height: 70 }, 20)).toMatchObject({ shown: 1, face: { form: "side" } });
    expect(shown({ width: 340, height: 262 }, 20).shown).toBe(8);
    expect(shown({ width: 340, height: 560 }, 20).shown).toBeGreaterThanOrEqual(16);
    expect(shown({ width: 800, height: 90 }, 20)).toMatchObject({ rows: 1 });
    for (const count of [1, 2, 3, 5, 8, 20, 60]) for (const scale of [1, 1.48]) eachStep((card) => shown(card, count, textOn(scale, card)), (a, b, card, step) => {
      const at = `${count} games at ${scale}, ${step}`, text = textOn(scale, card), { form, cover, tall } = a.face;
      expect(a.shown, at).toBeGreaterThan(0);
      expect(b.shown, at).toBeGreaterThanOrEqual(a.shown);
      // A cover without its name is large enough to be recognised, and nothing is larger than its place.
      if (form === "bare") expect(cover.width * text, at).toBeGreaterThanOrEqual(49.5);
      // With room for a line of its letters below it, it has its name.
      if (form === "bare") expect(a.height / text - cover.height, at).toBeLessThan(8 + 1.25 * Math.max(11, 12 / text) + .5);
      expect(Math.max(cover.width * text - a.width, tall * text - a.height), at).toBeLessThanOrEqual(.5);
      expect([a.cols, form], at).toEqual([a.wall.cols, a.wall.form]);
    });
  });

  it("starts a game with a tap where the device may, and says when it was played", async () => {
    await show();
    // Favourites first.
    expect(cells().map((cell) => cell.querySelector("strong")?.textContent)).toEqual(["Demo Quest", "Demo Racer", "Demo Builder"]);
    expect(cells()[0].querySelector(".game-star")).not.toBeNull();
    expect(cells()[1].querySelector(".game-star")).toBeNull();
    const button = cells()[1];
    expect(button.getAttribute("aria-label")).toMatch(/^Demo Racer starten\. /);
    await click(button);
    expect(cells()[1].querySelector("[data-said]")?.textContent).toBe("Startet …");
    expect(sheet()).toBeNull();
  });

  it("says in words how many more there are on a card for one, and names every game without a cover", async () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `steam:${i}`, title: `Demo ${i}`, source: "Steam", lastPlayed: 1_700_000_000 - i }));
    await show({ games: many, width: 143, height: 63 });
    expect(cells()).toHaveLength(1);
    expect(cells()[0].querySelector(".game-note")?.textContent).toMatch(/\+19$/);
    expect(cells()[0].querySelector(".game-face i")).toBeNull();
    cleanup();
    await show({ games: many, width: 230, height: 99 });
    expect(cells().length).toBeGreaterThan(1);
    for (const cell of cells()) expect(cell.querySelector(".game-face[data-plate] strong")?.textContent).toMatch(/^Demo \d/);
  });

  it("without the right shows the game and the way to it instead of starting", async () => {
    await show({ launch: false });
    expect(queryByRole("button", /starten/)).toBeNull();
    await click(cells()[1]);
    expect(sheet()?.querySelector("h2")?.textContent).toBe("Demo Racer");
    expect(sheet()?.textContent).toContain("Am PC freigeben.");
    expect(document.querySelector("[data-said]")).toBeNull();
  });

  it("looks the same with “Knöpfe wie am PC”: its pictures are its buttons", async () => {
    await show({ controlMode: "buttons" });
    expect(cells()).toHaveLength(3);
    expect(document.querySelector(".game-tile")).toBeNull();
  });

  it("without a game says so calmly; one is added only on the PC", async () => {
    await show({ games: [] });
    expect(document.querySelector(".device-empty strong")?.textContent).toBe("Keine Spiele gefunden");
    expect(queryByRole("button")).toBeNull();
    cleanup();
    await show({ games: [], role: "panel" });
    expect(document.querySelector(".device-empty")).toBeNull();
    expect(getByRole("button", "Spiel selbst hinzufügen")).toBeTruthy();
  });

  it("is the panel's own list on the PC", async () => {
    await show({ role: "panel" });
    expect(document.querySelectorAll("button.game-tile")).toHaveLength(3);
    expect(document.querySelector(".fit-list")).toBeNull();
  });

  // (deviceCovers.tsx: only a phone or tablet has the limits that make it wait.)
  it.each(["panel", "preview"] as const)("asks for all its covers at once on the PC (%s)", async (role) => {
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `steam:${i}`, title: `Demo ${i}`, source: "Steam", lastPlayed: 1_700_000_000 - i }));
    await show({ games: many, role, width: 490, height: 250 });
    if (role === "preview") await click([...document.querySelectorAll("button")].find((button) => /^\+\d+/.test(button.textContent ?? ""))!);
    expect(fakeDeck.actions.run.mock.calls.filter(([method]) => method === "games.cover").map(([, args]) => (args as { id: string }).id).sort()).toEqual(many.map(({ id }) => id).sort());
  });
});

describe("the game being played", () => {
  it("shows its picture, its name and how it runs; a tap opens all of it", async () => {
    await show({ snapshot: playing(), width: 340, height: 380 });
    const card = getByRole("button", "Demo Racer – Details. 144 FPS");
    expect(card.querySelector("img")?.getAttribute("src")).toBe("https://example.com/hero.jpg");
    expect(card.querySelector("strong")?.textContent).toBe("Demo Racer");
    expect([...card.querySelectorAll(".game-now-values > span")].map((v) => v.textContent)).toEqual(["144FPS", "1181\u202f% Low", "970,1\u202f% Low", "6,9msFrametime"]);
    expect(card.querySelector("polyline")).not.toBeNull();
    await click(card);
    expect(sheet()?.querySelector("h2")?.textContent).toBe("Demo Racer");
    expect(sheet()?.querySelector(".widget-sheet-head, header")?.textContent).toContain("Du spielst · Steam");
    expect([...sheet()!.querySelectorAll("dl > div")].map((v) => v.textContent)).toEqual(["FPS144", "1\u202f% Low118", "0,1\u202f% Low97", "Frametime6,9 ms"]);
  });

  it("says why there is no frame rate: in words where they fit, else as a dash with the words in the sheet", async () => {
    const status = "FPS-Messung nicht verfügbar.";
    await show({ snapshot: playing({ value: null, status }), width: 340, height: 260 });
    expect(document.querySelector(".game-now-why")?.textContent).toBe(status);
    expect(document.querySelector(".game-now-values")).toBeNull();
    cleanup();
    await show({ snapshot: playing({ value: null, status }), width: 147, height: 70 });
    expect(document.querySelector(".game-now-values")?.textContent).toBe("–FPS");
    await click(getByRole("button", `Demo Racer – Details. ${status}`));
    expect(sheet()?.textContent).toContain(status);
  });

  it("without a wide picture shows the cover, or its plate", async () => {
    await show({ snapshot: { ...playing(), game: { id: "demo:1", title: "Demo Racer", source: "Epic" } } as unknown as Snapshot, width: 160, height: 267 });
    expect(document.querySelector(".game-now-art")).toBeNull();
    expect(document.querySelector(".game-now-picture .game-initials")?.textContent).toBe("DR");
  });

  it("does not claim a frame rate while it is not known", async () => {
    await show({ snapshot: playing({ value: null }) });
    expect(document.querySelector(".game-now-values")).toBeNull();
    expect(document.querySelector(".game-now-why")?.textContent).toBe("Steam");
  });

  it("writes the numbers in the language's own way", () => {
    expect(playingValues(fps).map(({ value }) => value)).toEqual(["144", "118", "97", "6,9"]);
    setLanguage("en");
    expect(playingValues(fps).map(({ label, value }) => `${label} ${value}`)).toEqual(["FPS 144", "1% low 118", "0.1% low 97", "Frame time 6.9"]);
    expect(playingValues({ ...fps, value: null })).toEqual([]);
    expect(playingValues(undefined)).toEqual([]);
  });

  /** The line above the name. */
  const say = { de: "Du spielst", en: "You are playing" };
  /** Whether everything a plan shows has room beside, below or, without a wide picture, next to its picture. */
  const fits = (fit: PlayingPlan, card: { width: number; height: number }, values: PlayingValue[], at: string) => {
    const { place, picture, form, small, pad, above } = fit, right = place === "right", corner = place === "corner";
    expect(fit.values, at).toBeGreaterThan(0);
    expect(Math.min(small, fit.name - 1), at).toBeGreaterThanOrEqual(12);
    expect(fit.value, at).toBeGreaterThanOrEqual(18);
    // The picture has a place of its own: a cover nearly whole, else a good part of the wide picture.
    const shape = picture.width / picture.height, seen = (whole: number) => Math.min(shape / whole, whole / shape);
    expect(fit.poster ? seen(2 / 3) >= .78 && picture.width >= 28 : seen(3.1) >= .275 && picture.height >= 40, `${at}, picture ${picture.width} × ${picture.height}`).toBe(true);
    if (!corner) expect(right ? picture.height : picture.width, at).toBe(right ? card.height : card.width);
    // Name, numbers and labels have room in what is left.
    const wide = card.width - 2 * pad - (right ? picture.width : 0), high = right ? card.height - 2 * above : corner ? card.height - 2 * above - pad : card.height - picture.height - above * 1.6;
    const number = values.slice(0, fit.values).map(({ value, unit }, i) => nameWidth(value, 1) * (i ? fit.rest : fit.value) + (unit ? nameWidth(unit, 1) * small : 0)), label = values.slice(0, fit.values).map((value) => nameWidth(value.label, 1) * small);
    const across = { row: () => number.reduce((sum, n, i) => sum + Math.max(n, label[i]), 0), flat: () => number.reduce((sum, n, i) => sum + Math.max(n, label[i]), 0), inline: () => number.reduce((sum, n, i) => sum + n + label[i], 0),
      lines: () => Math.max(...number.map((n, i) => n + label[i])), columns: () => Math.max(number[0] + label[0], ...number.slice(1).map((n, i) => Math.max(n, label[i + 1]) * (number.length - 1))) }[form]();
    expect(across, at).toBeLessThanOrEqual(wide + .5);
    const block = fit.value * 1.2 + { row: small * 1.2, flat: small * 1.2, inline: 0, lines: (fit.values - 1) * small * 1.55, columns: small * .5 + (fit.rest + small) * 1.2 }[form], name = fit.lines * fit.name * 1.2 + (fit.head ? small * 1.6 : 0), course = fit.curve && fit.curve + small * 1.8;
    expect(form === "flat" ? Math.max(block, name) : corner ? Math.max(picture.height, name) + block + course : block + fit.apart + name + course, at).toBeLessThanOrEqual(high + 1);
  };

  it("fits every card in both languages and text sizes: whole numbers beside a picture that is recognised; a larger card never shows less", () => {
    const usual = "Demo Racer", long = "Demo Quest: The Long Journey of the Lighthouse Keeper", many = { ...fps, value: 1204, low1: 1003, low01: 866, frameTime: 33.3 };
    for (const lang of ["de", "en"] as const) for (const [rates, title, scale] of [[fps, usual, 1], [many, long, 1], [fps, usual, 1.48], [many, usual, 1.48]] as const) {
      setLanguage(lang);
      const values = playingValues(rates);
      eachStep((card) => playingPlan(card, title, values, { scale: textOn(scale, card), say: say[lang] }), (fit, more, card, step) => {
        const at = `${lang} ${title} ${rates.value} at ${scale}: ${step}`;
        fits(fit, card, values, at);
        expect(more.values, at).toBeGreaterThanOrEqual(fit.values);
        expect(+more.head, at).toBeGreaterThanOrEqual(+fit.head);
        expect(more.curve > 0 || !fit.curve, at).toBe(true);
      }, grids.filter((_, i) => i !== 1 && i !== 2 && i !== 7));
    }
  });

  it("shows a name of usual length whole wherever it has room, in letters that shrink only for that", () => {
    // About as wide as the letters of the cards are.
    const em = (text: string) => nameWidth(text, 1) * .94;
    for (const lang of ["de", "en"] as const) for (const scale of [1, 1.06, 1.48]) for (const wide of [true, false]) {
      setLanguage(lang);
      const values = playingValues(fps), of = (title: string) => (card: { width: number; height: number }) => playingPlan(card, title, values, { scale: textOn(scale, card), say: say[lang], em, wide });
      eachStep(of("Skyline Drift"), (fit, more, card, step) => {
        const at = `${lang} at ${scale}, wide ${wide}: ${step}`, room = fit.place === "right" ? card.width - fit.picture.width - 2 * fit.pad : fit.place === "corner" ? card.width - fit.picture.width - 2 * fit.pad - Math.max(10, fit.pad) : card.width - 2 * fit.pad;
        expect([fit.read, more.read], at).toEqual([1, 1]);
        if (fit.form !== "flat") expect(flow("Skyline Drift", room / fit.name, lettersOf(1, em)).lines.length, at).toBeLessThanOrEqual(fit.lines);
        if (card.width >= 180) expect(fit.name, at).toBeGreaterThanOrEqual(14 * Math.min(1.08, textOn(scale, card)));
        // "You are playing" with its sign stands in one line above the name or not at all; a larger card keeps it.
        if (fit.head) expect((em(say[lang]) + 1.65) * fit.small, at).toBeLessThanOrEqual(room);
        expect(+more.head, at).toBeGreaterThanOrEqual(+fit.head);
      }, [...grids, [52, 38, 12, 6]]);
      // One number more never costs a part of a name that a smaller card shows whole.
      eachStep(of("Orchard Keepers 2"), (fit, more, _, step) => expect(more.read, `${lang} at ${scale}, wide ${wide}: ${step}`).toBeGreaterThanOrEqual(fit.read), [...grids, [52, 38, 12, 6]]);
    }
  });

  it("measures the name and the numbers in the weight they are drawn in", () => {
    // Many fonts have no weight between: the next heavier one is wider, and a name that was reckoned to fit ended in "…".
    const css = readFileSync(join(__dirname, "gamesDirect.css"), "utf8"), letters = readFileSync(join(__dirname, "cardLetters.ts"), "utf8");
    const weight = (rule: RegExp) => Number(rule.exec(css)?.[1]), measured = (name: string) => Number(new RegExp(`${name}: rulerOf\\(font, (\\d+)\\)`).exec(letters)?.[1]);
    expect(weight(/\.game-now-name \{[^]*?& > strong \{[^}]*?font-weight: (\d+)/)).toBe(measured("em"));
    expect(weight(/\.game-now-values \{[^]*?& b \{[^}]*?font-weight: (\d+)/)).toBe(measured("bold"));
  });

  it("puts the picture above the text on a high card, beside it on a wide one, and words in place of the numbers only where they fit", () => {
    const values = playingValues(fps), of = (width: number, height: number, more = {}): PlayingPlan => playingPlan({ width, height }, "Demo Racer", values, more);
    expect(of(160, 267)).toMatchObject({ place: "top", poster: false, values: 4 });
    expect(of(336, 269)).toMatchObject({ place: "right", poster: true, values: 4 });
    expect(of(600, 180)).toMatchObject({ place: "right", poster: false, values: 4 });
    const words = (width: number, height: number) => playingPlan({ width, height }, "Demo Racer", [], { why: "FPS-Messung nicht verfügbar, weil das Recht dazu fehlt." });
    expect(words(336, 269)).toMatchObject({ values: 0, words: true });
    expect(words(145, 65).words).toBe(false);
  });

  it("shows how a game runs on the lowest card, too, and without a wide picture the whole cover, small beside the name where it has no other place", () => {
    const values = playingValues(fps), of = (width: number, height: number): PlayingPlan => playingPlan({ width, height }, "Demo Racer", values, { wide: false });
    for (const [width, height] of [[143, 63], [143, 58], [195, 63], [248, 63]]) for (const wide of [true, false]) {
      const plan = playingPlan({ width, height }, "Demo Racer", values, { wide });
      expect(plan, `${width} × ${height}`).toMatchObject({ place: "right" });
      fits(plan, { width, height }, values, `${width} × ${height}`);
    }
    expect(of(160, 267)).toMatchObject({ place: "corner", poster: true, values: 4 });
    expect(of(336, 269)).toMatchObject({ place: "right", poster: true, values: 4 });
    eachStep((card) => playingPlan(card, "Demo Racer", values, { wide: false }), (fit, more, card, step) => {
      expect(fit.poster, step).toBe(true);
      fits(fit, card, values, step);
      expect(more.values, step).toBeGreaterThanOrEqual(fit.values);
    }, grids.filter((_, i) => i !== 1 && i !== 2 && i !== 7));
  });

  it("gives a long name two lines before the picture above it takes all the room", () => {
    const long = "Demo Quest: The Long Journey of the Lighthouse Keeper", values = playingValues(fps);
    for (const [width, height] of [[160, 211], [160, 267], [218, 267], [276, 267]]) expect(playingPlan({ width, height }, long, values).lines, `${width} × ${height}`).toBeGreaterThan(1);
  });
});
