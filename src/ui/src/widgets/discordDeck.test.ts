// The Discord card on the PC over all its sizes: nothing is higher or wider than its room, every key has a finger's size, and
// there is a way to the servers on every card.
import { describe, expect, it } from "vitest";
import { nameWidth } from "../evenRow";
import { linesOf } from "../textWidth";
import { deckMessage, discordDeck, type DeckPlan, type DeckState } from "./discordDeck";

const known = new Map<string, number>();
const em = (text: string) => { if (!known.has(text)) known.set(text, nameWidth(text.replace(/ /g, "\u00a0"))); return known.get(text)!; };
const words: Record<string, Record<DeckState, string[]>> = {
  de: { idle: ["Mikro stumm", "Ton aus"], call: ["Mikro stumm", "Ton aus", "Gespräch verlassen"], setup: ["Anleitung und Einrichtung", "Discord öffnen"] },
  en: { idle: ["Mute mic", "Deafen"], call: ["Mute mic", "Deafen", "Leave call"], setup: ["Guide and setup", "Open Discord"] },
};
const pick = "Kanal wählen";
const sizes = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
/** From 3 × 2 cells of an 800 x 480 window to a whole page of 1920 x 1080. */
const widths = sizes(167, 1880, 49), heights = sizes(80, 980, 14);

function used(plan: DeckPlan, width: number) {
  const { keys, middle, gap, name, note, face } = plan, rows = Math.ceil(keysCount(plan) / keys.cols), keyHeight = rows * keys.height + (rows - 1) * keys.space;
  const head = !name ? 0 : plan.inline ? 1.22 * name : Math.max(face, 1.22 * name + 1.25 * note + 2), high = middle?.height ?? 0;
  if (plan.look === "stack") return { height: [head, high, keyHeight].filter(Boolean).reduce((sum, part) => sum + part + gap, -gap), width: Math.max(middle?.width ?? 0, keys.cols * keys.width + (keys.cols - 1) * keys.space) };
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
