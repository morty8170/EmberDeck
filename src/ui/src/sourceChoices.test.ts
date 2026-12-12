import { describe, expect, it } from "vitest";
import { sourceChoices } from "./sourceChoices";

describe("playback source choice", () => {
  const label = (source: string) => (/chrome|msedge/i.test(source) ? "Browser" : source.replace(/\.exe$/i, ""));
  it("appears only with two or more players and numbers equal names", () => {
    expect(sourceChoices(["Spotify.exe"], label)).toEqual([]);
    expect(sourceChoices(undefined, label)).toEqual([]);
    expect(sourceChoices(["Spotify.exe", "Chrome", "MSEdge", "Chrome"], label)).toEqual([
      { source: "Spotify.exe", label: "Spotify" },
      { source: "Chrome", label: "Browser" },
      { source: "MSEdge", label: "Browser 2" },
    ]);
  });
});