// The settings of the Gaming page from before 0.37 keep their meaning on the new page: nothing that was chosen goes without a word, and what
// is saved stays as it was, so an older version still reads it.
import { describe, expect, it } from "vitest";
import { defaultProfile, loadRepairedProfile } from "../profile";
import { defaultGamingStats, gamingStats, type GamingStat } from "../types";
import { picksOf } from "./picks";

/** Where a value of the settings shows on the page. */
const shows = (stats: GamingStat[]) => { const { fps, gpu, cpu, ram, small } = picksOf({ gamingStats: stats }); return { fps, gpu, cpu, ram, small }; };

describe("the chosen values", () => {
  it("of somebody who never chose: the whole page, the 0.1 % low small", () => {
    expect(picksOf()).toEqual({ fps: true, gpu: true, cpu: true, ram: true, small: ["low01"], switches: true, covers: true });
    expect(picksOf({})).toEqual(picksOf({ gamingStats: defaultGamingStats, gamingQuick: true, gamingLibrary: true }));
  });

  it("have a place, each of them alone", () => {
    for (const stat of gamingStats) {
      const { fps, gpu, cpu, ram, small } = shows([stat]);
      expect([stat, fps || gpu || cpu || ram || small.length > 0]).toEqual([stat, true]);
    }
    expect(shows(["cputemp"])).toEqual({ fps: false, gpu: false, cpu: true, ram: false, small: [] });
    expect(shows(["gputemp"])).toEqual({ fps: false, gpu: true, cpu: false, ram: false, small: [] });
    expect(shows(["vram"])).toEqual({ fps: false, gpu: true, cpu: false, ram: false, small: [] });
    expect(shows(["ram"])).toEqual({ fps: false, gpu: false, cpu: false, ram: true, small: [] });
    expect(shows(["frametime"])).toEqual({ fps: true, gpu: false, cpu: false, ram: false, small: ["frametime"] });
  });

  it("stand small in the chosen order", () => {
    expect(picksOf({ gamingStats: ["ping", "cpu", "frametime", "ram", "gpu", "fps"] }).small).toEqual(["ping", "frametime", "low01"]);
  });

  it("that were taken off stay off", () => {
    expect(shows(["cpu", "ram"])).toEqual({ fps: false, gpu: false, cpu: true, ram: true, small: [] });
    expect(shows(["fps", "cpu", "gpu"]).ram).toBe(false);
    expect(picksOf({ gamingQuick: false, gamingLibrary: false })).toMatchObject({ switches: false, covers: false });
  });
});

it("a profile from before keeps its choice as it is saved", () => {
  const profile = defaultProfile(), pages = { gamingStats: ["ping", "fps", "vram"] as GamingStat[], gamingQuick: false, gamingLibrary: false };
  profile.settings.pages = pages;
  expect(loadRepairedProfile(JSON.parse(JSON.stringify(profile))).profile.settings.pages).toEqual(pages);
  // The page's own key for clips is a switch like the others: older versions take the profile with it.
  profile.settings.pages = { ...pages, gamingClip: true };
  expect(loadRepairedProfile(JSON.parse(JSON.stringify(profile))).profile.settings.pages).toEqual({ ...pages, gamingClip: true });
});
