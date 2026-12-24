// The Discord card on the PC over all its sizes: nothing is higher or wider than its room, channels stand in whole rows, and
// a larger card never shows fewer of them.
import { describe, expect, it } from "vitest";
import { nameWidth } from "../evenRow";
import { linesOf } from "../textWidth";
import { channelTiles, deckMessage, discordDeck, speakerLine, type DeckPlan, type DeckState } from "./discordDeck";

const known = new Map<string, number>();
const em = (text: string) => { if (!known.has(text)) known.set(text, nameWidth(text.replace(/ /g, "\u00a0"))); return known.get(text)!; };
const words: Record<string, Record<DeckState, string[]>> = {
  de: { idle: ["Mikro stumm", "Ton aus"], call: ["Mikro stumm", "Ton aus", "Gespräch verlassen"], setup: ["Anleitung und Einrichtung", "Discord öffnen"] },
  en: { idle: ["Mute mic", "Deafen"], call: ["Mute mic", "Deafen", "Leave call"], setup: ["Guide and setup", "Open Discord"] },
};
const pick = "Kanal wählen";
const channels = ["Lounge", "Besprechung am Montag", "Musik", "AFK", "Spieleabend", "Werkstatt", "Lange Nacht der Technik", "Gäste"];
const sizes = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
/** From 3 × 2 cells of an 800 x 480 window to a whole page of 1920 x 1080. */
const widths = sizes(167, 1880, 49), heights = sizes(80, 980, 14);

function used(plan: DeckPlan, width: number) {
  const { keys, middle, gap, name, note, face, box } = plan, rows = Math.ceil(keysCount(plan) / keys.cols), keyHeight = rows * keys.height + (rows - 1) * keys.space;
  const head = !name ? 0 : plan.inline ? 1.22 * name : Math.max(face, 1.22 * name + 1.25 * note + 2), high = middle ? middle.height + 2 * box : 0;
  if (plan.look === "stack") return { height: [head, high, keyHeight].filter(Boolean).reduce((sum, part) => sum + part + gap, -gap), width: Math.max(middle ? middle.width + 2 * box : 0, keys.cols * keys.width + (keys.cols - 1) * keys.space) };
  const aside = keys.cols * keys.width + (keys.cols - 1) * keys.space;
  return { height: Math.max(head, high, keyHeight), width: (plan.look === "row" ? plan.head + 2 * gap : keys.space) + (middle?.width ?? 0) + aside > width + 1 ? Infinity : 0 };
}
const counts = new WeakMap<DeckPlan, number>();
const keysCount = (plan: DeckPlan) => counts.get(plan)!;
function deck(width: number, height: number, state: DeckState, language = "de", finger = 44) {
  const list = words[language][state], plan = discordDeck({ width, height, finger }, state, list, em);
  // Without room for both ways to the setup only the guide's button is left.
  counts.set(plan, state === "setup" && !plan.middle && plan.keys.cols === 1 && plan.keys.height * 2 + plan.keys.space > height ? 1 : list.length);
  return plan;
}

describe("the Discord card on the PC", () => {
  it("never needs more than its room, and gives every switch the height of a finger", () => {
    const wrong: string[] = [];
    for (const language of ["de", "en"]) for (const state of ["idle", "call", "setup"] as const) for (const width of widths) for (const height of heights) {
      const plan = deck(width, height, state, language), size = `${language} ${state} ${width}x${height}`, need = used(plan, width);
      if (need.height > height + .5) wrong.push(`${size}: ${need.height.toFixed(1)} px high`);
      if (need.width > width + .5) wrong.push(`${size}: ${need.width.toFixed(1)} px wide`);
      if (plan.keys.height < 44 || plan.keys.width < 44) wrong.push(`${size}: switch ${plan.keys.width.toFixed(1)}x${plan.keys.height.toFixed(1)}`);
      if (plan.middle && plan.middle.height < 0) wrong.push(`${size}: middle`);
    }
    expect(wrong).toEqual([]);
  });

  it("shows channels in whole rows of tiles as high as a finger, the last place leads to all of them", () => {
    const wrong: string[] = [];
    for (const count of [0, 1, 2, 4, 8]) for (const width of widths) for (const height of heights) {
      const { middle } = deck(width, height, "idle"), size = `${count} channels ${width}x${height}`;
      if (!middle) { wrong.push(`${size}: no way to the channels`); continue; }
      const { cols, rows, high, shown, last, head, font } = channelTiles(middle, channels.slice(0, count), 44, em, pick);
      const room = ((middle.width + 6) / cols - 6 - 24) / font - 1.3, torn = channels.slice(0, shown).flatMap((name) => name.split(" ")).filter((word) => em(word) > room + .02);
      if (cols > 1 && torn.length) wrong.push(`${size}: ${torn} broken`);
      if (shown + last !== cols * rows || last > cols || shown > count) wrong.push(`${size}: ${shown} + ${last} in ${cols}x${rows}`);
      if (rows * high + (rows - 1) * 6 + (head ? 1.25 * head.label + 1.2 * head.line + 13 : 0) > middle.height + .5) wrong.push(`${size}: higher than its room`);
      if (high < 43.9 || font < 13) wrong.push(`${size}: ${high.toFixed(1)} px high, letters ${font.toFixed(1)}`);
    }
    expect(wrong).toEqual([]);
  });

  it("shows never fewer channels on a larger card, at most two less where the parts begin to stand beside each other", () => {
    const at = (width: number, height: number) => { const { middle, look } = deck(width, height, "idle"); return { look, shown: middle ? channelTiles(middle, channels, 44, em, pick).shown : -1 }; };
    const fewer: string[] = [];
    for (const width of widths) for (const height of heights) for (const [w, h] of [[width + 49, height], [width, height + 14]]) {
      const card = at(width, height), next = at(w, h);
      if (next.shown < card.shown - (next.look === card.look ? 0 : 2)) fewer.push(`${width}x${height} -> ${w}x${h}: ${card.shown} -> ${next.shown}`);
    }
    expect(fewer).toEqual([]);
  });

  it("keeps the familiar picture on the usual cards: two favourites and the way to the others without scrolling", () => {
    // Room of the cards 4x4, 4x3 and 6x4 of a 1540 x 720 window.
    for (const [width, height] of [[460, 339], [460, 236], [712, 339]]) {
      const plan = deck(width, height, "idle"), tiles = channelTiles(plan.middle!, channels.slice(0, 2), 44, em, pick);
      expect(plan.look).toBe("stack");
      expect(plan.name).toBeGreaterThan(0);
      expect(tiles.shown).toBe(2);
    }
    expect(channelTiles(deck(460, 339, "idle").middle!, channels.slice(0, 2), 44, em, pick).head).not.toBeNull();
    expect(deck(1468, 137, "idle").look).toBe("row");
  });

  it("writes the way to all channels in two lines, without the number or as its symbol, never cut", () => {
    const says = (width: number, height: number, count: number) => channelTiles({ width, height }, channels.slice(0, count), 44, em, pick);
    expect(says(474, 62, 8).pick).toMatchObject({ text: "Kanal wählen +6" });
    expect(says(110, 57, 8).pick).toMatchObject({ text: "Kanal wählen +8" });
    expect(says(96, 57, 8).pick).toMatchObject({ text: "Kanal wählen" });
    expect(says(62, 57, 0).pick).toBeNull();
    const cut: string[] = [];
    for (const count of [0, 2, 8]) for (const width of sizes(60, 1300, 31)) for (const height of sizes(44, 500, 19)) {
      const plan = says(width, height, count), wide = plan.last * ((width + 6) / plan.cols) - 6;
      if (plan.pick && linesOf(plan.pick.text, (wide - 24) / plan.pick.font - 1.3, em) > (plan.high < 2.4 * plan.pick.font + 10 ? 1 : 2)) cut.push(`${count} channels ${width}x${height}`);
      if (!plan.pick && wide > 120) cut.push(`${count} channels ${width}x${height}: no words`);
    }
    expect(cut).toEqual([]);
  });

  it("leaves a way to the servers in a call on every card: its name, or on a lower one the room for a fourth switch", () => {
    // DiscordPanel.tsx: the card is the button behind the name; without a name „Kanal wählen“ stands beside the switches.
    const wrong: string[] = [], seen = { name: 0, fourth: 0 };
    for (const language of ["de", "en"]) for (const width of [167, 200, 279, 317, 559, 734, 1406]) for (const height of sizes(44, 140, 3)) {
      const plan = deck(width, height, "call", language), size = `${language} ${width}x${height}`;
      if (plan.name) { seen.name++; if (plan.name < 13) wrong.push(`${size}: name ${plan.name} px`); continue; }
      seen.fourth++;
      const { keys } = discordDeck({ width, height, finger: 44 }, "call", [...words[language].call, pick], em);
      if (height >= 62) wrong.push(`${size}: no name`);
      if (width >= 200 && (keys.cols !== 4 || keys.width < 44 || keys.height < 44)) wrong.push(`${size}: ${keys.cols} switches of ${keys.width}x${keys.height}`);
    }
    expect(wrong).toEqual([]);
    expect(Math.min(seen.name, seen.fourth)).toBeGreaterThan(0);
  });

  it("gives a button its words in two lines where one is too narrow", () => {
    // Before the connection on the cards 3x6 and 3x2 of an 800 x 480 window.
    for (const [width, height] of [[167, 320], [167, 64]]) expect(deck(width, height, "setup").keys.words).toBe("beside");
    expect(deck(344, 192, "call").keys.words).toBe("beside");
  });

  it("names who speaks behind the call's name, without the word before it where that would cut the name", () => {
    const line = (width: number, names = "Alex") => speakerLine(width, deck(width, 80, "call", "en"), "Game night", names ? `Speaking: ${names}` : "4 in voice channel", names, em);
    // The cards 6x2 and 3x2 of an 800 x 480 window.
    expect(line(344)).toBe("Speaking: Alex");
    expect(line(167)).toBe("Alex");
    expect(line(167, "")).toBe("4 in voice channel");
  });

  it("says how far the setup is in letters small enough for all of it", () => {
    const text = "Die lokale Verbindung wird geprüft.";
    expect(deckMessage({ width: 480, height: 120 }, text, em)).toEqual({ font: 15, lines: 6 });
    // On the card 4x4 of an 800 x 480 window, whose middle has one line of the usual letters or two of 13 px.
    const small = deckMessage({ width: 214, height: 35 }, text, em);
    expect(small.lines).toBe(2);
    expect(linesOf(text, 214 / small.font, em)).toBe(2);
    expect(small.lines * 1.3 * small.font).toBeLessThanOrEqual(35);
  });
});
