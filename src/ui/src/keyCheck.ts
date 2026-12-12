// "Speichern und prüfen" for the market keys: the host checks a new CoinGecko or Twelve Data key with one free request
// and stores it only when the provider accepts it (a refusal arrives as an error). The answer carries the check result.
import { t } from "./i18n";

export type KeyCheck = { service: "coingecko" | "twelvedata"; used?: number | null; limit?: number | null };

/** The message after a market key was checked and stored; Twelve Data with the requests left for today. */
export function keyCheckMessage(service: "coingecko" | "twelvedata", check?: KeyCheck | null): string {
  if (service === "coingecko") return t("CoinGecko-Schlüssel geprüft und gespeichert.");
  return check?.used != null && check.limit != null
    ? t("Twelve-Data-Schlüssel geprüft und gespeichert. Heute noch {remaining} von {limit} Abfragen.", { remaining: Math.max(0, check.limit - check.used), limit: check.limit })
    : t("Twelve-Data-Schlüssel geprüft und gespeichert.");
}
