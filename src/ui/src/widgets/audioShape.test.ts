// The shapes of the volume card, the mixer and the audio devices, asked for at every size a card can have on a phone (upright
// and turned, as the app and in a browser) and on a tablet, in both languages and at both ends of the text size.
import { describe, expect, it } from "vitest";
import { columnMost, loose } from "../mixer";
import { deviceShape, mixerShape, parts, type DeviceText, type TileRoom } from "./audioShape";

/** Sizes of `n` steps from the smallest card on. */
const line = (from: number, step: number, n: number) => Array.from({ length: n }, (_, i) => Math.round(from + i * step));
const phones: [number[], number[]][] = [[line(104, 58, 5), line(100, 56, 11)], [line(108, 60.7, 5), line(63, 37.8, 11)], [line(93, 52.3, 11), line(64, 38.2, 5)], [line(118, 67, 11), line(81, 48, 5)]];
const tablets: [number[], number[]][] = [[line(250, 131, 5), line(176, 94, 11)], [line(199, 105.7, 11), line(214, 116.5, 5)]];
/** The room of a card: from this size on it shows its title line (mixerDirect.css, audioDevices.css), and a small card has
 * smaller letters (design/cardText.css). */
const roomOf = (width: number, height: number, scale: number): TileRoom => {
  const titled = width >= 180 && height >= 240;
  return { width, height: height - (titled ? 44 : 0), scale: Math.min(scale, width < 190 || height < 130 ? 1.08 : width < 260 || height < 180 ? 1.2 : scale), titled };
};
/** The text sizes: normal, a phone's usual one against its layout's own, the largest. */
const scales = [1, 1.11, 1.4];
const every = (screens: [number[], number[]][], scale: number) => screens.flatMap(([widths, heights]) => widths.flatMap((w) => heights.map((h) => roomOf(w, h, scale))));

const channels = {
  de: ["Ausgabe", "Demo-Player", "Skyline Drift", "Browser", "Voice Chat", "Mikro", "Telefonie", "Musik"],
  en: ["Output", "Demo Player", "Skyline Drift", "Browser", "Voice Chat", "Mic", "Voice calls", "Music"],
};
const outputs: DeviceText[] = [{ name: "Lautsprecher", detail: "Demo Audio" }, { name: "Kopfhörer", detail: "Demo Headset" }, { name: "Monitor", detail: "Demo Display" }];
const speakers: DeviceText[] = [{ name: "Speakers", detail: "Demo Audio" }, { name: "Headphones", detail: "Demo Headset" }, { name: "Monitor", detail: "Demo Display" }];
const mic: DeviceText[] = [{ name: "Mikrofon", detail: "Demo Audio" }], mics = [...mic, { name: "Webcam", detail: "Demo Camera" }];

describe("the mixer's channels", () => {
  /** A channel's surface; the only one of a card has all of it. */
  const surface = (s: ReturnType<typeof mixerShape>, room: TileRoom) => s.more === "corner" || s.more === "after" ? [room.width, room.height]
    : [(room.width - 2 * s.gap - (s.more === "beside" ? 44 + s.gap : 0) + s.gap) / s.cols - s.gap, (room.height - s.gap) / s.rows - s.gap];

  it("are never smaller than a finger, never in letters below 12 px, and nothing gets lost", () => {
    for (const names of Object.values(channels)) for (const count of [1, 2, 4, 8]) for (const scale of scales) for (const room of every([...phones, ...tablets], scale)) {
      const shape = mixerShape(names.slice(0, count), { ...room, buttons: false }), [w, h] = surface(shape, room), at = `${count} at ${room.width} × ${room.height}, ${scale}`;
      expect(Math.min(w, h), at).toBeGreaterThanOrEqual(43.9);
      expect(shape.shown + shape.hidden, at).toBe(count);
      expect(shape.shown, at).toBeGreaterThan(0);
      if (shape.name) expect(shape.name, at).toBeGreaterThanOrEqual(12);
      expect(shape.symbol, at).toBeGreaterThanOrEqual(18);
      // "+N" only when something is behind it.
      expect(!!shape.more, at).toBe(shape.hidden > 0);
    }
  });

  it("have whole names at the normal text size, in both languages", () => {
    for (const names of Object.values(channels)) for (const count of [1, 2, 4, 8]) for (const scale of [1, 1.11]) for (const room of every([...phones, ...tablets], scale)) if (room.width >= 140)
      expect(mixerShape(names.slice(0, count), { ...room, buttons: false }).cut, `${names[0]}: ${count} at ${room.width} × ${room.height}`).toBe(0);
  });

  it("have room for symbol and name, one over the other or beside each other, at every size", () => {
    for (const names of Object.values(channels)) for (const count of [1, 2, 4, 8]) for (const buttons of [false, "asked"] as const) for (const scale of scales) for (const room of every([...phones, ...tablets], scale)) {
      // (Buttons only on a card that has room for them, MixerDirect.tsx.)
      if (buttons && (room.width < 260 || room.height < 136)) continue;
      const shape = mixerShape(names.slice(0, count), { ...room, buttons }), [, h] = surface(shape, room), at = `${names[0]}: ${count} at ${room.width} × ${room.height}, ${scale}, ${buttons}`, high = h - (shape.buttons && shape.axis === "y" ? 50 : 0);
      if (shape.axis === "x") expect(shape.lines * shape.name * 1.2, at).toBeLessThanOrEqual(h);
      // (Flat ones have symbol and name beside each other, fader/fader.css.)
      else if (high >= 58) expect(shape.lines * shape.name * 1.2 + shape.symbol + Math.min(12, Math.max(4, .065 * high)), at).toBeLessThanOrEqual(high);
    }
  });

  it("have names for the width they really get: no wider than on the PC, in the letters that suit the card", () => {
    // Wide cards, where a column could be much wider than it is.
    for (const names of [["Ausgabe", "Mikro", "Wallpaper Studio", "Google Player", "RecorderStudio"], ["Output", "Mic", "Videokonferenz", "Counter-Player 2"]]) for (const scale of scales) for (const [w, h] of [[766, 265], [1138, 650], [818, 265]]) {
      const shape = mixerShape(names.map(loose), { ...roomOf(w, h, scale), buttons: false }), at = `${names[2]} at ${w} × ${h}, ${scale}`, room = columnMost(scale) - 8;
      expect(shape, at).toMatchObject({ axis: "y", rows: 1, capped: true, cut: 0, hidden: 0 });
      // The widest piece of a name stands whole in its column.
      for (const piece of names.flatMap((name) => parts(loose(name)))) expect(piece.length * .46 * shape.name, `${at}: ${piece}`).toBeLessThanOrEqual(room);
      if (scale === 1 && h > 400 && names[0] === "Ausgabe") expect(shape.name, at).toBeGreaterThanOrEqual(13);
    }
  });

  it("keep their icons on high cards, also with long names", () => {
    const long = ["Ausgabe", "The Long Road Beyond the Northern Mountains", "Bildschirmübertragung", "Demo-Aufnahmestudio Professional", "Mikro"];
    for (const [w, h] of [[372, 780], [372, 640], [300, 780], [300, 640], [372, 480]]) {
      const shape = mixerShape(long, { ...roomOf(w, h, 1), titled: true, buttons: false });
      expect(shape, `${w} × ${h}`).toMatchObject({ hidden: 0, cut: 0 });
      expect(shape.symbol, `${w} × ${h}`).toBeGreaterThanOrEqual(18);
      expect(shape.name, `${w} × ${h}`).toBeGreaterThanOrEqual(12);
    }
  });

  it("rather go behind “+N” than have their name cut off, also with many and with the long names Windows gives", () => {
    const apps = [["Demo-Player", "Skyline Drift", "Browser", "Sprachchat", "Musik", "Videoschnitt Studio", "Podcast", "Radio", "Aufnahme", "Spiele-Launcher", "Videokonferenz", "Wecker"],
      ["Demo Player", "Skyline Drift", "Browser", "Voice Chat", "Music", "Video Editing Studio", "Podcast", "Radio", "Recorder", "Game Launcher", "Video Conference", "Alarm Clock"],
      ["SkylineDrift2077", "DemoPlayer", "browser", "voiceclient_win64", "Music", "RecorderStudio"]];
    for (const names of apps) for (const count of [6, names.length]) for (const scale of scales) for (const room of every([...phones, ...tablets], scale)) if (room.width >= 140)
      expect(mixerShape(["Ausgabe", "Mikro", ...names.slice(0, count).map(loose)], { ...room, buttons: false }).cut, `${names[0]}: ${count} at ${room.width} × ${room.height}, ${scale}`).toBe(0);
  });

  it("are never fewer on a larger card", () => {
    for (const count of [2, 4, 6, 8]) for (const scale of scales) for (const [widths, heights] of [...phones, ...tablets]) {
      const shown = (w: number, h: number) => mixerShape(channels.de.slice(0, count), { ...roomOf(w, h, scale), buttons: false }).shown;
      for (const [i, w] of widths.entries()) for (const [j, h] of heights.entries()) {
        if (i) expect(shown(w, h), `${count} at ${w} × ${h}, ${scale}`).toBeGreaterThanOrEqual(shown(widths[i - 1], h));
        if (j) expect(shown(w, h), `${count} at ${w} × ${h}, ${scale}`).toBeGreaterThanOrEqual(shown(w, heights[j - 1]));
      }
    }
  });

  it("stand side by side on a wide card and one below the other on a high one", () => {
    expect(mixerShape(channels.de, { ...roomOf(616, 179, 1), buttons: false })).toMatchObject({ cols: 8, rows: 1, shown: 8, axis: "y" });
    // As on the PC they stand upright wherever they fit, not wider than there, and what is left stays free before the microphone.
    expect(mixerShape(channels.de.slice(0, 5), { ...roomOf(369, 211, 1), buttons: false })).toMatchObject({ cols: 5, rows: 1, axis: "y", capped: false });
    expect(mixerShape(channels.de.slice(0, 5), { ...roomOf(1150, 353, 1), buttons: false })).toMatchObject({ cols: 5, rows: 1, axis: "y", capped: true });
    expect(mixerShape(channels.de, { ...roomOf(162, 436, 1), buttons: false })).toMatchObject({ cols: 1, rows: 8, shown: 8, axis: "x" });
  });

  it("all stand beside the call in the Discord view, on a phone held either way and on a tablet", () => {
    // The mixer's room there without its title line, measured in Chromium and WebKit (remote/DeviceViews.tsx,
    // design/mobile.css): 360 × 584, 375 × 667 and 430 × 932 upright, 667 × 375 and 932 × 430 sideways, 820 × 1180, 1180 × 820.
    for (const [width, height] of [[334, 243], [349, 285], [404, 417], [314, 291], [446, 346], [390, 1096], [572, 738]])
      for (const names of Object.values(channels)) for (const count of [2, 6, 8]) for (const scale of scales) for (const buttons of [false, true])
        expect(mixerShape(names.slice(0, count), { width, height, scale, titled: false, buttons }), `${names[0]}: ${count} at ${width} × ${height}, ${scale}`)
          .toMatchObject({ shown: count, hidden: 0, cut: 0 });
  });

  it("beside a call stand in one row or lie one below the other, without a gap between them", () => {
    // Measured on the page "Discord" (discord/discordPage.css): 740 × 360, 667 × 375, 844 × 390 with and without a call, then
    // 390 × 844, 360 × 740, 820 × 1180 (two forms) and 1180 × 820.
    for (const [width, height] of [[234, 239], [218, 254], [269, 269], [234, 295], [269, 325], [364, 134], [334, 134], [362, 317], [766, 164], [419, 141]])
      for (const names of [["Ausgabe", "Mikro", "Skyline Drift", "Discord", "Musik"], ["Output", "Mic", "Skyline Drift", "Discord", "Music"]]) for (const count of [3, 4, 5]) for (const scale of scales) {
        // (A small card has smaller letters.)
        const shape = mixerShape(names.slice(0, count), { ...roomOf(width, height, scale), height, titled: false, buttons: false }), at = `${names[0]}: ${count} at ${width} × ${height}, ${scale}`;
        expect(shape, at).toMatchObject({ shown: count, hidden: 0, cut: 0 });
        expect(Math.min(shape.cols, shape.rows), at).toBe(1);
      }
  });

  it("leave a gap in several rows only where a channel would have no place otherwise", () => {
    for (const count of [4, 5, 6, 8]) for (const scale of scales) for (const room of every([...phones, ...tablets], scale)) {
      const shape = mixerShape(channels.de.slice(0, count), { ...room, buttons: false });
      if (shape.more || shape.cols * shape.rows === count) continue;
      // Neither one row nor one column has room for all of them.
      const at = `${count} at ${room.width} × ${room.height}, ${scale}`;
      expect((room.height - 6 + 3) / count - 3, at).toBeLessThan(44);
      expect((room.width - 6 + 3) / count - 3, at).toBeLessThan(58 * 1.1);
    }
  });

  it("leave the smallest card to the output, with “+N” on it", () => {
    for (const [w, h] of [[104, 100], [93, 64], [108, 63]])
      expect(mixerShape(channels.de, { ...roomOf(w, h, 1), buttons: false })).toMatchObject({ shown: 1, hidden: 7, gap: 0 });
  });

  it("have a mute button of their own where it changes nothing else, or always when the person asked for it", () => {
    for (const buttons of [true, "asked"] as const) for (const count of [4, 6]) for (const room of every(tablets, 1)) {
      const all = channels.de.slice(0, count), shape = mixerShape(all, { ...room, buttons }), [w, h] = surface(shape, room), at = `${count} at ${room.width} × ${room.height}, ${buttons}`;
      if (buttons === "asked") expect(shape.buttons, at).toBe(true);
      else expect(shape.shown, at).toBeGreaterThanOrEqual(mixerShape(all, { ...room, buttons: false }).shown);
      if (shape.buttons) expect(shape.axis === "y" ? h : w, at).toBeGreaterThanOrEqual(shape.axis === "y" ? 100 : 168);
    }
  });

  it("shorten a word that fits nowhere instead of leaving the card to one channel", () => {
    const shape = mixerShape(["Ausgabe", "Donaudampfschifffahrtsgesellschaft", "Mikro"], { ...roomOf(162, 212, 1), buttons: false });
    expect(shape).toMatchObject({ shown: 3, cut: 1 });
  });

  it("have a shape before the card is laid out", () => {
    expect(mixerShape(channels.de, { width: 0, height: 0, scale: 1, titled: false, buttons: false })).toMatchObject({ shown: 8, hidden: 0 });
  });
});

describe("the audio devices' tiles", () => {
  it("are never smaller than a finger and always whole, with the letters at 12 px or more, in both languages", () => {
    for (const list of [outputs, speakers]) for (const count of [1, 2, 3]) for (const inputs of [[], mic, mics]) for (const scale of scales) for (const room of every([...phones, ...tablets], scale)) {
      const shape = deviceShape(list.slice(0, count), inputs, room), at = `${list[0].name}: ${count} + ${inputs.length} at ${room.width} × ${room.height}, ${scale}`;
      expect(shape.tile, at).toBeGreaterThanOrEqual(43.9);
      expect(shape.name, at).toBeGreaterThanOrEqual(12);
      expect(shape.cut, at).toBe(0);
      if (shape.small) expect(shape.small, at).toBeGreaterThanOrEqual(12);
    }
  });

  it("leave nothing out without a sign: “+N” counts every output and every microphone the card has no room for", () => {
    for (const count of [1, 2, 3]) for (const inputs of [[], mic, mics]) for (const scale of scales) for (const room of every([...phones, ...tablets], scale)) {
      const shape = deviceShape(outputs.slice(0, count), inputs, room), at = `${count} + ${inputs.length} at ${room.width} × ${room.height}, ${scale}`;
      // (With room for one of two outputs a tap switches to the other one, so that is not behind "+N".)
      const here = shape.shown + (shape.more === "card" && count === 2 ? 1 : 0) + (shape.inputs ? inputs.length : 0);
      expect(here + shape.hidden, at).toBe(count + inputs.length);
      if (shape.hidden && !room.titled) expect(shape.more, at).toBeDefined();
    }
  });

  it("are never fewer on a larger card", () => {
    for (const count of [1, 2, 3]) for (const scale of scales) for (const [widths, heights] of [...phones, ...tablets]) {
      // (Next to one or two outputs the microphone stays as well; three may need its place.)
      const shown = (w: number, h: number) => { const shape = deviceShape(outputs.slice(0, count), mic, roomOf(w, h, scale)); return shape.shown + (count < 3 && shape.inputs ? 1 : 0); };
      for (const [i, w] of widths.entries()) for (const [j, h] of heights.entries()) {
        if (i) expect(shown(w, h), `${count} at ${w} × ${h}, ${scale}`).toBeGreaterThanOrEqual(shown(widths[i - 1], h));
        if (j) expect(shown(w, h), `${count} at ${w} × ${h}, ${scale}`).toBeGreaterThanOrEqual(shown(w, heights[j - 1]));
      }
    }
  });

  it("are one on the flattest card, two one below the other as soon as both fit", () => {
    expect(deviceShape(outputs.slice(0, 2), [], roomOf(104, 63, 1))).toMatchObject({ more: "card", shown: 1, hidden: 0 });
    expect(deviceShape(outputs.slice(0, 2), [], roomOf(162, 100, 1))).toMatchObject({ look: "row", cols: 1, shown: 2, hidden: 0 });
  });

  it("keep their symbols on a higher card instead of a third line", () => {
    const six = ["Speakers", "Headphones", "Monitor", "TV", "Digital Output (S/PDIF)", "USB Audio"].map((name) => ({ name }));
    for (const h of [381, 437]) {
      const shape = deviceShape(six, mics, roomOf(218, h, 1.11));
      expect(shape, `220 × ${h}`).toMatchObject({ look: "stack", lines: 2 });
      expect(shape.symbol, `220 × ${h}`).toBeGreaterThanOrEqual(18);
    }
  });

  it("have the microphones beside or below them once there is room for both", () => {
    expect(deviceShape(outputs, mic, roomOf(162, 156, 1)).inputs).toBeUndefined();
    expect(deviceShape(outputs, mic, roomOf(336, 380, 1)).inputs).toBeDefined();
    expect(deviceShape(outputs.slice(0, 2), mic, roomOf(400, 300, 1)).inputs).toBe("beside");
  });

  it("have room for the word over them: a column beside the others is never narrower than “Microphone” in the smallest letters", () => {
    for (const list of [outputs, speakers]) for (const count of [1, 2, 3]) for (const inputs of [mic, mics]) for (const scale of scales) for (let width = 120; width < 480; width += 6) for (const height of [150, 220, 300]) {
      const shape = deviceShape(list.slice(0, count), inputs, { width, height, scale, titled: true });
      if (shape.inputs === "beside") expect((width - shape.gap) / (shape.cols + shape.inCols) - shape.gap, `${count} + ${inputs.length} at ${width} × ${height}, ${scale}`).toBeGreaterThanOrEqual(68);
    }
  });

  it("have a shape before the card is laid out", () => {
    expect(deviceShape(outputs, mic, { width: 0, height: 0, scale: 1, titled: false })).toMatchObject({ shown: 3, hidden: 1 });
  });
});

describe("where a name may break", () => {
  it("is at spaces and after hyphens only", () => {
    expect(parts("Demo-Player")).toEqual(["Demo-", "Player"]);
    expect(parts("Virtual Surround - Gaming")).toEqual(["Virtual", "Surround", "-", "Gaming"]);
    expect(parts("Ausgabe")).toEqual(["Ausgabe"]);
    expect(parts("")).toEqual([""]);
  });
});
