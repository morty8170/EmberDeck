import { labels, msg } from "./i18n";

/** PC actions the host can run (PowerService). Kept free of React so the profile validation can use it. */
export const powerActionIds = ["lock", "sleep", "displayoff", "hibernate", "logoff", "restart", "shutdown"] as const;
export type PowerAction = (typeof powerActionIds)[number];
export const isPowerAction = (v: unknown): v is PowerAction => typeof v === "string" && (powerActionIds as readonly string[]).includes(v);
/** Names of the actions in the interface language (widget builder, action labels). */
export const powerTitles: Record<PowerAction, string> = labels({ lock: msg("Sperren"), sleep: msg("Energiesparen"), displayoff: msg("Bildschirme aus"), hibernate: msg("Ruhezustand"), logoff: msg("Abmelden"), restart: msg("Neu starten"), shutdown: msg("Herunterfahren") });
