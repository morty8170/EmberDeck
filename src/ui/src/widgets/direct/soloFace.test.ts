// The card of one switch on a phone or tablet (soloFace.ts), asked for every size a card can have, both languages and the
// person's text sizes: nothing is wider or higher than the card, no text is smaller than readable, a word never breaks,
// the state never disappears and the switches look alike.
import { describe, expect, it } from "vitest";
import { nameWidth } from "../../evenRow";
import { soloFace, type SoloFace, type SoloLine, type SoloRoom, type SoloText } from "./soloFace";

const em = (text: string, light = false) => nameWidth(text, 1) * (light ? .95 : 1);
const says = (names: string[], ...all: string[][]): SoloText[] => all.map((states) => ({ names, states, live: true }));
const switches = {
  de: [
    ...says(["Mikrofon", "Mikro"], ["Offen"], ["Stumm"], ["Nicht gefunden", "Fehlt"]), ...says(["Nicht stören", "Stille"], ["Aus"], ["Ein"]),
    ...says(["OLED-Schutz", "OLED"], ["Aus · Display 2", "Aus"], ["Läuft auf Display 2", "Ein"], ["2. Monitor fehlt", "Kein Ziel"], ["Ziel am PC wählen", "Kein Ziel"]),
  ],
  en: [
    ...says(["Microphone", "Mic"], ["Live"], ["Muted"], ["Not found", "Missing"]), ...says(["Do not disturb", "Quiet"], ["Off"], ["On"]),
    ...says(["OLED protection", "OLED"], ["Off · Display 2", "Off"], ["Running on Display 2", "On"], ["No second monitor", "No target"], ["Choose target on PC", "No target"]),
  ],
};
const widths = [93, 104, 130, 145, 162, 197, 220, 278, 302, 336, 407, 512, 616, 800], heights = [65, 90, 100, 103, 141, 157, 180, 213, 269, 325, 437, 662];
const sizes = widths.flatMap((width) => heights.map((height) => ({ width, height })));
const room = (lang: keyof typeof switches, size: { width: number; height: number }, scale = 1): SoloRoom =>
  ({ ...size, scale, em, widest: Math.max(...switches[lang].map(({ names }) => em(names[0]))) });
const LINE = 1.22;
const used = (f: SoloFace) => {
  const name = f.name.lines * f.name.font * LINE, state = f.state ? f.state.lines * f.state.font * LINE : 0;
  return f.look === "stack" ? f.icon + f.gap + name + state : Math.max(f.icon, name + state);
};
/** The width the text really needs, also where the card has none for it and it would end with "…". */
const wide = (line: SoloLine, light = false) => {
  const parts = line.lines === 1 ? [line.text] : line.text.split(/ |(?<=-)/);
  const splits = line.lines === 1 ? [[line.text]] : parts.slice(1).map((_, i) => [i + 1, parts.length].map((end, half) => parts.slice(half ? i + 1 : 0, end).join(" ")));
  return Math.min(...splits.map((lines) => Math.max(...lines.map((text) => em(text, light))))) * line.font;
};

describe("the card of one switch", () => {
  it.each([["de", 1], ["en", 1], ["de", 1.4], ["en", 1.4], ["de", .8], ["en", .8]] as const)("fits every size (%s, text %s)", (lang, scale) => {
    for (const size of sizes) for (const text of switches[lang]) {
      const face = soloFace(text, room(lang, size, scale)), where = `${size.width}×${size.height} ${text.names[0]} ${JSON.stringify(face)}`;
      const inner = size.width - 2 * face.side - (face.look === "row" ? face.icon + face.gap : 0);
      expect(face.state, where).not.toBeNull();
      expect(wide(face.name), where).toBeLessThanOrEqual(inner + .01);
      expect(wide(face.state!, true), where).toBeLessThanOrEqual(inner + .01);
      expect(used(face), where).toBeLessThanOrEqual(size.height * .96);
      expect(face.name.font, where).toBeGreaterThanOrEqual(13);
      expect(face.state!.font, where).toBeGreaterThanOrEqual(12);
      expect(face.icon, where).toBeGreaterThanOrEqual(18);
    }
  });

  it("looks the same whether the switch is on or off, and for every switch", () => {
    for (const lang of ["de", "en"] as const) for (const size of sizes) {
      const faces = switches[lang].map((text) => soloFace(text, room(lang, size)));
      expect(new Set(faces.map((f) => f.look)).size).toBe(1);
      expect(new Set(faces.map((f) => f.side)).size).toBe(1);
      // On and off, muted and not: nothing jumps at a touch.
      for (const [a, b] of [[0, 1], [3, 4], [5, 6]]) expect([faces[a].icon, faces[a].name], `${lang} ${size.width}×${size.height}`).toEqual([faces[b].icon, faces[b].name]);
    }
  });

  it("puts the symbol beside the text on flat cards and above it on the others", () => {
    const look = (width: number, height: number) => soloFace(switches.de[0], room("de", { width, height })).look;
    expect([look(145, 65), look(616, 65), look(220, 100), look(336, 157)]).toEqual(["row", "row", "row", "row"]);
    expect([look(93, 65), look(104, 100), look(93, 103), look(162, 157), look(336, 662)]).toEqual(["stack", "stack", "stack", "stack", "stack"]);
  });

  it("grows with the card up to a calm size, and with the person's text size", () => {
    const name = (width: number, height: number, scale = 1) => soloFace(switches.de[0], room("de", { width, height }, scale)).name.font;
    expect(name(220, 100)).toBeGreaterThan(name(145, 65));
    expect(name(336, 325)).toBeGreaterThan(name(162, 157));
    expect(name(616, 662)).toBeLessThan(50);
    expect(name(336, 325, 1.4)).toBeGreaterThan(name(336, 325));
  });

  it("says a shorter name before one that would be cut, and leaves an explanation out where it does not fit", () => {
    const action: SoloText = { names: ["Energiesparen", "Ruhe"], states: ["PC schlafen legen"], live: false };
    const at = (width: number, height: number) => soloFace(action, room("de", { width, height }));
    expect(at(93, 65)).toMatchObject({ name: { text: "Ruhe" }, state: null });
    expect(at(336, 157)).toMatchObject({ name: { text: "Energiesparen", lines: 1 }, state: { text: "PC schlafen legen", lines: 1 } });
  });

  it("puts a long name of the person's own on two lines before it ends in \"…\"", () => {
    const own: SoloText = { names: ["Videoschnitt und Rendern"], states: ["Energieplan"], live: false };
    for (const names of [own.names, ["Video editing and rendering"]]) for (const size of sizes) {
      const face = soloFace({ ...own, names }, room("de", size)), inner = size.width - 2 * face.side - (face.look === "row" ? face.icon + face.gap : 0), where = `${size.width}×${size.height} ${JSON.stringify(face)}`;
      expect(wide(face.name), where).toBeLessThanOrEqual(inner + .01);
      expect(used(face), where).toBeLessThanOrEqual(size.height * .96);
      expect(face.name.font, where).toBeGreaterThanOrEqual(12);
    }
    // What only explains it makes way.
    expect(soloFace(own, room("de", { width: 145, height: 65 }))).toMatchObject({ name: { lines: 2 }, state: null });
    expect(soloFace(own, room("de", { width: 220, height: 220 }))).toMatchObject({ name: { lines: 2 }, state: { text: "Energieplan" } });
  });
});
