// The shapes of the volume card, the mixer and the audio devices, asked for at every size a card can have on a phone (upright
// and turned, as the app and in a browser) and on a tablet, in both languages and at both ends of the text size.
import { describe, expect, it } from "vitest";
import { deviceShape, levelAxis, loose, mixerShape, parts, volumeForm, type DeviceText, type TileRoom } from "./audioShape";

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

describe("the way a level runs", () => {
  it("follows the longer side, sideways only where a finger has a way to go", () => {
    expect(levelAxis(336, 156)).toBe("x");
    expect(levelAxis(162, 156)).toBe("y");
    expect(levelAxis(104, 324)).toBe("y");
    expect(levelAxis(120, 63)).toBe("y");
  });
});

describe("the volume card's parts", () => {
  it("leave the smallest card the number alone and add the name, the mixer's button and its word with room", () => {
    expect(volumeForm(93, 63, false)).toMatchObject({ more: false, under: 0, words: false, hint: false });
    expect(volumeForm(104, 100, false)).toMatchObject({ more: false, lines: 1, words: false, hint: false });
    expect(volumeForm(162, 156, false)).toMatchObject({ more: false, lines: 2, hint: true });
    expect(volumeForm(336, 661, false)).toMatchObject({ axis: "y", more: true, lines: 2, words: true });
    expect(volumeForm(336, 100, false)).toMatchObject({ axis: "x", row: true, lines: 1, more: true });
  });
  it("have room for “Lautsprecher” and “Headphones” in 12 px on every card but the flattest ones", () => {
    for (const [widths, heights] of [...phones, ...tablets]) for (const w of widths) for (const h of heights) if (h >= 96)
      expect(volumeForm(w, h, false).under, `${w} × ${h}`).toBeGreaterThan(12 * 6.5);
  });
  it("keep the buttons in a row of three until the mixer's fits as well", () => {
    expect(volumeForm(199, 214, true)).toMatchObject({ more: false, row: false });
    expect(volumeForm(250, 214, true)).toMatchObject({ more: true, row: false });
  });
});

describe("a program's name of one word", () => {
  it("may break before a capital or a number and after “_”; with a space it breaks there only", () => {
    expect(parts(loose("SkylineDriftNorth"))).toEqual(["Skyline", "Drift", "North"]);
    expect(parts(loose("voice2client_win64"))).toEqual(["voice", "2client_", "win", "64"]);
    for (const name of ["Demo-Player", "DemoPlayer Studio", "browser", "Ausgabe"]) expect(loose(name)).toBe(name);
  });
});

describe("the mixer's channels", () => {
  it("have the icon beside a button only where it costs neither the number nor the name anything", () => {
    const shape = (w: number, h: number) => mixerShape(channels.de.slice(0, 5), { ...roomOf(w, h, 1), buttons: "asked" });
    for (const [w, h] of [[1100, 500], [900, 260], [420, 420], [300, 560], [262, 182]]) if (shape(w, h).icon) expect(shape(w, h).icon, `${w} × ${h}`).toBeGreaterThanOrEqual(18);
    expect(shape(1100, 500)).toMatchObject({ look: "stack", buttons: true });
    expect(shape(1100, 500).icon).toBeGreaterThan(24);
    expect(shape(420, 420)).toMatchObject({ look: "row", buttons: true });
    expect(shape(420, 420).icon).toBeGreaterThanOrEqual(18);
    expect(mixerShape(channels.de.slice(0, 5), { ...roomOf(1100, 500, 1), buttons: false }).icon).toBeUndefined();
  });

  /** A channel's surface; the only one of a card has all of it. */
  const surface = (s: ReturnType<typeof mixerShape>, room: TileRoom) => s.more === "under" || s.more === "after" ? [room.width, room.height]
    : [(room.width - 2 * s.gap - (s.more === "beside" ? 44 + s.gap : 0) + s.gap) / s.cols - s.gap, (room.height - s.gap) / s.rows - s.gap];

  it("are never smaller than a finger, never in letters below 12 px, and nothing gets lost", () => {
    for (const names of Object.values(channels)) for (const count of [1, 2, 4, 8]) for (const scale of scales) for (const room of every([...phones, ...tablets], scale)) {
      const shape = mixerShape(names.slice(0, count), { ...room, buttons: false }), [w, h] = surface(shape, room), at = `${count} at ${room.width} × ${room.height}, ${scale}`;
      expect(Math.min(w, h), at).toBeGreaterThanOrEqual(43.9);
      expect(shape.shown + shape.hidden, at).toBe(count);
      expect(shape.shown, at).toBeGreaterThan(0);
      if (shape.name) expect(shape.name, at).toBeGreaterThanOrEqual(12);
      expect(shape.value, at).toBeGreaterThanOrEqual(13);
      // "+N" only when something is behind it.
      expect(!!shape.more, at).toBe(shape.hidden > 0);
    }
  });

  it("keep the number's letters inside, which are higher than its line", () => {
    for (const buttons of [false, "asked"] as const) for (const count of [1, 2, 4, 8]) for (const scale of scales) for (const room of every([...phones, ...tablets], scale)) {
      const shape = mixerShape(channels.de.slice(0, count), { ...room, buttons });
      // (No mixer card is narrower than three columns, devices/layout/sizes.ts.)
      if (shape.look === "row" || shape.symbol || room.width < 140) continue;
      const high = surface(shape, room)[1] - (shape.more === "under" ? 49 : 0), used = shape.value * 1.07 + shape.lines * shape.name * 1.2 + (shape.buttons ? 50 : 0);
      expect((high - used) / 2, `${count} at ${room.width} × ${room.height}, ${scale}, ${buttons}`).toBeGreaterThanOrEqual(shape.value * .165);
    }
  });

  it("have whole names at the normal text size, in both languages", () => {
    for (const names of Object.values(channels)) for (const count of [1, 2, 4, 8]) for (const scale of [1, 1.11]) for (const room of every([...phones, ...tablets], scale)) if (room.width >= 140)
      expect(mixerShape(names.slice(0, count), { ...room, buttons: false }).cut, `${names[0]}: ${count} at ${room.width} × ${room.height}`).toBe(0);
  });

  it("keep their icons on large rows, also beside long names", () => {
    const long = ["Ausgabe", "The Long Road Beyond the Northern Mountains", "Bildschirmübertragung", "Demo-Aufnahmestudio Professional", "Mikro"];
    for (const [w, h] of [[372, 780], [372, 640], [300, 780], [300, 640], [372, 480]]) {
      const shape = mixerShape(long, { ...roomOf(w, h, 1), titled: true, buttons: false });
      expect(shape, `${w} × ${h}`).toMatchObject({ look: "row", hidden: 0, cut: 0 });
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
    expect(mixerShape(channels.de, { ...roomOf(616, 179, 1), buttons: false })).toMatchObject({ look: "stack", cols: 8, rows: 1, shown: 8, axis: "y" });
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

  it("leave the smallest card to the output, with “+N” on it", () => {
    for (const [w, h] of [[104, 100], [93, 64], [108, 63]])
      expect(mixerShape(channels.de, { ...roomOf(w, h, 1), buttons: false })).toMatchObject({ shown: 1, hidden: 7, gap: 0 });
  });

  it("show their value larger than their name, and an app's letter at 12 px or more", () => {
    for (const names of Object.values(channels)) for (const count of [1, 2, 4, 8]) for (const scale of scales) for (const room of every([...phones, ...tablets], scale)) {
      const shape = mixerShape(names.slice(0, count), { ...room, buttons: false }), at = `${names[0]}: ${count} at ${room.width} × ${room.height}, ${scale}`;
      expect(shape.value, at).toBeGreaterThan(shape.name);
      if (shape.symbol) expect(shape.symbol, at).toBeGreaterThanOrEqual(18);
    }
  });

  it("do not write their number much smaller on a higher card, also with long names", () => {
    const long = { de: ["Ausgabe", "Demo-Aufnahmestudio Professional", "The Long Road Beyond the Northern Mountains", "Bildschirmübertragung", "Mikro"],
      en: ["Output", "Demo Recording Studio Professional", "The Long Road Beyond the Northern Mountains", "Screen Sharing", "Mic"] };
    for (const names of Object.values(long)) for (const scale of [.9, 1, 1.11]) for (const [widths, heights] of [...phones, ...tablets]) for (const w of widths) {
      const shapes = heights.map((h) => mixerShape(names, { ...roomOf(w, h, scale), buttons: false }));
      for (const [j, lower] of shapes.slice(0, -1).entries()) {
        const higher = shapes[j + 1];
        if (lower.shown === higher.shown && lower.look === higher.look && lower.cols === higher.cols)
          expect(higher.value, `${names[0]} at ${w} × ${heights[j + 1]}, ${scale}: ${lower.value} px on the lower card`).toBeGreaterThanOrEqual(lower.value * .75);
      }
    }
  });

  it("have a mute button of their own where it changes nothing else, or always when the person asked for it", () => {
    for (const buttons of [true, "asked"] as const) for (const count of [4, 6]) for (const room of every(tablets, 1)) {
      const all = channels.de.slice(0, count), shape = mixerShape(all, { ...room, buttons }), [w, h] = surface(shape, room), at = `${count} at ${room.width} × ${room.height}, ${buttons}`;
      if (buttons === "asked") expect(shape.buttons, at).toBe(true);
      else expect(shape.shown, at).toBeGreaterThanOrEqual(mixerShape(all, { ...room, buttons: false }).shown);
      if (shape.buttons) expect(shape.look === "stack" ? h : w, at).toBeGreaterThanOrEqual(shape.look === "stack" ? 110 : 168);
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
