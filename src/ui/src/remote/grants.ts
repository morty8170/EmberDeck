// What the PC granted this phone or tablet, and for everything it refuses the way to the switch on the PC (ruling R43):
// "Für dieses Gerät nicht freigegeben – am PC unter Geräte & Layouts → <Gerät> → <Abschnitt> freigeben." One place for
// the widget placeholders (RemoteWidgets.tsx), the refused tiles (widgets/deviceStart.ts), the message after a refused
// command (DeckContext.tsx) and the device sheet (DeviceSheet.tsx), and the switches' words of the rights model for the
// device centre and the settings (devices/RightsPart.tsx). Since the rights model (Android app plan, E10) every widget
// works on a device behind its own switch or data area; only a part that belongs to managing EmberDeck stays on the PC
// and says so briefly. The device knows its rights from the PC's ready frame (the preview from its `{t:"scopes"}` frame,
// remoteLink.ts); the host's refusal itself only says "nicht freigegeben" (it knows the device's name, the device does
// too).
import type { RemoteTierName } from "../commands";
import { msg, t } from "../i18n";
import type { Widget } from "../types";
import type { Refusal } from "../widgetContext";
import type { LinkState } from "./remoteLink";
import { remoteGranted, remoteKinds, rightFor, supportOf, widgetAvailability, type DeviceGrants, type DeviceRight } from "./remoteSupport";
import { scopeNames, type Scope } from "./scopes";

/** A switch of "Was darf dieses Gerät?" (rights model of the Android app plan): "Bedienen" (the tier "control"),
 * "Home-Assistant-Skripte und Szenen", and each right of the device (the tier "launch" and the rights of their own). */
export type RightKey = "control" | "haScripts" | DeviceRight;

/** The switches in the order of the rights model – the pairing dialog (RemotePairPrompt.cs), the device centre, the
 * settings, the installer and the setup use these words in this order. */
export const rightOrder: readonly RightKey[] = ["control", "haScripts", "launch", "pcActions", "pcControl", "discordControl", "agentApprovals"];

/** The switches' names (the way to a refused right names them, R43). */
export const rightLabels: Record<RightKey, string> = {
  control: msg("Bedienen"), haScripts: msg("Home-Assistant-Skripte und Szenen"), launch: msg("Programme und Shortcuts starten"),
  pcActions: msg("PC-Aktionen"), pcControl: msg("PC-Steuerung"), discordControl: msg("Discord bedienen"), agentApprovals: msg("KI-Freigaben"),
};

/** What each switch covers (the same lines as the pairing dialog). */
export const rightDetails: Record<RightKey, string> = {
  control: msg("Musik, Lautstärke, Audiogerät, Sleep-Timer, Smart Home"),
  haScripts: msg("Skripte und Szenen aus den Smart-Home-Kacheln"),
  launch: msg("Alle Shortcut-Arten, eigene Widgets, Spiele, Musik-Apps, Steam"),
  pcActions: msg("Sperren, Bildschirme aus, Energie sparen, Ruhezustand, Abmelden, Neustart, Herunterfahren"),
  pcControl: msg("Helligkeit, „Nicht stören“, Energiesparplan, OLED-Schutz, Küchentimer, Fensterwechsler"),
  discordControl: msg("Mikrofon, Ton, Kanal beitreten oder verlassen"),
  agentApprovals: msg("Anfragen von Claude Code und Codex annehmen oder ablehnen"),
};

/** A short note beside a switch (secondary text): "KI-Freigaben" sends what the requests contain over the network. */
export const rightHints: Partial<Record<RightKey, string>> = {
  agentApprovals: msg("Im WLAN gehen Befehle und Pfade der Anfragen unverschlüsselt übers Netz – nur im eigenen Heimnetz, am sichersten per USB-Kabel mit der EmberDeck-App."),
};

/** The tiers as a device's sheet names them (the switches' words: "Programme und Shortcuts starten" is the tier
 * "launch"). */
export const tierLabels: Record<RemoteTierName, string> = { view: msg("Nur ansehen"), control: rightLabels.control, launch: rightLabels.launch };

/** The data areas as the device centre names them, in its order. */
export const scopeLabels: Record<Scope, string> = {
  system: msg("System"), media: msg("Medien"), weather: msg("Wetter"), games: msg("Spiele"), homeAssistant: msg("Smart Home"),
  agents: msg("KI-Agenten"), calendar: msg("Kalender"), notes: msg("Notizen"), photos: msg("Fotos"), notifications: msg("Mitteilungen"),
  discordVoice: msg("Discord-Sprachkanal"), friends: msg("Steam-Freunde"), windows: msg("Fenster"),
};

/** The grants of their own in the device centre's "Rechte" (each needs the tier "Bedienen"). */
export const grantLabels = {
  haScripts: rightLabels.haScripts, pcActions: rightLabels.pcActions, pcControl: rightLabels.pcControl, discordControl: rightLabels.discordControl,
  agentApprovals: rightLabels.agentApprovals,
} as const;

/** The host's commands of the tiers "Bedienen" and "Programme starten" (RemoteCommands.cs; remoteContract.test.ts
 * compares both lists with it): a refused one names the right it needs. */
export const controlCommands: ReadonlySet<string> = new Set([
  "media.control", "media.source", "spotify.act", "audio.set", "audio.default", "ha.toggle", "ha.call",
  "sleep.start", "sleep.pause", "sleep.resume", "sleep.extend", "sleep.cancel", "power.action",
  // The speed test of the hardware card's network view (widgets/hardware/SpeedTest.tsx).
  "speedtest.start", "speedtest.cancel",
]);
export const launchCommands: ReadonlySet<string> = new Set(["shortcut.start", "custom.run", "games.launch", "media.launch", "media.resume", "steam.open"]);

/** Why a widget shows a calm surface instead of itself (German, a msg() key): a part of a live widget the host keeps on
 * the PC ("Nur am PC möglich." for its data: what belongs to managing EmberDeck), or an unknown kind. Since the rights
 * model every dashboard widget works on a device behind its own right or data area (E10) – a kind that needs a right
 * shows the way to it – so this short line is the only reason left. */
export const pcOnlyReason = msg("Dieser Teil bleibt am PC.");

/** Where on the PC a refused right is switched on: the device centre's section ("Rechte" or "Datenbereiche"), with the
 * switches in it (German, as msg() keys); "both" when it cannot be told apart. `then`: a second switch that is off as well
 * (a widget missing its data area and its right: both named, review M-5). */
export interface GrantWay { section: "rights" | "scopes" | "both"; items: readonly string[]; then?: GrantWay }

const canControl = (state: LinkState | null) => state?.tier === "control" || state?.tier === "launch";
/** The tier "Programme und Shortcuts starten": shortcut and game tiles start (over USB and Wi-Fi, R44). */
export const launchGranted = (state: LinkState | null) => state?.tier === "launch";
/** "PC-Aktionen" with at least "Bedienen" (R42). */
export const pcActionsGranted = (state: LinkState | null) => state?.pcActions === true && canControl(state);

/** Every right the device holds, as its ready frame named them: the tier "launch", and each right of its own only from
 * "Bedienen" on (the host never lets "Nur ansehen" use one). */
export function deviceGrants(state: LinkState | null): Required<DeviceGrants> {
  const control = canControl(state);
  return {
    launch: launchGranted(state), pcActions: control && state?.pcActions === true, pcControl: control && state?.pcControl === true,
    discordControl: control && state?.discordControl === true, agentApprovals: control && state?.agentApprovals === true,
  };
}

/** The way to the switch of <right>: "Rechte → <switch>", with "Bedienen" in front while the device only views (a right
 * of its own needs it; "Programme und Shortcuts starten" brings it by itself). */
export const rightWay = (state: LinkState | null, right: RightKey): GrantWay =>
  ({ section: "rights", items: right === "control" || right === "launch" || canControl(state) ? [rightLabels[right]] : [rightLabels.control, rightLabels[right]] });

/** The way for a widget the device shows as not shared: its data areas that are off, the right that makes it live, or
 * both when both are off (otherwise the widget would still refuse after the first switch). */
export function widgetWay(widget: Widget, state: LinkState | null): GrantWay {
  const everything: DeviceGrants = { launch: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true };
  const entry = supportOf(widget, everything);
  const missing = entry.support === "live" ? entry.scopes.filter((scope) => !(state?.scopes ?? []).includes(scope)) : [];
  const right = rightFor(widget);
  if (missing.length) {
    const scopes: GrantWay = { section: "scopes", items: missing.map((scope) => scopeLabels[scope]) };
    return right && !deviceGrants(state)[right] ? { ...scopes, then: rightWay(state, right) } : scopes;
  }
  return right ? rightWay(state, right) : { section: "both", items: [] };
}

/** A right of its own (beyond "PC-Aktionen") whose device entries send <method> (remoteGranted: "PC-Steuerung",
 * "Discord bedienen", "KI-Freigaben"), or null. */
function commandRight(method: string): DeviceRight | null {
  // A command that a base entry also sends, or one of the tiers' (the PC controls' volume tile: "audio.set"), belongs to
  // the tier, not to the right whose entry repeats it (integration of lanes L5a and L8a).
  if (controlCommands.has(method) || launchCommands.has(method)) return null;
  if (remoteKinds().some(([, entry]) => entry.support === "live" && entry.commands.includes(method as never))) return null;
  for (const right of ["pcControl", "discordControl", "agentApprovals"] as const)
    if (Object.values(remoteGranted[right]).some((entry) => entry?.commands.includes(method as never))) return right;
  return null;
}

/** The data areas the device's live widgets need for a command (each command belongs to widgets of one area). */
function commandScopes(method: string): Scope[] {
  const needed = new Set<Scope>();
  for (const [, entry] of remoteKinds(true)) if (entry.support === "live" && entry.commands.includes(method as never)) entry.scopes.forEach((s) => needed.add(s));
  return scopeNames.filter((scope) => needed.has(scope));
}

/** The way for a command the host refused with "Für dieses Gerät nicht freigegeben.". */
export function commandWay(method: string, state: LinkState | null): GrantWay {
  if (method === "power.action") return rightWay(state, "pcActions");
  const own = commandRight(method);
  if (own && !deviceGrants(state)[own]) return rightWay(state, own);
  if (launchCommands.has(method) && !launchGranted(state)) return rightWay(state, "launch");
  if (controlCommands.has(method) && !canControl(state)) return rightWay(state, "control");
  const missing = commandScopes(method).filter((scope) => !(state?.scopes ?? []).includes(scope));
  if (missing.length) return { section: "scopes", items: missing.map((scope) => scopeLabels[scope]) };
  if ((method === "ha.toggle" || method === "ha.call") && state?.haScripts !== true) return rightWay(state, "haScripts");
  return { section: "both", items: [] };
}

/** The device named in a sentence: "„iPhone“", or "dieses Gerät" while the name is not known (useLink.ts useDeviceName
 * gives the name on the phone page). */
export const deviceLabel = (name: string | null | undefined) => (name ? t("„{name}“", { name }) : t("dieses Gerät"));
const deviceText = (state: LinkState | null) => deviceLabel(state?.name);
const sectionText = (way: GrantWay): string => {
  const first = [
    way.section === "rights" ? t("Rechte") : way.section === "scopes" ? t("Datenbereiche") : t("Rechte bzw. Datenbereiche"),
    ...(way.items.length ? [way.items.map((item) => t(item)).join(", ")] : []),
  ].join(" → ");
  return way.then ? t("{first} und {second}", { first, second: sectionText(way.then) }) : first;
};

/** "Am PC unter Geräte & Layouts → „iPhone“ → Datenbereiche → Discord-Sprachkanal freigeben." */
export const wayText = (state: LinkState | null, way: GrantWay) =>
  t("Am PC unter Geräte & Layouts → {device} → {section} freigeben.", { device: deviceText(state), section: sectionText(way) });

/** The whole refusal in one sentence, for a message and a screen reader. */
export const refusedText = (state: LinkState | null, way: GrantWay) =>
  t("Für dieses Gerät nicht freigegeben – am PC unter Geräte & Layouts → {device} → {section} freigeben.", { device: deviceText(state), section: sectionText(way) });

/** Where the device's rights and data areas are changed, for its sheet. */
export const changeText = (state: LinkState | null) =>
  t("Ändern lässt sich das am PC unter Geräte & Layouts → {device} → Rechte bzw. Datenbereiche.", { device: deviceText(state) });

export type WidgetShown = { kind: "live" } | { kind: "pc-only"; reason: string } | { kind: "not-shared"; way: GrantWay };

/** What the device draws for a widget: itself, the reason it stays on the PC, or the way to the right it lacks. `refusal`:
 * the host refused the widget's data (widgetContext.ts). */
export function widgetShown(widget: Widget, state: LinkState | null, refusal: Refusal | null = null): WidgetShown {
  const shown = refusal ?? widgetAvailability(widget, state?.scopes ?? null, deviceGrants(state));
  if (shown === "live") return { kind: "live" };
  if (shown === "pc-only") return { kind: "pc-only", reason: t(pcOnlyReason) };
  return { kind: "not-shared", way: widgetWay(widget, state) };
}
