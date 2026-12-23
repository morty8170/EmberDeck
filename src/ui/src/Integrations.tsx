// The state of the optional online services (GitHub, market data, Steam friends, Spotify, Discord text channels) for the
// widgets that need one. Their settings are in OnlineServices.tsx, which a phone never loads. Keys and tokens go only into
// the Windows credential store (host); the dashboard never gets them back.
import { useEffect, useState } from "react";
import { Settings2 } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { openSettingsTab } from "./IntegrationGuide";
import { setSpotifyStatus } from "./Spotify";
import { t } from "./i18n";
import type { KeyCheck } from "./keyCheck";

/** What the host named as the cause of a failed Spotify connection (SpotifyProblemKind in camelCase). */
export type SpotifyProblemName = "clientIdFormat" | "redirectUri" | "clientUnknown" | "notAllowedUser" | "ownerNoPremium" | "denied" | "timeout" | "portBusy" | "rateLimited" | "unknown";

export type Integrations = {
  github: { authenticated: boolean; /** GitHub refused the stored token (401). */ rejected?: boolean; login?: string | null; limit?: number | null; remaining?: number | null; reset?: number | null };
  markets: { coingecko: boolean; twelvedata: boolean };
  steam: { key: boolean; steamId?: string | null; detected?: string | null };
  spotify: {
    clientId?: string | null; connected: boolean; user?: string | null; premium?: boolean | null; redirectUri: string; signingIn: boolean;
    /** Cause of the last failure (SpotifyProblemKind, camelCase), the browser waiting for an answer, the settings check. */
    problem?: SpotifyProblemName | null; waiting?: boolean; checking?: boolean; checked?: boolean;
  };
  discordText: { enabled: boolean };
  /** Only in the answer to saving a market key: the key was checked with the provider (Twelve Data with today's usage). */
  check?: KeyCheck | null;
};
let cached: Integrations | null = null;
const listeners = new Set<(value: Integrations) => void>();
export function publishIntegrations(value: Integrations) { cached = value; listeners.forEach((l) => l(value)); setSpotifyStatus(value.spotify); }
export function useIntegrations() {
  const { run } = useDeckActions();
  const [value, setValue] = useState<Integrations | null>(cached);
  useEffect(() => {
    listeners.add(setValue);
    void run("integrations.status").then((r) => { if (r) publishIntegrations(r); });
    return () => { listeners.delete(setValue); };
  }, [run]);
  return value;
}

/** One line at the top of a widget's settings: is the service set up, with a way to the integration settings. */
export function IntegrationStatusLine({ topic }: { topic: "github" | "markets" | "steam" }) {
  const status = useIntegrations();
  if (!status) return null;
  const text = topic === "github" ? (status.github.rejected ? t("GitHub lehnt das Token ab (abgelaufen oder falsch).") : status.github.authenticated ? t("GitHub-Token hinterlegt{login}.", { login: status.github.login ? ` (${status.github.login})` : "" }) : t("Ohne Anmeldung: öffentliche Repositories, 60 Abfragen pro Stunde."))
    : topic === "markets" ? [status.markets.coingecko ? t("CoinGecko-Schlüssel hinterlegt") : t("Krypto ohne Schlüssel (selten aktualisiert)"), status.markets.twelvedata ? t("Twelve Data hinterlegt") : t("Aktien brauchen einen Twelve-Data-Schlüssel")].join(" · ")
    : status.steam.key ? t("Steam-Schlüssel hinterlegt.") : t("Steam-Web-API-Schlüssel fehlt.");
  return <p className="integration-line"><span>{text}</span><button className="text-button" onClick={() => openSettingsTab("integrations")}><Settings2 size={15} />{t("Integrationen")}</button></p>;
}
