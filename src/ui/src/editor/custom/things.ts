// What the shelf of an own widget offers: every value, switch and button there is, each complete from the first moment
// (look, unit, range, warning, name, symbol). Pure data over what the PC knows now; the shelf draws it (Shelf.tsx).
import "../../locales/en-editors";
import { Activity, BatteryMedium, Bell, BellOff, Calculator, CalendarDays, CircuitBoard, Clock, Cpu, Disc3, Download, Fan, Gamepad2, Gauge, Globe, HardDrive, Hourglass, Image, MemoryStick, MessageCircle, MicOff, Microchip, Music, Percent, Play, ShieldAlert,
  Thermometer, Timer, Type, Upload, UserRound, Users, Volume2, Zap, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Action, Block, DataSource } from "../../custom";
import type { HaControl } from "../../haControls";
import { defaultSensorIds, graphicsTemperature, processorTemperature, vramLoad } from "../../hardware";
import { hotkeyActions, type HotkeyAction } from "../../hotkeys";
import { msg, t, tIn } from "../../i18n";
import { powerActionIds, powerTitles, type PowerAction } from "../../power";
import { fold } from "../../search";
import type { Profile, Sensor, Snapshot } from "../../types";
import type { Ask, Deed } from "../shortcuts/deeds";
import { signIcon } from "../signs";
import { warnColor } from "./customDoc";

export type AreaId = "pc" | "net" | "music" | "time" | "buttons";
/** What the PC has: only that is offered. */
export interface Shop {
  snapshot: Pick<Snapshot, "sensors" | "haStatus" | "discord">;
  shortcuts: Profile["shortcuts"];
  audioProfiles: readonly { id: string; name: string }[];
  ha: readonly HaControl[];
}
export interface Thing {
  id: string;
  area: AreaId;
  /** German; t() where it is shown. */
  board: string;
  /** In the interface language. */
  name: string;
  words: string;
  icon: LucideIcon;
  /** Tells it apart from one with the same name. */
  line?: string;
  /** The search: what it is called as well, the words that mean this and nothing else, and how much later than others it comes when both fit. */
  also?: string;
  meant?: string;
  later?: number;
  /** Its symbol where it becomes a button. */
  sign?: string;
  /** A button that does what the switch with this id does: the shelf shows one of the two (onShelf). */
  twin?: string;
  /** Belongs to a button alone: it has a name here, but is not on the shelf. */
  own?: true;
  /** Its own picture in place of the symbol. */
  picture?: ReactNode;
  /** It becomes a shortcut of the button's own (more.tsx). */
  deed?: Deed;
  /** Needs something from the person first: a web address, a picture. */
  asks?: Ask | "image";
  /** The part without its id. `input`: the web address. */
  make(input?: string): Omit<Block, "id">;
}

const boards = { load: msg("Auslastung"), heat: msg("Temperaturen"), drives: msg("Laufwerk und Akku"), game: msg("Spiel"), sensors: msg("Alle Messwerte"), own: msg("Selbst ausrechnen"), net: msg("Internet"), playing: msg("Was gerade läuft"), sound: msg("Lautstärke und Mikrofon"),
  talk: msg("Gespräch"), clock: msg("Uhr und Datum"), switches: msg("Schalter"), media: msg("Musik"), pc: msg("PC"), deck: msg("EmberDeck"), discord: msg("Discord"), shortcuts: msg("Deine Shortcuts"), home: msg("Zuhause"), more: msg("Webseite, Text und Bild") } as const;

const red = (limit: number): Pick<Block, "rules"> => ({ rules: [{ op: ">", value: String(limit), color: warnColor }] });
const full = { unit: "%", min: 0, max: 100 } as const;
/** Knows only on and off, or names: said in words. */
const said = { word: true } as const;
const value = (id: string, area: AreaId, board: string, name: string, icon: LucideIcon, words: string, source: DataSource, look: Partial<Block> = {}): Thing =>
  ({ id, area, board, name, icon, words, make: () => ({ type: "value", label: name.slice(0, 60), source, ...structuredClone(look) }) });

/* ---------- values ---------- */
function measured({ sensors }: Shop["snapshot"]): Thing[] {
  const [, gpu] = defaultSensorIds(sensors), at = (id: string | undefined) => sensors.find((s) => s.id === id);
  const graphics = at(gpu), cpuHeat = processorTemperature(sensors), gpuHeat = graphics && graphicsTemperature(sensors, graphics.group);
  const named: [string, string, string, LucideIcon, string, Sensor | undefined, Partial<Block>][] = [
    ["cpu", boards.load, t("Prozessor"), Cpu, "cpu processor auslastung last rechenleistung load usage", at("windows/cpu/load"), { type: "ring", ...full, ...red(90) }],
    ["gpu", boards.load, t("Grafik"), CircuitBoard, "gpu grafikkarte graphics card auslastung last load usage", graphics, { type: "ring", ...full }],
    ["vram", boards.load, t("Grafikspeicher"), Microchip, "vram gpu grafikkarte speicher belegt voll video memory graphics card usage", vramLoad(sensors, gpu), { type: "ring", label: "VRAM", ...full, ...red(90) }],
    ["ram", boards.load, t("Arbeitsspeicher"), MemoryStick, "ram speicher memory auslastung belegt usage", at("windows/ram/load"), { type: "ring", label: "RAM", ...full, ...red(90) }],
    ["cpuHeat", boards.heat, t("Prozessor-Temperatur"), Thermometer, "cpu processor temperature grad heiß warm hitze heat hot degrees", cpuHeat, { unit: "°C", ...red(85) }],
    ["gpuHeat", boards.heat, t("Grafik-Temperatur"), Thermometer, "gpu grafikkarte graphics temperature grad heiß warm hitze heat hot degrees", gpuHeat, { unit: "°C", ...red(85) }],
  ];
  const first = named.flatMap(([id, board, name, icon, words, sensor, look]) => (sensor ? [{ ...value(id, "pc", board, name, icon, words, { kind: "sensor", id: sensor.id }, look), ...(id === "vram" ? { meant: id } : {}) }] : []));
  const taken = new Set(named.map(([, , , , , sensor]) => sensor?.id)), kinds: Record<string, [LucideIcon, string]> = { Load: [Percent, "auslastung last usage"], Temperature: [Thermometer, "temperatur grad heiß warm heat hot"], Fan: [Fan, "lüfter drehzahl kühlung cooling speed"],
    Clock: [Activity, "takt frequenz mhz frequency"], Power: [Zap, "leistung verbrauch watt consumption"], Voltage: [Zap, "spannung volt"], Data: [HardDrive, "daten menge"], Throughput: [Activity, "durchsatz geschwindigkeit speed"] };
  const rest = sensors.filter((s) => !taken.has(s.id)).map((s): Thing => {
    const [icon, words] = kinds[s.kind] ?? [Gauge, ""];
    return { ...value(`sensor:${s.id}`, "pc", boards.sensors, t(s.name), icon, `${words} ${s.kind} ${t(s.group)}`, { kind: "sensor", id: s.id }, { unit: s.unit.slice(0, 12) || undefined, ...(s.unit === "%" ? { min: 0, max: 100 } : {}) }), line: t(s.group) };
  });
  return [...first, ...system(), ...rest,
    { id: "formula", area: "pc", board: boards.own, name: t("Selbst ausrechnen"), icon: Calculator, words: "formel rechnen summe durchschnitt mittelwert plus minus formula calculate sum average math",
      make: () => ({ type: "value", label: t("Rechnung"), source: { kind: "formula", expr: "a", vars: { a: { kind: "sensor", id: "windows/cpu/load" } } } }) }];
}
const system = (): Thing[] => [
  value("system:storageUsed", "pc", boards.drives, t("Laufwerk belegt"), HardDrive, "festplatte ssd speicherplatz voll drive disk used space c", { kind: "system", field: "storageUsed" }, { type: "bar", ...full, ...red(90) }),
  value("system:storageFree", "pc", boards.drives, t("Laufwerk frei"), HardDrive, "festplatte ssd speicherplatz platz drive disk free space c", { kind: "system", field: "storageFree" }, { unit: "GB" }),
  value("system:battery", "pc", boards.drives, t("Niedrigster Akku"), BatteryMedium, "akku batterie maus tastatur headset kabellos battery lowest wireless", { kind: "system", field: "battery" }, { type: "ring", ...full }),
  value("game:fps", "pc", boards.game, t("FPS"), Gauge, "bilder pro sekunde bildrate framerate spiel frames game", { kind: "game", field: "fps" }),
  value("game:low1", "pc", boards.game, t("1 %-Low"), Gauge, "fps bilder pro sekunde ruckeln framerate spiel frames game stutter", { kind: "game", field: "low1" }),
  value("game:title", "pc", boards.game, t("Laufendes Spiel"), Gamepad2, "name titel game running title", { kind: "game", field: "title" }),
];
const fixed = (): Thing[] => [
  value("network:down", "net", boards.net, t("Download"), Download, "herunterladen runter geschwindigkeit netzwerk wlan lan speed network wifi", { kind: "network", field: "down" }, { type: "graph", unit: "Mbit/s", decimals: 1 }),
  value("network:up", "net", boards.net, t("Upload"), Upload, "hochladen rauf geschwindigkeit netzwerk wlan lan speed network wifi", { kind: "network", field: "up" }, { type: "graph", unit: "Mbit/s", decimals: 1 }),
  value("network:ping", "net", boards.net, t("Ping"), Activity, "verzögerung latenz reaktion netzwerk wlan lan latency network wifi", { kind: "network", field: "ping" }, { unit: "ms", ...red(80) }),
  value("media:title", "music", boards.playing, t("Lied"), Music, "titel song musik name music title track", { kind: "media", field: "title" }),
  value("media:artist", "music", boards.playing, t("Interpret"), UserRound, "künstler sänger band musik artist singer music", { kind: "media", field: "artist" }),
  value("media:album", "music", boards.playing, t("Album"), Disc3, "platte musik music record", { kind: "media", field: "album" }),
  value("media:progress", "music", boards.playing, t("Fortschritt"), Hourglass, "lied song balken position progress played", { kind: "media", field: "progress" }, { type: "bar", ...full }),
  value("media:playing", "music", boards.playing, t("Läuft gerade"), Play, "wiedergabe pause musik playing paused music", { kind: "media", field: "playing" }, said),
  value("audio:volume", "music", boards.sound, t("Lautstärke"), Volume2, "ton laut leise lauter leiser volume sound loud", { kind: "audio", field: "volume" }, { type: "bar", ...full }),
  value("audio:micMuted", "music", boards.sound, t("Mikrofon"), MicOff, "mikro stumm an aus microphone mic muted", { kind: "audio", field: "micMuted" }, said),
  value("time:time", "time", boards.clock, t("Uhrzeit"), Clock, "uhr zeit spät clock time", { kind: "time", field: "time" }),
  value("time:date", "time", boards.clock, t("Datum"), CalendarDays, "tag monat heute date day month today", { kind: "time", field: "date" }),
  value("time:weekday", "time", boards.clock, t("Wochentag"), CalendarDays, "montag tag heute weekday day today", { kind: "time", field: "weekday" }),
  value("time:seconds", "time", boards.clock, t("Sekunden"), Clock, "uhr zeit clock seconds", { kind: "time", field: "seconds" }, { type: "ring", min: 0, max: 60 }),
  value("deck:unread", "time", boards.deck, t("Neue Meldungen"), Bell, "ungelesen benachrichtigung mitteilung notifications unread new", { kind: "deck", field: "unread" }),
  value("deck:pending", "time", boards.deck, t("Offene Freigaben"), ShieldAlert, "ki anfrage erlauben approvals pending ai request", { kind: "deck", field: "pending" }),
  value("state:dnd", "time", boards.deck, t("Nicht stören"), BellOff, "ruhe stumm an aus do not disturb quiet", { kind: "deck", field: "dnd" }, said),
  value("system:sleepLeft", "time", boards.deck, t("Sleep-Timer"), Timer, "einschlafen minuten rest sleep minutes left", { kind: "system", field: "sleepLeft" }, { unit: "min" }),
  value("system:powerPlan", "time", boards.deck, t("Energiesparplan"), Zap, "strom leistung power plan energy", { kind: "system", field: "powerPlan" }),
];
const talk = (): Thing[] => [
  value("discord:channel", "music", boards.talk, t("Sprachkanal"), MessageCircle, "discord raum gespräch voice channel", { kind: "discord", field: "channel" }),
  value("discord:members", "music", boards.talk, t("Teilnehmer"), Users, "discord leute wie viele people members", { kind: "discord", field: "members" }),
  value("discord:speaking", "music", boards.talk, t("Wer spricht"), UserRound, "discord redet speaking talking", { kind: "discord", field: "speaking" }, said),
  value("discord:muted", "music", boards.talk, t("Discord-Mikro"), MicOff, "discord stumm an aus muted", { kind: "discord", field: "muted" }, said),
];

/* ---------- switches and buttons ---------- */
const press = (id: string, board: string, name: string, sign: string, words: string, action: Action): Thing =>
  ({ id, area: "buttons", board, name, icon: signIcon(sign)!, sign, words, make: () => ({ type: "button", label: name.slice(0, 60), sign, action: structuredClone(action) }) });
const toggle = (id: string, board: string, name: string, icon: LucideIcon, words: string, source: DataSource, action: Action): Thing =>
  ({ id, area: "buttons", board, name, icon, words, make: () => ({ type: "toggle", label: name.slice(0, 60), source, action: structuredClone(action) }) });
const deck = (action: HotkeyAction, board: string, sign: string, words: string) => press(`deck:${action}`, board, hotkeyActions[action], sign, words, { kind: "deck", action });
/** A shorter name than the one in the list of keyboard shortcuts. */
const called = (name: string, sign: string, action: HotkeyAction): Pick<Thing, "name" | "make"> => ({ name, make: () => ({ type: "button", label: name, sign, action: { kind: "deck", action } }) });
const power: Record<PowerAction, [string, string]> = {
  lock: ["lock", "abschließen pc sperren lock"], sleep: ["moon", "standby schlafen ruhe sleep"], displayoff: ["monitorOff", "monitor schwarz dunkel screen off display"], hibernate: ["hibernate", "schlafen hibernate"],
  logoff: ["logout", "benutzer konto ausloggen sign out log off"], restart: ["restart", "neustart reboot restart"], shutdown: ["power", "ausschalten aus ausmachen shut down turn off"],
};
/** Locking and the screens can be reached in two ways that do the same; the shelf shows each once. */
const twins: Partial<Record<HotkeyAction, PowerAction>> = { lock: "lock", displayOff: "displayoff" };
const plain = (action: Action): Action => (action.kind === "deck" && twins[action.action] ? { kind: "power", action: twins[action.action]! } : action);
/** Both do the same (whether one asks first does not count). */
export function sameAction(a: Action | undefined, b: Action | undefined): boolean {
  const text = (action: Action | undefined) => action && JSON.stringify({ ...plain(action), confirm: undefined });
  return text(a) === text(b);
}
const homeSigns: Record<string, string> = { light: "light", switch: "toggle", input_boolean: "toggle", fan: "fan", scene: "film", script: "zap", media_player: "speaker" };

const buttons = ({ shortcuts, audioProfiles, ha }: Shop, talks: boolean, home: boolean): Thing[] => [
  toggle("switch:dnd", boards.switches, t("Nicht stören"), BellOff, "ruhe meldungen aus do not disturb quiet", { kind: "deck", field: "dnd" }, { kind: "deck", action: "dnd" }),
  toggle("switch:mic", boards.switches, t("Mikro stumm"), MicOff, "mikrofon microphone mute", { kind: "audio", field: "micMuted" }, { kind: "deck", action: "micMute" }),
  toggle("switch:playing", boards.switches, t("Musik an"), Music, "wiedergabe pause play music", { kind: "media", field: "playing" }, { kind: "deck", action: "mediaToggle" }),
  ...(talks ? [toggle("discord:mute", boards.switches, t("Discord stumm"), MicOff, "mikro mute", { kind: "discord", field: "muted" }, { kind: "deck", action: "discordMute" })] : []),
  deck("mediaPrevious", boards.media, "back", "zurück lied song voriger previous track"),
  deck("mediaToggle", boards.media, "play", "musik start stopp play pause music"),
  deck("mediaNext", boards.media, "next", "weiter lied song überspringen next skip track"),
  ...audioProfiles.map(({ id, name }) => ({ ...press(`audio:${id}`, boards.media, name, "headphones", "ton ausgabe audioprofil sound profile output", { kind: "audio", profile: id }), line: t("Audioprofil") })),
  ...(["discordMute", "discordDeafen"] as const).map((action) => ({ ...(talks && action === "discordMute" ? { twin: "discord:mute" } : {}), ...deck(action, talks ? boards.discord : boards.deck, action === "discordMute" ? "micOff" : "deafen", "gespräch mute deafen voice") })),
  ...powerActionIds.map((action) => press(`power:${action}`, boards.pc, powerTitles[action], ...power[action], { kind: "power", action })),
  { ...deck("powerPlanNext", boards.pc, "zap", "strom energiesparplan nächster leistung power plan next"), ...called(t("Energieplan wechseln"), "zap", "powerPlanNext") },
  { ...deck("micMute", boards.pc, "micOff", "mikrofon microphone mute"), twin: "switch:mic" },
  deck("captureShot", boards.pc, "camera", "bildschirmfoto aufnahme bild aufnehmen print screen snip picture capture"),
  deck("captureClip", boards.pc, "timer", "clip video aufnahme rückblick highlight letzte 30 sekunden replay record instant capture"),
  { ...deck("dnd", boards.deck, "bellOff", "ruhe meldungen aus do not disturb quiet"), twin: "switch:dnd" },
  { ...deck("sleepTimer", boards.deck, "timer", "einschlafen schlafen dreißig 30 minuten an aus sleep minutes"), ...called(t("Sleep-Timer"), "timer", "sleepTimer"), line: t("30 Minuten") },
  deck("oled", boards.deck, "monitor", "einbrennen schwarz bildschirm burn-in black screen"),
  deck("nextView", boards.deck, "eye", "wechseln umschalten next view switch"),
  deck("viewStandard", boards.deck, "dashboard", "startseite view home"),
  deck("viewGaming", boards.deck, "game", "spielen view games"),
  deck("viewMedia", boards.deck, "music", "musik view media"),
  deck("viewDiscord", boards.deck, "chat", "gespräch view"),
  deck("viewDevelopment", boards.deck, "code", "entwicklung view"),
  deck("viewStandby", boards.deck, "moon", "ruhe view"),
  { ...deck("toggleWindow", boards.deck, "app", "fenster verstecken zeigen einblenden hide show window"), ...called(t("EmberDeck ausblenden"), "app", "toggleWindow") },
  ...shortcuts.map(({ id, label, own, icon, sign }) => ({ ...(own ? { own } : {}), ...press(`shortcut:${id}`, boards.shortcuts, label, !icon && signIcon(sign) ? sign! : "app", "shortcut app programm starten öffnen program launch open", { kind: "shortcut", id }) })),
  // A thermostat takes a temperature, no on and off: it is a value to show, never a button.
  ...(home ? ha.map(({ id, name, domain }) => domain === "climate" ? { ...value(`ha:${id}`, "buttons", boards.home, name, Thermometer, "home assistant zuhause heizung thermostat temperatur heating climate", { kind: "ha", entity: id }) } : ({ sign: homeSigns[domain] ?? "home", ...toggle(`ha:${id}`, boards.home, name, signIcon(homeSigns[domain] ?? "home")!, `home assistant zuhause licht lampe schalter light switch ${domain}`, { kind: "ha", entity: id }, { kind: "ha", entity: id }),
    ...(domain === "scene" || domain === "script" ? { make: () => ({ type: "button" as const, label: name.slice(0, 60), sign: homeSigns[domain], action: { kind: "ha" as const, entity: id } }) } : {}) })) : []),
  { id: "url", area: "buttons", board: boards.more, name: t("Webseite öffnen"), icon: Globe, words: "internet internetseite link adresse browser video website page address", asks: "url",
    make: (url = "https://example.com") => ({ type: "button", label: siteName(url), sign: "globe", action: { kind: "url", url } }) },
  { id: "text", area: "buttons", board: boards.more, name: t("Eigener Text"), icon: Type, words: "schreiben notiz überschrift wort text write note heading", make: () => ({ type: "text", text: t("Dein Text") }) },
  { id: "image", area: "buttons", board: boards.more, name: t("Bild"), icon: Image, words: "foto logo grafik picture photo image", asks: "image", make: () => ({ type: "image", label: t("Bild") }) },
];
/** "Example" for https://www.example.com/start: what a button for a page is called at first. */
export function siteName(url: string): string {
  try { const host = new URL(url).hostname.replace(/^www\./, ""), name = host.split(".").at(-2) ?? host; return (name.charAt(0).toLocaleUpperCase() + name.slice(1)).slice(0, 60) || t("Webseite"); }
  catch { return t("Webseite"); }
}
/** What was typed as a web address the profile takes: "example.com" too. Null: none. */
export function webAddress(typed: string): string | null {
  const text = typed.trim(), full = /^https?:\/\//i.test(text) ? text : /^[a-z][a-z\d+.-]*:/i.test(text) && !/^[^/]*:\d/.test(text) ? "" : `https://${text}`;
  if (!text || /\s/.test(text) || full.length > 2000) return null;
  try { const { hostname } = new URL(full); return hostname.includes(".") || hostname === "localhost" ? full : null; } catch { return null; }
}

export const hasDiscord = ({ snapshot }: Shop) => !!snapshot.discord?.ready;
export const hasHome = ({ snapshot, ha }: Shop) => snapshot.haStatus === "Verbunden" && ha.length > 0;
export function thingsOf(shop: Shop): Thing[] {
  const talks = hasDiscord(shop);
  return [...measured(shop.snapshot), ...fixed(), ...(talks ? talk() : []), ...buttons(shop, talks, hasHome(shop))].filter((thing) => talks || !thing.id.startsWith("discord"));
}

/** What the shelf shows of things that do the same: the switch, which also tells how it stands, or for something that only acts
 * (a button, a tap, a long press) the button. */
export function onShelf(things: readonly Thing[], acts: boolean): Thing[] {
  const switches = new Set(things.flatMap(({ twin }) => twin ?? []));
  return things.filter(({ id, twin, own }) => !own && (acts ? !switches.has(id) : !twin));
}

/* ---------- boards and search ---------- */
export interface Board { title: string; things: Thing[] }
export const boardsOf = (things: readonly Thing[], area: AreaId): Board[] => Object.values(boards).flatMap((title) => {
  const own = things.filter((thing) => thing.area === area && thing.board === title);
  return own.length ? [{ title: title === boards.switches ? tIn("shelf", "Schalter") : t(title), things: own }] : [];
});
export const sensorsBoard = () => t(boards.sensors);

/** At most one letter wrong, too many or missing. */
function nearly(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x: string, skip: number) => x.slice(i + skip);
  return rest(a, 1) === rest(b, 1) || rest(a, 1) === rest(b, 0) || rest(a, 0) === rest(b, 1);
}
/** Every word of the query begins a word of the thing, best first. Only when nothing does, one wrong letter is forgiven, never
 * the first one. */
export function findThings<T extends Pick<Thing, "name" | "words" | "line" | "also" | "meant" | "later">>(things: readonly T[], query: string): T[] {
  const terms = fold(query).split(" ").filter(Boolean);
  if (!terms.length) return [];
  const rank = (hit: (term: string, word: string) => boolean) => things.map((thing, at) => {
    const name = fold(thing.name), own = fold(`${thing.name} ${thing.also ?? ""}`).split(" "), meant = fold(thing.meant ?? "").split(" "), more = fold(`${thing.words} ${thing.line ?? ""}`).split(" ");
    const each = terms.map((term) => (meant.includes(term) ? 5 : own.some((word) => word === term) ? 4 : own.some((word) => hit(term, word)) ? 3 : more.some((word) => word === term) ? 2 : more.some((word) => hit(term, word)) ? 1 : 0));
    return { thing, at, fits: Math.min(...each) > 0, score: each.reduce((a: number, b) => a + b, 0) - (thing.later ?? 0) * terms.length + (name.startsWith(terms[0]) ? .1 : 0) };
  }).filter(({ fits }) => fits).sort((a, b) => b.score - a.score || a.at - b.at).map(({ thing }) => thing);
  const begins = rank((term, word) => word.startsWith(term));
  return begins.length ? begins : rank((term, word) => term.length > 4 && word[0] === term[0] && (nearly(term, word) || nearly(term, word.slice(0, term.length)) || nearly(term, word.slice(0, term.length + 1))));
}
