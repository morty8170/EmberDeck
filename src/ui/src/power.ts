import { labels, msg, t } from "./i18n";

/** PC actions the host can run (PowerService). Kept free of React so the profile validation can use it. */
export const powerActionIds = ["lock", "sleep", "displayoff", "hibernate", "logoff", "restart", "shutdown"] as const;
export type PowerAction = (typeof powerActionIds)[number];
export const isPowerAction = (v: unknown): v is PowerAction => typeof v === "string" && (powerActionIds as readonly string[]).includes(v);
/** Names of the actions in the interface language (widget builder, action labels). */
export const powerTitles: Record<PowerAction, string> = labels({ lock: msg("Sperren"), sleep: msg("Energiesparen"), displayoff: msg("Bildschirme aus"), hibernate: msg("Ruhezustand"), logoff: msg("Abmelden"), restart: msg("Neu starten"), shutdown: msg("Herunterfahren") });
/** Subtitle of the confirmation: locking keeps everything open, the others may lose unsaved work. "Bildschirme aus" only asks
 * where it is marked (a shortcut on a phone or tablet). */
export const powerSubtitle = (action: PowerAction) => action === "lock"
  ? t("Programme bleiben geöffnet; zum Entsperren brauchst du dein Windows-Passwort oder deine PIN.")
  : action === "displayoff" ? t("Bis zur nächsten Eingabe")
  : action === "sleep" || action === "hibernate"
    ? t("Laufende Downloads, Spiele und Anrufe werden unterbrochen.")
    : t("Nicht gespeicherte Arbeit in anderen Programmen kann verloren gehen.");
