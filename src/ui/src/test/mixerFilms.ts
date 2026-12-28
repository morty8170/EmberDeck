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

/** Watches a film on a card: nobody stands there twice, nobody who stays moves (only the microphone, always the last one, when
 * the row gets longer), and nobody goes and is back a moment later. `seen`: what stood there at each mark. */
export function watcher() {
  const seen: Record<string, string[]> = {}, left = new Map<string, number>(), faults: string[] = [];
  let before: string[] = [];
  const sentence = (text: string) => text.endsWith("."), names = (list: string[]) => list.filter((name) => name !== "_");
  return {
    seen, faults,
    /** `slots`: how many places the row has (a sentence fills all free ones); missing: a card without gaps, where only the
     * order counts. */
    look({ at, mark }: Picture, shown: string[], slots?: number) {
      const places = shown.flatMap((text) => (sentence(text) ? Array<string>((slots ?? shown.length) - shown.length + 1).fill("_") : [text])), stay = names(places).filter((name) => before.includes(name));
      const spot = (list: string[], name: string) => (name === "Mikro" && list.at(-1) === name && before.length !== places.length ? "last" : list.indexOf(name));
      const order = (list: string[]) => (slots ? stay.map((name) => `${name} ${spot(list, name)}`) : list.filter((name) => stay.includes(name))).join(", ");
      if (new Set(names(places)).size < names(places).length) faults.push(`${at} s: twice in ${places.join(", ")}`);
      if (order(before) !== order(places)) faults.push(`${at} s: moved from ${before.join(", ")} to ${places.join(", ")}`);
      for (const name of names(places)) if (!before.includes(name) && at - (left.get(name) ?? -9) < 3) faults.push(`${at} s: ${name} was gone for ${at - left.get(name)!} s`);
      for (const name of names(before)) if (!places.includes(name)) left.set(name, at);
      if (mark) seen[mark] = shown;
      before = places;
    },
  };
}
