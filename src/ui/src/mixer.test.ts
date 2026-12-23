import { describe, expect, it } from "vitest";
import { leadingChannels, mixerStripCapacity, visibleMixerChannels, volumeStep } from "./mixer";

type Channel = { key: string; kind: "output" | "app" | "input" };
const output: Channel = { key: "out", kind: "output" };
const mic: Channel = { key: "mic", kind: "input" };
const apps = (n: number): Channel[] => Array.from({ length: n }, (_, i) => ({ key: `app${i + 1}`, kind: "app" }));
const keys = (list: Channel[]) => list.map((c) => c.key);

describe("strips on a mixer card that cannot show every channel", () => {
  it("uses the available space on flat desktop cards", () => {
    const channels = [output, ...apps(5), mic];
    const shown = (width: number, text = 1) => keys(visibleMixerChannels(channels, mixerStripCapacity(width, 8, text)));
    expect(shown(140)).toEqual(["out"]);
    expect(shown(206)).toEqual(["out", "mic"]);
    expect(shown(280)).toEqual(["out", "app1", "mic"]);
    expect(shown(660)).toEqual(keys(channels));
    // Larger text gets wider strips, smaller text never narrower ones.
    expect(shown(280, 1.4)).toEqual(["out", "mic"]);
    expect(shown(280, .8)).toEqual(shown(280));
  });
  it("keeps the output on a card with two places instead of only the microphone", () => {
    expect(keys(visibleMixerChannels([output, ...apps(3), mic], 2))).toEqual(["out"]);
  });

  it("keeps the microphone last from three places on, apps in between", () => {
    expect(keys(visibleMixerChannels([output, ...apps(3), mic], 3))).toEqual(["out", "mic"]);
    expect(keys(visibleMixerChannels([output, ...apps(3), mic], 4))).toEqual(["out", "app1", "mic"]);
  });

  it("never puts an app in the output's place when there is no microphone", () => {
    expect(keys(visibleMixerChannels([output, ...apps(4)], 2))).toEqual(["out"]);
    expect(keys(visibleMixerChannels([output, ...apps(4)], 3))).toEqual(["out", "app1"]);
  });

  it("shows everything that fits unchanged", () => {
    expect(keys(visibleMixerChannels([output, ...apps(1), mic], 3))).toEqual(["out", "app1", "mic"]);
  });

  it("leaves room for the +N button: the shown strips and the hidden ones add up", () => {
    for (let capacity = 2; capacity <= 8; capacity++) {
      const all = [output, ...apps(9), mic];
      const shown = visibleMixerChannels(all, capacity);
      expect(shown.length).toBe(capacity - 1);
      expect(shown[0].key).toBe("out");
    }
  });
});

describe("the channels that count on a phone's or tablet's card", () => {
  it("are exactly as many as it has places: the output, apps, from two places on the microphone last", () => {
    const all = [output, ...apps(3), mic], lead = (places: number) => keys(leadingChannels(all, places));
    expect([1, 2, 3, 4, 5].map(lead)).toEqual([["out"], ["out", "mic"], ["out", "app1", "mic"], ["out", "app1", "app2", "mic"], keys(all)]);
    expect(keys(leadingChannels([output, ...apps(3)], 2))).toEqual(["out", "app1"]);
  });
});

describe("− and + on the volume tile", () => {
  it("steps to the next multiple of 5 %, within 0-100 %", () => {
    expect(volumeStep(0.47, 1)).toBe(0.5);
    expect(volumeStep(0.47, -1)).toBe(0.45);
    expect(volumeStep(0.5, 1)).toBe(0.55);
    expect(volumeStep(0.5, -1)).toBe(0.45);
    expect(volumeStep(0.995, 1)).toBe(1);
    expect(volumeStep(1, 1)).toBe(1);
    expect(volumeStep(0.02, -1)).toBe(0);
    expect(volumeStep(0, -1)).toBe(0);
  });
});
