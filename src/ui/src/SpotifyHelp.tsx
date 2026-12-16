// Cause and checklist for a Spotify connection that does not work ("Einstellungen → Integrationen → Spotify"). A lazy
// part (Integrations.tsx loads it when a failure shows): it is only needed after a failed connection, and its English
// (locales/en-spotify.ts) comes with it, so the start stays within its budget (bundleBudget.ts).
import type { ReactNode } from "react";
import { Copy, LoaderCircle, ShieldCheck, TriangleAlert } from "lucide-react";
import { t } from "./i18n";
import type { Integrations, SpotifyProblemName } from "./Integrations";
import "./locales/en-spotify";

type SpotifyStatus = Integrations["spotify"];
type CheckItem = "webApi" | "redirect" | "client" | "user" | "premium" | "oneApp";
/** The point of the checklist a cause belongs to (shown as the cause). */
const CAUSE_ITEM: Partial<Record<SpotifyProblemName, CheckItem>> = { redirectUri: "redirect", clientUnknown: "client", clientIdFormat: "client", notAllowedUser: "user", ownerNoPremium: "premium" };

/** One sentence for the cause; without a known one, what the browser page may say or the usual suspects. */
function spotifyCause(spotify: SpotifyStatus): string {
  switch (spotify.problem) {
    case "clientIdFormat": return t("Die Client-ID hat nicht 32 Zeichen (0–9, a–f). Bitte aus dem Spotify-Entwicklerbereich neu kopieren.");
    case "redirectUri": return t("Spotify kennt die Weiterleitungs-URI nicht („redirect_uri: Not matching configuration“). Sie muss in der Spotify-App mit dieser Client-ID genau so eingetragen sein.");
    case "clientUnknown": return t("Spotify kennt diese Client-ID nicht („INVALID_CLIENT: Invalid client“). Die Client-ID der App im Entwicklerbereich prüfen.");
    case "notAllowedUser": return t("Dieses Spotify-Konto ist für die App nicht freigegeben. Es muss in der App unter „User Management“ stehen; höchstens 5 Personen sind möglich.");
    case "ownerNoPremium": return t("Spotify lehnt die App ab, weil ihr Besitzer kein Premium hat. Das Premium-Konto muss dem gehören, der die App angelegt hat.");
    case "denied": return t("Die Anmeldung wurde in Spotify abgelehnt. Noch einmal verbinden und „Zustimmen“ wählen.");
    case "timeout": return t("Die Anmeldung wurde nicht rechtzeitig abgeschlossen. Zeigt der Browser einen Spotify-Fehler, steht die Ursache in der Liste unten.");
    case "portBusy": return t("Ein anderes Programm nutzt den Port 43819, auf dem Spotify EmberDeck antwortet. Das Programm beenden und noch einmal verbinden.");
    case "rateLimited": return t("Spotify bittet um eine Pause. Etwas warten und dann noch einmal versuchen.");
    default:
      return spotify.waiting
        ? t("Spotify hat noch nicht geantwortet. Zeigt der Browser „redirect_uri: Not matching configuration“ oder „INVALID_CLIENT: Invalid redirect URI“, fehlt die Weiterleitungs-URI (Punkt 2). Bei „INVALID_CLIENT: Invalid client“ stimmt die Client-ID nicht (Punkt 3).")
        : spotify.checked ? t("Von außen meldet Spotify keinen Fehler. Die Weiterleitungs-URI prüft Spotify erst nach der Anmeldung: die Liste unten abhaken, dann verbinden.")
          : t("Das Verbinden hat nicht geklappt. Meist liegt es an einem Punkt dieser Liste.");
  }
}

/** The host names the cause (SpotifyProblem.cs); the cause's point of the checklist is marked. */
export function SpotifyHelp({ spotify, busy, onCheck, onCopy }: { spotify: SpotifyStatus; busy: boolean; onCheck: () => void; onCopy: () => void }) {
  const cause = spotify.problem ? CAUSE_ITEM[spotify.problem] : undefined;
  const item = (id: CheckItem, children: ReactNode) => <li key={id}>{cause === id ? <strong>{t("Ursache:")} </strong> : null}{children}</li>;
  return <div className="info-box warn spotify-help" role="status">
    <TriangleAlert size={16} aria-hidden="true" />
    <div>
      <p>{spotifyCause(spotify)}</p>
      <ol className="steps">
        {item("webApi", t("Beim Anlegen der App ist „Web API“ angehakt."))}
        {item("redirect", <>{t("Die Weiterleitungs-URI ist genau diese Adresse, mit „Add“ übernommen und unten mit „Save“ gespeichert:")} <code>{spotify.redirectUri}</code></>)}
        {item("client", t("Es ist die Spotify-App, deren Client-ID in EmberDeck steht (sie beginnt mit {start}…).", { start: (spotify.clientId ?? "").slice(0, 4) }))}
        {item("user", t("Dein eigenes Konto steht in der App unter „User Management“."))}
        {item("premium", t("Der Besitzer der App hat Spotify Premium."))}
        {item("oneApp", t("Neue Entwicklerkonten dürfen nur eine App haben: überzählige Apps löschen."))}
      </ol>
      <div className="button-row">
        <button className="secondary-button" onClick={onCopy}><Copy size={16} />{t("Weiterleitungs-URI kopieren")}</button>
        <button className="secondary-button" disabled={busy} onClick={onCheck}>{spotify.checking ? <LoaderCircle className="spin" size={16} /> : <ShieldCheck size={16} />}{t("Spotify-Einstellungen prüfen")}</button>
      </div>
    </div>
  </div>;
}
