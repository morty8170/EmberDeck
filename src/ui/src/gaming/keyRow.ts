// Which keys the Gaming page has in which state, and what the one for the microphone says. Pure: keyRow.test.ts.
//
// The microphone stands first in every state and a key that ends something last, so a finger that wants to be silent never meets
// "Verlassen". Discord has a place only for somebody who uses it: who never set it up reads nothing about it.
import type { MicTruth, MicTurn } from "../discord/micTruth";
import { msg } from "../i18n";
import "../locales/en-discord37";
import "../locales/en-gaming";
import type { DiscordState } from "../types";

/** "call": in one. "free": connected, in none. "off": set up, but it does not answer. "silent": never set up, or nobody knows yet. */
export type DiscordPlace = "call" | "free" | "off" | "silent";
/** The host's own words while it looks for Discord the first time, and while no application is saved (DiscordConnection.cs, NotSetUp). */
export const lookingForDiscord = "Discord wird geprüft.", discordNotSetUp = "Discord-Anwendung in den Einstellungen unter Integrationen hinterlegen.";
export function discordPlace(discord: Pick<DiscordState, "ready" | "message" | "voice"> | undefined): DiscordPlace {
  if (discord?.ready) return discord.voice?.id ? "call" : "free";
  return !discord?.message || discord.message === lookingForDiscord || discord.message === discordNotSetUp ? "silent" : "off";
}

/** "join0" …: a favourite voice channel; "channels": none is saved, so the key leads to them; "discord": it does not answer. */
export type KeyId = "mic" | "clip" | "shot" | "sound" | "leave" | "channels" | "discord" | `join${number}`;
/** `channels`: how many favourites there are, `joins`: how many of them have a key where no game runs. */
export function keyRow({ game, discord, channels, joins = 2 }: { game: boolean; discord: DiscordPlace; channels: number; joins?: number }): KeyId[] {
  const join = (most: number): KeyId[] => channels ? Array.from({ length: Math.min(most, channels) }, (_, i) => `join${i}` as const) : ["channels"];
  if (game) return ["mic", "clip", ...(discord === "call" ? ["sound", "leave"] as const : ["shot", ...(discord === "free" ? join(1) : discord === "off" ? ["discord"] as const : [])] as const)];
  return ["mic", ...(discord === "call" ? ["sound", "leave"] as const : discord === "free" ? join(joins) : discord === "off" ? ["discord"] as const : [])];
}

/** What one of the keys says for the line below them. `news`: it answers a tap right now. */
export interface Noted { id: string; line?: readonly string[]; tone?: string; pressed?: boolean; news?: boolean }
/** The keys are symbols, so one line below them says in words what matters most: what a tap just did, else whether the person is muted and where, else a
 * key that does not work, else that the microphone is on. */
export function keyNote<K extends Noted>(keys: readonly K[]): K | undefined {
  const says = keys.filter(({ line }) => line?.some(Boolean)), mic = says.find(({ id }) => id === "mic");
  return says.find(({ news }) => news) ?? (mic?.pressed ? mic : says.find(({ tone }) => tone === "wrong") ?? mic);
}

/** What the key of the microphone says: `muted` where nobody hears the person, `turn`: what a tap does. `unknown`: this device may not know. */
export interface MicSays { muted: boolean; name: string; line: string; turn: MicTurn; missing?: true; unknown?: true }
const off = msg("Mikro stumm");
export const everywhere = msg("für alle Programme");
/** `truth`: with Discord only while in a call (micTruth without `everywhere`): outside one nobody hears the person there. */
export function micSays({ windows, by, discord, lift }: MicTruth): MicSays {
  if (windows === "none") return { muted: true, name: msg("Kein Mikrofon"), line: msg("Windows findet keines"), turn: {}, missing: true };
  if (by) return { muted: true, name: off, turn: lift, line: discord === "server" ? msg("vom Server") : by === "both" ? msg("in Discord und Windows") : by === "windows" ? everywhere : discord === "sound" ? msg("weil der Ton aus ist") : msg("nur in Discord") };
  if (windows === "unknown") return { muted: false, name: msg("Mikrofon"), line: msg("Nicht freigegeben"), turn: {}, unknown: true };
  return { muted: false, name: msg("Mikro an"), line: windows === "partly" ? msg("Eines ist stumm") : everywhere, turn: { windows: true } };
}
