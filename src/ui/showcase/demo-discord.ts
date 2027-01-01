// Discord on the demo PC, for looking at every Discord place (discord.showcase.ts): invented servers, channels and first names
// with faces drawn here (48 x 48). Two people have no picture, as in life. Nothing of it is real or taken from anywhere.
import type { DiscordMessage } from "../src/DiscordText";
import type { DiscordPerson, DiscordRoom, DiscordState, DiscordVoiceMember, Snapshot } from "../src/types";
import { demoBundle, eveningSound } from "./demo-data";

const drawn = (body: string) => "data:image/svg+xml;base64," + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 48 48">${body}</svg>`).toString("base64");
const faces: Record<string, string> = {
  Du: '<rect width="48" height="48" fill="#5b2f4f"/><circle cx="31" cy="21" r="8.500" fill="#ffc27a"/><path d="M0 31c10-7 18-5 26-1s14 4 22-1v19H0z" fill="#94454a"/><path d="M0 39c12-5 24-3 48 1v8H0z" fill="#3b2037"/>',
  Alex: '<rect width="48" height="48" fill="#2f6a70"/><path d="M10 11l9.500 7h9L38 11l1 17c0 7-8 13-15 14-7-1-15-7-15-14z" fill="#ea8440"/><path d="M9.200 27C15 27 20 31 24 42 28 31 33 27 38.800 27c.6 8-7.800 14-14.800 15-7-1-15.400-7-14.800-15z" fill="#fff3e4"/><circle cx="17.500" cy="26" r="1.900" fill="#2a1c1c"/><circle cx="30.500" cy="26" r="1.900" fill="#2a1c1c"/><circle cx="24" cy="39.500" r="2.400" fill="#2a1c1c"/>',
  Robin: '<rect width="48" height="48" fill="#bfd6c6"/><path d="M10 31c0-10 7-17 15-17 7 0 11 4.500 11 9l6 2.500-6 2.500c0 9-6 14-14 14-7 0-12-4-12-11z" fill="#6d5b4d"/><path d="M26 19.500c6 0 10 2 10 7C36 35 30 41 22.500 41c5.500-5 3-13 3.500-21.500z" fill="#dc5c30"/><circle cx="29.500" cy="20.500" r="1.900" fill="#1d1613"/><path d="M4 27l9 3-2 6z" fill="#574739"/>',
  Kim: '<rect width="48" height="48" fill="#202c5a"/><path d="M30 9a15.500 15.500 0 1 0 9.500 23A13.500 13.500 0 0 1 30 9z" fill="#ffe2a0"/><circle cx="37" cy="14" r="1.600" fill="#fff"/><circle cx="41" cy="24" r="1.200" fill="#fff"/><circle cx="33" cy="22" r="1" fill="#fff"/>',
  Noa: '<rect width="48" height="48" fill="#f3b9a3"/><path d="M20 37V16a4.500 4.500 0 0 1 9 0v21z" fill="#3e7f59"/><path d="M20 30h-3a5 5 0 0 1-5-5v-3a2 2 0 0 1 4 0v3a1.500 1.500 0 0 0 1.500 1.500H20zM29 27h2.500A1.500 1.500 0 0 0 33 25.500V21a2 2 0 0 1 4 0v5a5 5 0 0 1-5 5h-3z" fill="#3e7f59"/><path d="M15 35h19l-2.500 11h-14z" fill="#b1523c"/>',
  Bea: '<rect width="48" height="48" fill="#7fb3d9"/><ellipse cx="19" cy="17" rx="7" ry="9" fill="#eef6fb" transform="rotate(-24 19 17)"/><ellipse cx="30" cy="17" rx="7" ry="9" fill="#eef6fb" transform="rotate(24 30 17)"/><ellipse cx="24" cy="30" rx="14" ry="10.500" fill="#f7c843"/><path d="M19 20.500c-2 6-2 13 0 19h4.500V19.600zM28.500 20v20.300c2-.4 3.600-1 5-1.900 1.300-5 1.300-11 0-16.200z" fill="#2c2420"/><circle cx="14" cy="28" r="1.700" fill="#2c2420"/>',
  Jules: '<rect width="48" height="48" fill="#84cad0"/><path d="M2 36l15-22 9 13 5-7 15 16z" fill="#2f6170"/><path d="M17 14l-5.500 8 4 1.500 2.500-2.500 3 2.500 1.500-1.500z" fill="#fff"/><rect y="35" width="48" height="13" fill="#3f8a94"/><path d="M8 40h12M24 43h14" stroke="#a7dde1" stroke-width="1.600"/>',
  Lou: '<rect width="48" height="48" fill="#b79ddb"/><path d="M10 12l9 6h10l9-6v17c0 7-6 12-14 12s-14-5-14-12z" fill="#3a3046"/><circle cx="18" cy="27" r="3" fill="#b5e08a"/><circle cx="30" cy="27" r="3" fill="#b5e08a"/><path d="M22.500 32h3L24 34z" fill="#f0a7b4"/>',
  Mika: '<rect width="48" height="48" fill="#37255f"/><circle cx="24" cy="24" r="10.500" fill="#f18c7c"/><path d="M14 21c6 2 14 2 20-1M15 28c6 2 12 2 18 0" stroke="#d96b66" stroke-width="2" fill="none"/><ellipse cx="24" cy="24" rx="20" ry="5.500" fill="none" stroke="#ffdcab" stroke-width="2.200" transform="rotate(-18 24 24)"/>',
  Nika: '<rect width="48" height="48" fill="#6b9c65"/><path d="M19 25h10l2 15c-3 2.500-11 2.500-14 0z" fill="#f6ead6"/><path d="M8 27C8 16 15 10 24 10s16 6 16 17c-5 2-27 2-32 0z" fill="#d7443f"/><circle cx="18" cy="19" r="2.800" fill="#fff"/><circle cx="28" cy="16" r="2.200" fill="#fff"/><circle cx="32" cy="23" r="2.600" fill="#fff"/>',
  Toni: '<rect width="48" height="48" fill="#dd9450"/><circle cx="24" cy="24" r="17" fill="#241d22"/><circle cx="24" cy="24" r="12.500" fill="none" stroke="#4a3e46" stroke-width="1.200"/><circle cx="24" cy="24" r="6.500" fill="#f5dcb6"/><circle cx="24" cy="24" r="1.800" fill="#241d22"/>',
};
const logos = {
  crew: '<rect width="48" height="48" fill="#3a2a5e"/><circle cx="33" cy="17" r="7" fill="#ffb87f"/><path d="M4 48V27h8v-7h8v13h6V22h9v11h9v15z" fill="#171226"/><path d="M8 31h2M15 25h2M15 30h2M29 27h2M29 32h2M38 37h2" stroke="#ffd59a" stroke-width="2"/>',
  woods: '<rect width="48" height="48" fill="#1f4a3f"/><path d="M8 40l7-22 7 22zM29 40l6-18 7 18z" fill="#123029"/><path d="M20 21h9l1.500 14h-12z" fill="#ffcf70"/><path d="M19 21l5.500-6 5.500 6zM18 35h13v3H18z" fill="#f4e3c2"/><path d="M24.500 15v-5" stroke="#f4e3c2" stroke-width="2"/>',
  shop: '<rect width="48" height="48" fill="#2f5a86"/><circle cx="24" cy="24" r="10" fill="none" stroke="#e7f0f8" stroke-width="5"/><path d="M24 8v6M24 34v6M8 24h6M34 24h6M12.700 12.700l4.200 4.200M31.100 31.100l4.200 4.200M12.700 35.300l4.200-4.200M31.100 16.900l4.200-4.200" stroke="#e7f0f8" stroke-width="5"/>',
};
/** A moving own picture: two plain colours in turn, 96 x 96, written here as a GIF (every second pixel starts the table of codes anew,
 * so a code is always three bits long). */
function moving(): string {
  const side = 96, frame = (colour: number) => {
    const bytes: number[] = [];
    let held = 0, bits = 0;
    const put = (code: number) => { held |= code << bits; bits += 3; while (bits >= 8) { bytes.push(held & 255); held >>= 8; bits -= 8; } };
    for (let i = 0; i < side * side; i++) { if (i % 2 === 0) put(4); put(colour); }
    put(5); if (bits) bytes.push(held & 255);
    const blocks: number[] = [];
    for (let i = 0; i < bytes.length; i += 255) { const block = bytes.slice(i, i + 255); blocks.push(block.length, ...block); }
    return [0x21, 0xf9, 4, 0, 40, 0, 0, 0, 0x2c, 0, 0, 0, 0, side, 0, side, 0, 0, 2, ...blocks, 0];
  };
  return "data:image/gif;base64," + Buffer.from([...Buffer.from("GIF89a"), side, 0, side, 0, 0x81, 0, 0, 0xff, 0xc2, 0x7a, 0x94, 0x45, 0x4a, 0x5b, 0x2f, 0x4f, 0, 0, 0, ...[0x21, 0xff, 11], ...Buffer.from("NETSCAPE2.0"), 3, 1, 0, 0, 0, ...frame(0), ...frame(1), 0x3b]).toString("base64");
}
/** Everybody, in one order: their id says who they are on every place. */
const all = ["Du", "Alex", "Robin", "Sam", "Kim", "Noa", "Bea", "Charlie", "Jules", "Lou", "Mika", "Nika", "Toni"];
const idOf = (name: string) => String(1001 + (all.includes(name) ? all.indexOf(name) : 100 + [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0)));
const person = (name: string, more: { mute?: boolean; off?: boolean; deaf?: boolean } = {}): DiscordVoiceMember => ({ nick: name, mute: !!more.mute,
  user: { id: idOf(name), username: name.toLowerCase(), global_name: name, ...(faces[name] ? { avatarData: drawn(faces[name]) } : {}) }, voice_state: { mute: false, deaf: false, self_mute: !!more.off, self_deaf: !!more.deaf, suppress: false } });
const sits = (names: string[]): DiscordRoom => ({ count: names.length, people: names.map((name): DiscordPerson => ({ id: idOf(name), name, mute: name === "Jules", deaf: false, ...(faces[name] ? { avatarData: drawn(faces[name]) } : {}) })) });

/** How many are in the call, or that there is none ("free"), no connection ("off"). */
export type Round = "four" | "one" | "two" | "seven" | "twelve" | "full" | "thirty" | "long" | "free" | "off";
export interface DiscordScene {
  round: Round; de: boolean;
  /** Discord does not tell who sits in the other channels. */ silent?: boolean;
  /** The own microphone: muted in Discord, in Windows, in both; the sound off; muted by the server. */ mic?: "discord" | "windows" | "both" | "deaf" | "server";
  /** Nobody speaks, nothing saved yet. */ calm?: boolean; empty?: boolean;
  /** A private call: Discord names no server for it. */ alone?: boolean;
  /** The own picture is an animation. */ moves?: boolean;
  /** The call's server has thirty voice channels, as large ones do. */ large?: boolean;
}
const rounds: Record<Exclude<Round, "free" | "off">, DiscordVoiceMember[]> = {
  one: [person("Du")], two: [person("Du"), person("Alex")],
  four: [person("Du"), person("Alex"), person("Robin", { mute: true }), person("Sam", { off: true })],
  seven: [person("Du"), person("Alex"), person("Bea", { mute: true }), person("Charlie"), person("Kim"), person("Robin"), person("Sam", { off: true })],
  twelve: [person("Du"), person("Alex"), person("Bea", { mute: true }), person("Charlie"), person("Jules", { off: true }), person("Kim"), person("Lou"), person("Mika"), person("Nika", { off: true }), person("Noa"), person("Robin"), person("Sam", { deaf: true })],
  full: [...all.map((name) => person(name)), ...Array.from({ length: 12 }, (_, i) => person(`Gast ${i + 1}`))],
  thirty: [...all.map((name) => person(name)), ...Array.from({ length: 17 }, (_, i) => person(`Gast ${i + 1}`))],
  long: [person("Du"), person("Maximiliane-Charlotte von Hohenstein"), person("xX_Skyline_Drifter_Xx"), person("Bo", { mute: true, off: true })],
};
export const channelNames = (de: boolean) => ({ here: de ? "Spieleabend" : "Game night", lounge: "Lounge", coop: de ? "Koop-Runde" : "Co-op round", music: de ? "Musikzimmer" : "Music room", team: de ? "Teamrunde" : "Team round", long: de ? "Besprechung der gesamten Projektgruppe am Freitag" : "The whole project group's meeting on Friday" });

/** The demo PC with this Discord; `desk` is what its Discord answers (shim.ts). */
export function discordBundle({ round, de, silent, mic, calm, empty, alone, moves, large }: DiscordScene) {
  const bundle = demoBundle(), names = channelNames(de), shop = de ? "Werkstatt" : "Workshop", long = round === "long";
  const guilds = [{ id: "3001", name: long ? "Skyline Crew – Offizieller Community-Server" : "Skyline Crew", icon: drawn(logos.crew) }, { id: "3002", name: "Lantern Woods", icon: drawn(logos.woods) }, { id: "3003", name: shop, icon: drawn(logos.shop) }];
  const at = (id: string, name: string, guild: number) => ({ id, name, guildId: guilds[guild].id, guildName: guilds[guild].name });
  const favorites = empty ? [] : [at("2001", long ? names.long : names.here, 0), at("2002", names.lounge, 0), at("2003", names.coop, 1), at("2004", names.music, 0), at("2005", names.team, 2)];
  const members = round === "free" || round === "off" ? null : structuredClone(rounds[round]);
  if (members && mic === "server") members[0].voice_state!.mute = true;
  const sound = eveningSound(de), [muted, deaf] = [mic === "discord" || mic === "both", mic === "deaf"];
  if (mic === "windows" || mic === "both") sound.devices[2].mute = true;
  if (round !== "free" && round !== "off") sound.sessions[1].title = "Discord";
  const discord = round === "off" ? { ready: false, message: "Discord-Anwendung in den Einstellungen unter Integrationen hinterlegen." } : {
    ready: true, user: { id: idOf("Du"), username: "demo", global_name: "Demo", avatarData: moves ? moving() : drawn(faces.Du) }, audio: { mute: muted, deaf, input: { volume: 80, device_id: "default" }, output: { volume: 100 } },
    ...(members ? { voice: { id: "2001", name: favorites[0]?.name ?? names.here, guild_id: "3001", ...(alone ? {} : { guild: guilds[0] }), since: new Date(Date.now() - (round === "twelve" ? 4_100_000 : 2_538_000)).toISOString(), voice_states: members } } : {}),
  } as DiscordState;
  const away = (list: string[]) => list.filter((name) => !members?.some((one) => one.nick === name));
  const rooms: Record<string, DiscordRoom | null> = silent ? {} : { "2001": sits(members ? [] : ["Alex", "Robin", "Sam"]), "2002": sits(away(["Kim", "Noa"])), "2003": sits(away(["Bea", "Charlie", "Jules", "Lou", "Mika"])), "2004": sits(away(["Toni"])), "2005": sits([]) };
  const halls = large ? Array.from({ length: 27 }, (_, i): [string, string] => [String(2101 + i), `${de ? "Raum" : "Room"} ${i + 1}`]) : [];
  if (!silent) for (const [i, [id]] of halls.entries()) rooms[id] = sits([3, 17, 24].includes(i) ? away(["Kim", "Toni", "Mika"].slice(i % 3)) : []);
  const say = (author: string, minutes: number, content: string, mentioned = false): DiscordMessage => ({ id: `m${minutes}`, author, avatarData: faces[author] ? drawn(faces[author]) : null, content, time: new Date(2026, 11, 31, 20, minutes).getTime(), mentioned, attachments: 0, embeds: 0, edited: false });
  const desk = { guilds,
    channels: { "3001": [["2001", names.here], ["2002", names.lounge], ["2004", names.music], ...halls], "3002": [["2003", names.coop], ["2006", de ? "Lagerfeuer" : "Campfire"]], "3003": [["2005", names.team], ["2007", de ? "Kaffeeküche" : "Coffee corner"]] } as Record<string, [string, string][]>,
    texts: [["4001", de ? "absprachen" : "planning"], ["4002", de ? "bilder" : "pictures"], ["4003", de ? "allgemein" : "general"]] as [string, string][],
    messages: de ? [say("Toni", 22, "Neue Playlist ist im Musikzimmer."), say("Jules", 30, "Wer ist heute Abend dabei?"), say("Robin", 31, "Ich, ab neun."), say("Lou", 36, "Ich auch, bringe noch wen mit."), say("Alex", 41, "Server steht, ihr könnt rein."), say("Kim", 44, "Bringt jemand die Karte vom letzten Mal mit?"), say("Robin", 46, "Hab ich, liegt im Ordner."), say("Bea", 49, "Ich komme zehn Minuten später."), say("Noa", 52, "@Du machst du heute Heiler?", true)]
      : [say("Toni", 22, "New playlist is in the music room."), say("Jules", 30, "Who is in tonight?"), say("Robin", 31, "Me, from nine."), say("Lou", 36, "Me too, bringing a friend."), say("Alex", 41, "The server is up, you can join."), say("Kim", 44, "Can someone bring the map from last time?"), say("Robin", 46, "Got it, it is in the folder."), say("Bea", 49, "I will be ten minutes late."), say("Noa", 52, "@You are you healing tonight?", true)] };
  const snapshot = { ...bundle.snapshot, audio: sound, game: undefined, discord, discordSpeaking: calm || !members ? [] : [idOf("Alex"), ...(round === "twelve" ? [idOf("Mika")] : [])] } as Snapshot;
  return { ...bundle, snapshot, discordRooms: rooms as Record<string, DiscordRoom>, discordDesk: desk, favorites, textFavorites: empty ? [] : [{ id: "4001", name: desk.texts[0][1], guildId: "3001", guildName: guilds[0].name }] };
}
export type DiscordDesk = ReturnType<typeof discordBundle>["discordDesk"];
