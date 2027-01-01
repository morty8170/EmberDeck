// What the person has chosen for the Gaming page (settings.pages), read for the page of 0.37. The saved values stay as they are and mean
// what they meant, so an older version shows them as before:
//  - gamingStats: the values one wants to see. Graphics card, processor and memory stand below, the frame rate with its 1 % low is the page;
//    what has no place of its own there (frame time, ping, and the 0.1 % low) stands small below the game's name, in the chosen order. A part
//    none of whose values was chosen does not show: who took the memory off does not get it back with its larger place.
//  - gamingQuick: the small switches beside the library ("Nicht stören", OLED protection). The microphone is a key of its own now.
//  - gamingLibrary: the covers while no game runs.
import { defaultGamingStats, type GamingStat, type PageOptions } from "../types";


/** A small value below the game's name. "low1": only where it has no room beside the frame rate (Scene.tsx). */
export type SmallValue = "low1" | "low01" | "frametime" | "ping";
export interface Picks {
  /** The frame rate is what the page is about. Without it the load of the graphics card is, and nobody is asked for a permission. */
  fps: boolean;
  gpu: boolean; cpu: boolean; ram: boolean;
  small: SmallValue[];
  switches: boolean; covers: boolean;
}
const smallOf: Partial<Record<GamingStat, SmallValue>> = { fps: "low01", frametime: "frametime", ping: "ping" };

export function picksOf({ gamingStats = defaultGamingStats, gamingQuick = true, gamingLibrary = true }: PageOptions = {}): Picks {
  const has = (...stats: GamingStat[]) => stats.some((stat) => gamingStats.includes(stat));
  return { fps: has("fps", "frametime"), gpu: has("gpu", "gputemp", "vram"), cpu: has("cpu", "cputemp"), ram: has("ram"), small: gamingStats.flatMap((stat) => smallOf[stat] ?? []), switches: gamingQuick, covers: gamingLibrary };
}
