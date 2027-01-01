// The mixer's hard moments as the real host tells them: films with invented devices, programs and sounds, played and written by
// tests/EmberDeck.Tests/MixerFilmsTests.cs. The real cards play them in mixerCard.test.tsx and mixerDirect.test.tsx.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AudioDevice, AudioSession } from "../types";

/** Only what is new since the entry before: the devices when one changed, sessions that came or changed, the ids of ended ones. */
interface Entry { at: number; /** Whether the host reads levels; at first it does. */ levels?: boolean; devices?: AudioDevice[]; sessions?: AudioSession[]; gone?: string[]; mark?: string; tap?: "mute" | "unmute"; sends?: object }
const films = JSON.parse(readFileSync(join(__dirname, "mixer-films.json"), "utf8")) as { name: string; film: Entry[] }[];
export const filmNames = films.map((one) => one.name);

/** `wait`: ms since the picture before. `mark`: a moment to look at; `tap`: what the person does there, and what that sends. */
export interface Picture extends Pick<Entry, "at" | "mark" | "tap" | "sends"> { wait: number; levels?: true; devices: AudioDevice[]; sessions: AudioSession[] }
export function film(name: string): Picture[] {
  const sessions = new Map<string, AudioSession>();
  let devices: AudioDevice[] = [], levels = true, last = 0;
  return films.find((one) => one.name === name)!.film.map((entry) => {
    devices = entry.devices ?? devices;
    levels = entry.levels ?? levels;
    for (const id of entry.gone ?? []) sessions.delete(id);
    for (const session of entry.sessions ?? []) sessions.set(session.id, session);
    const wait = (entry.at - last) * 1000;
    last = entry.at;
    return { at: entry.at, wait, levels: levels || undefined, devices, sessions: [...sessions.values()], mark: entry.mark, tap: entry.tap, sends: entry.sends };
  });
}

/** Watches a film on a card: nobody stands there twice, the ones who stay keep their order, a new program comes after the last one
 * (only where places are short into the place of one it takes), the microphone is always the last one, and nobody goes and is back a
 * moment later. `seen`: what stood there at each mark. */
export function watcher() {
  const seen: Record<string, string[]> = {}, left = new Map<string, number>(), faults: string[] = [];
  let before: string[] = [];
  return {
    seen, faults,
    look({ at, mark }: Picture, shown: string[]) {
      // (A sentence stands where the programs would be.)
      const places = shown.filter((text) => !text.endsWith(".")), stay = places.filter((name) => before.includes(name)), order = (list: string[]) => list.filter((name) => stay.includes(name)).join(", ");
      if (new Set(places).size < places.length) faults.push(`${at} s: twice in ${places.join(", ")}`);
      if (order(before) !== order(places)) faults.push(`${at} s: moved from ${before.join(", ")} to ${places.join(", ")}`);
      if (places.includes("Mikro") && places.at(-1) !== "Mikro") faults.push(`${at} s: the microphone is not the last one in ${places.join(", ")}`);
      // Only programs may come between the ones who stay, and only when just as many left.
      const came = places.filter((name) => !before.includes(name) && name !== "Mikro"), gone = before.filter((name) => !places.includes(name)).length, last = Math.max(-1, ...stay.filter((name) => name !== "Mikro").map((name) => places.indexOf(name)));
      if (came.filter((name) => places.indexOf(name) < last).length > gone) faults.push(`${at} s: ${came.join(", ")} came into the row: ${places.join(", ")}`);
      for (const name of places) if (!before.includes(name) && at - (left.get(name) ?? -9) < 3) faults.push(`${at} s: ${name} was gone for ${at - left.get(name)!} s`);
      for (const name of before) if (!places.includes(name)) left.set(name, at);
      if (mark) seen[mark] = shown;
      before = places;
    },
  };
}
