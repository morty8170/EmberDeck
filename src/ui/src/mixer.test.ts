import { describe, expect, it } from "vitest";
import { visibleMixerChannels } from "./mixer";

type Channel = { key: string; kind: "output" | "app" | "input" };
const output: Channel = { key: "out", kind: "output" };
const mic: Channel = { key: "mic", kind: "input" };
const apps = (n: number): Channel[] => Array.from({ length: n }, (_, i) => ({ key: `app${i + 1}`, kind: "app" }));
const keys = (list: Channel[]) => list.map((c) => c.key);

describe("strips on a mixer card that cannot show every channel", () => {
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
