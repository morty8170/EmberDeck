// What the PC granted this phone or tablet, and for everything it refuses the way to the switch on the PC (ruling R43):
// "Für dieses Gerät nicht freigegeben – am PC unter Geräte & Layouts → <Gerät> → <Abschnitt> freigeben." One place for
// the widget placeholders (RemoteWidgets.tsx), the refused tiles (widgets/deviceStart.ts), the message after a refused
// command (DeckContext.tsx) and the device sheet (DeviceSheet.tsx). A widget that stays on the PC by design says briefly
// and honestly why instead of a bare "Auf dem PC verfügbar". The device knows its rights from the PC's ready frame (the
// preview from its `{t:"scopes"}` frame, remoteLink.ts); the host's refusal itself only says "nicht freigegeben" (it
// knows the device's name, the device does too).
import type { RemoteTierName } from "../commands";
import { msg, t } from "../i18n";
import type { Widget, WidgetKind } from "../types";
import type { Refusal } from "../widgetContext";
import type { LinkState } from "./remoteLink";
import { remoteKinds, rightFor, supportOf, widgetAvailability } from "./remoteSupport";
import { scopeNames, type Scope } from "./scopes";

/** The tiers as the device centre names them (DevicePanel.tsx; RemoteSettings.tsx keeps its own copy of the same words
 * so the settings do not load this file). */
export const tierLabels: Record<RemoteTierName, string> = { view: msg("Nur ansehen"), control: msg("Bedienen"), launch: msg("Programme starten") };

/** The data areas as the device centre names them, in its order. */
export const scopeLabels: Record<Scope, string> = {
  system: msg("System"), media: msg("Medien"), weather: msg("Wetter"), games: msg("Spiele"), homeAssistant: msg("Smart Home"),
  agents: msg("KI-Agenten"), calendar: msg("Kalender"), notes: msg("Notizen"), photos: msg("Fotos"), notifications: msg("Mitteilungen"),
  discordVoice: msg("Discord-Sprachkanal"), friends: msg("Steam-Freunde"), windows: msg("Fenster"),
};

/** The grants of their own in the device centre's "Rechte" (both need the tier "Bedienen"). */
export const grantLabels = { haScripts: msg("Home-Assistant-Skripte"), pcActions: msg("PC-Aktionen") } as const;
/** The right of the Discord buttons (rights model of the Android app plan; lane L8b names it for a refused button). */
const discordControlLabel = msg("Discord bedienen");

/** The host's commands of the tiers "Bedienen" and "Programme starten" (RemoteCommands.cs; remoteContract.test.ts
 * compares both lists with it): a refused one names the right it needs. */
export const controlCommands: ReadonlySet<string> = new Set([
  "media.control", "media.source", "spotify.act", "audio.set", "audio.default", "ha.toggle", "ha.call",
  "sleep.start", "sleep.pause", "sleep.resume", "sleep.extend", "sleep.cancel", "power.action",
]);
export const launchCommands: ReadonlySet<string> = new Set(["shortcut.start", "custom.run", "games.launch", "media.launch", "media.resume", "steam.open"]);

/** Why a kind is never live on a phone or tablet, briefly and honestly (the coordinator's finding on the iPhone: a bare
 * "Auf dem PC verfügbar" said neither why nor whether it could be changed). Kinds a right makes live (shortcuts, PC
 * actions) are not here: they name the way instead. */
export const pcOnlyReasons: Partial<Record<WidgetKind, string>> = {
  timer: msg("Der Küchentimer läuft und klingelt am PC."),
  windows: msg("Der Fensterwechsler holt Fenster am PC nach vorne."),
  controls: msg("Helligkeit, OLED-Schutz und „Nicht stören“ gehören zum PC."),
  oled: msg("Der OLED-Schutz schaltet nur Monitore des PCs schwarz."),
  dnd: msg("„Nicht stören“ gilt für die Mitteilungen am PC."),
  powerplan: msg("Den Energiesparplan wechselst du am PC."),
  limits: msg("Die Nutzungslimits deiner KI-Konten bleiben aus Datenschutzgründen am PC."),
  notifications: msg("Mitteilungen bleiben in dieser Version am PC, weil sie Persönliches enthalten können."),
  friends: msg("Steam-Freunde bleiben aus Datenschutzgründen am PC."),
};
/** A part of a live widget the host keeps on the PC ("Nur am PC möglich." for its data), or an unknown kind. */
const pcOnlyPart = msg("Dieser Teil bleibt am PC.");

/** Where on the PC a refused right is switched on: the device centre's section ("Rechte" or "Datenbereiche"), with the
 * switches in it (German, as msg() keys); "both" when it cannot be told apart. */
export interface GrantWay { section: "rights" | "scopes" | "both"; items: readonly string[] }

const canControl = (state: LinkState | null) => state?.tier === "control" || state?.tier === "launch";
/** The tier "Programme starten": shortcut and game tiles start (over USB and Wi-Fi, R44). */
export const launchGranted = (state: LinkState | null) => state?.tier === "launch";
/** "PC-Aktionen" with at least "Bedienen" (R42). */
export const pcActionsGranted = (state: LinkState | null) => state?.pcActions === true && canControl(state);

const rightsWay = (state: LinkState | null, right: string): GrantWay =>
  ({ section: "rights", items: right === tierLabels.launch || canControl(state) ? [right] : [tierLabels.control, right] });

/** The way for a widget the device shows as not shared: its data areas that are off, or the right that makes it live. */
export function widgetWay(widget: Widget, state: LinkState | null): GrantWay {
  const entry = supportOf(widget, true, true);
  const missing = entry.support === "live" ? entry.scopes.filter((scope) => !(state?.scopes ?? []).includes(scope)) : [];
  if (missing.length) return { section: "scopes", items: missing.map((scope) => scopeLabels[scope]) };
  const right = rightFor(widget);
  if (right === "pcActions") return rightsWay(state, grantLabels.pcActions);
  if (right === "launch") return rightsWay(state, tierLabels.launch);
  return { section: "both", items: [] };
}

/** The data areas the device's live widgets need for a command (each command belongs to widgets of one area). */
function commandScopes(method: string): Scope[] {
  const needed = new Set<Scope>();
  for (const [, entry] of remoteKinds(true)) if (entry.support === "live" && entry.commands.includes(method as never)) entry.scopes.forEach((s) => needed.add(s));
  return scopeNames.filter((scope) => needed.has(scope));
}

/** The way for a command the host refused with "Für dieses Gerät nicht freigegeben.". */
export function commandWay(method: string, state: LinkState | null): GrantWay {
  if (method === "power.action") return rightsWay(state, grantLabels.pcActions);
  // The Discord buttons need the right of their own (lane L8b), then the voice channel's data area.
  if (method === "discord.action" && state?.discordControl !== true) return rightsWay(state, discordControlLabel);
  if (launchCommands.has(method) && !launchGranted(state)) return rightsWay(state, tierLabels.launch);
  if (controlCommands.has(method) && !canControl(state)) return { section: "rights", items: [tierLabels.control] };
  const missing = commandScopes(method).filter((scope) => !(state?.scopes ?? []).includes(scope));
  if (missing.length) return { section: "scopes", items: missing.map((scope) => scopeLabels[scope]) };
  if ((method === "ha.toggle" || method === "ha.call") && state?.haScripts !== true) return rightsWay(state, grantLabels.haScripts);
  return { section: "both", items: [] };
}

/** The device named in a sentence: "„iPhone“", or "dieses Gerät" while the name is not known (useLink.ts useDeviceName
 * gives the name on the phone page). */
export const deviceLabel = (name: string | null | undefined) => (name ? t("„{name}“", { name }) : t("dieses Gerät"));
const deviceText = (state: LinkState | null) => deviceLabel(state?.name);
const sectionText = (way: GrantWay) => [
  way.section === "rights" ? t("Rechte") : way.section === "scopes" ? t("Datenbereiche") : t("Rechte bzw. Datenbereiche"),
  ...(way.items.length ? [way.items.map((item) => t(item)).join(", ")] : []),
].join(" → ");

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
  const shown = refusal ?? widgetAvailability(widget, state?.scopes ?? null, launchGranted(state), pcActionsGranted(state));
  if (shown === "live") return { kind: "live" };
  if (shown === "pc-only") {
    const designed = supportOf(widget, launchGranted(state), pcActionsGranted(state)).support === "pc-only" ? pcOnlyReasons[widget.kind] : undefined;
    return { kind: "pc-only", reason: t(designed ?? pcOnlyPart) };
  }
  return { kind: "not-shared", way: widgetWay(widget, state) };
}
