// Optional online services in "Einstellungen → Integrationen": GitHub, market data, Steam friends, Spotify and Discord
// text channels. Keys and tokens go only into the Windows credential store (host); the dashboard never gets them back.
import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy, ExternalLink, GitBranch, LoaderCircle, LogIn, MessageSquareText, Music2, Settings2, ShieldCheck, TrendingUp, Trash2, TriangleAlert, Users } from "lucide-react";
import { useDeckActions, useProfile } from "./DeckContext";
import { ConnectedBanner, SavedSecret, SecretField, ServiceState } from "./ServiceStatus";
import { Toggle } from "./dialogs";
import { ConfirmDialog } from "./ConfirmDialog";
import { openSettingsTab } from "./IntegrationGuide";
import { setSpotifyStatus } from "./Spotify";
import { useOpenLink } from "./InfoWidgets";
import { locale, t } from "./i18n";
import { keyCheckMessage, type KeyCheck } from "./keyCheck";
import type { CommandArgs, IntegrationService } from "./commands";

/** What the host named as the cause of a failed Spotify connection (SpotifyProblemKind in camelCase). */
export type SpotifyProblemName = "clientIdFormat" | "redirectUri" | "clientUnknown" | "notAllowedUser" | "ownerNoPremium" | "denied" | "timeout" | "portBusy" | "rateLimited" | "unknown";

export type Integrations = {
  github: { authenticated: boolean; login?: string | null; limit?: number | null; remaining?: number | null; reset?: number | null };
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
function publish(value: Integrations) { cached = value; listeners.forEach((l) => l(value)); setSpotifyStatus(value.spotify); }
export function useIntegrations() {
  const { run } = useDeckActions();
  const [value, setValue] = useState<Integrations | null>(cached);
  useEffect(() => {
    listeners.add(setValue);
    void run("integrations.status").then((r) => { if (r) publish(r); });
    return () => { listeners.delete(setValue); };
  }, [run]);
  return value;
}

/** One line at the top of a widget's settings: is the service set up, with a way to the integration settings. */
export function IntegrationStatusLine({ topic }: { topic: "github" | "markets" | "steam" }) {
  const status = useIntegrations();
  if (!status) return null;
  const text = topic === "github" ? (status.github.authenticated ? t("GitHub-Token hinterlegt{login}.", { login: status.github.login ? ` (${status.github.login})` : "" }) : t("Ohne Anmeldung: öffentliche Repositories, 60 Abfragen pro Stunde."))
    : topic === "markets" ? [status.markets.coingecko ? t("CoinGecko-Schlüssel hinterlegt") : t("Krypto ohne Schlüssel (selten aktualisiert)"), status.markets.twelvedata ? t("Twelve Data hinterlegt") : t("Aktien brauchen einen Twelve-Data-Schlüssel")].join(" · ")
    : status.steam.key ? t("Steam-Schlüssel hinterlegt.") : t("Steam-Web-API-Schlüssel fehlt.");
  return <p className="integration-line"><span>{text}</span><button className="text-button" onClick={() => openSettingsTab("integrations")}><Settings2 size={15} />{t("Integrationen")}</button></p>;
}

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

/** Cause and checklist for a Spotify connection that does not work (the host names the cause; see SpotifyProblem.cs). */
function SpotifyHelp({ spotify, busy, onCheck, onCopy }: { spotify: SpotifyStatus; busy: boolean; onCheck: () => void; onCopy: () => void }) {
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

function Card({ icon, title, state, ok = false, children }: { icon: ReactNode; title: string; state: string; ok?: boolean; children: ReactNode }) {
  return <section className={`service-card ${ok ? "connected" : ""}`}>
    <header><span className="service-icon">{icon}</span><span><strong>{title}</strong><ServiceState ok={ok}>{state}</ServiceState></span></header>
    {children}
  </section>;
}
function KeyField({ label, saved, placeholder, onSave, onRemove, busy, type = "password" }: {
  label: string; saved: boolean; placeholder?: string; onSave: (value: string) => void; onRemove?: () => void; busy: boolean; type?: string;
}) {
  return <SecretField label={label} saved={saved} placeholder={placeholder} onSave={onSave} onRemove={onRemove} busy={busy} type={type} />;
}

export function OnlineServices() {
  const { run, toast, update } = useDeckActions();
  const profile = useProfile();
  const status = useIntegrations();
  const open = useOpenLink();
  const [busy, setBusy] = useState("");
  const set = async (service: IntegrationService, args: Omit<CommandArgs<"integrations.set">, "service">, done: string | ((result: Integrations) => string)) => {
    setBusy(service);
    try { const r = await run("integrations.set", { service, ...args }); if (r) { publish(r); toast(typeof done === "string" ? done : done(r)); } }
    finally { setBusy(""); }
  };
  const [steamId, setSteamId] = useState("");
  const [clientId, setClientId] = useState("");
  const [editClientId, setEditClientId] = useState(false);
  const [askSpotify, setAskSpotify] = useState(false);
  const [spotifyFailed, setSpotifyFailed] = useState(false);
  // While the browser waits for the sign-in, the host's status says when the answer takes long ("waiting").
  useEffect(() => {
    if (busy !== "spotify") return;
    const timer = setInterval(() => void run("integrations.status", {}, { quiet: true }).then((r) => { if (r) publish(r); }), 5000);
    return () => clearInterval(timer);
  }, [busy, run]);
  if (!status) return <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Wird geladen …")}</p>;
  const copySpotifyUri = async () => {
    try { await navigator.clipboard.writeText(status.spotify.redirectUri); toast(t("Weiterleitungs-URI kopiert.")); }
    catch { toast(t("Kopieren ging nicht. Die Adresse steht in der Liste und lässt sich markieren.")); }
  };
  // "Spotify-Einstellungen prüfen": the host checks in the background; the answer comes with the status.
  const checkSpotify = async () => {
    setBusy("spotify-check");
    try {
      let r = await run("integrations.set", { service: "spotify", check: true });
      for (let i = 0; r?.spotify.checking && i < 24; i++) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        r = (await run("integrations.status", {}, { quiet: true })) ?? r;
      }
      if (r) publish(r);
    } finally { setBusy(""); }
  };
  const helpShown = !!status.spotify.clientId && !!(status.spotify.problem || status.spotify.waiting || status.spotify.checked || spotifyFailed);
  const reset = status.github.reset ? new Date(status.github.reset * 1000).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) : "";
  return <div className="online-services">
    <h3>{t("Online-Dienste (optional)")}</h3>
    <p className="muted">{t("Alles hier ist freiwillig. Ohne Einrichtung arbeitet EmberDeck wie gewohnt; ein fehlender Dienst betrifft nur sein eigenes Widget.")}</p>

    <Card icon={<GitBranch size={20} />} title="GitHub" ok={status.github.authenticated} state={status.github.authenticated ? t("Verbunden mit Token{login}", { login: status.github.login ? ` · ${status.github.login}` : "" }) : t("Ohne Anmeldung")}>
      <p className="muted">{t("Öffentliche Repositories gehen ohne Anmeldung (60 Abfragen pro Stunde). Ein eigenes Token erlaubt 5.000, private Repositories und direktes Anlegen von Issues.")}</p>
      <ol className="steps">
        <li>{t("Auf GitHub ein „Fine-grained token“ erstellen.")}</li>
        <li>{t("Repository-Zugriff wählen; für Issues „Issues: Read and write“, sonst reicht nur Lesen.")}</li>
        <li>{t("Token hier einfügen. Es bleibt in der Windows-Anmeldeinformationsverwaltung.")}</li>
      </ol>
      <button className="text-button" onClick={() => open("https://github.com/settings/personal-access-tokens/new")}><ExternalLink size={15} />{t("Token auf GitHub erstellen")}</button>
      <KeyField label={t("GitHub-Token")} saved={status.github.authenticated} busy={busy === "github"} onSave={(key) => void set("github", { key }, t("GitHub-Token gespeichert."))} onRemove={() => void set("github", { remove: true }, t("GitHub-Token entfernt."))} />
      {status.github.limit != null && <small className="muted">{t("Noch {remaining} von {limit} Abfragen, neu ab {time}.", { remaining: status.github.remaining ?? "?", limit: status.github.limit, time: reset })}</small>}
    </Card>

    <Card icon={<TrendingUp size={20} />} title={t("Kurse")} ok={status.markets.coingecko || status.markets.twelvedata} state={[status.markets.coingecko ? "CoinGecko ✓" : "CoinGecko", status.markets.twelvedata ? "Twelve Data ✓" : "Twelve Data"].join(" · ")}>
      <p className="muted">{t("Kryptowährungen kommen von CoinGecko: ohne Schlüssel höchstens alle 15 Minuten, mit kostenlosem Demo-Schlüssel alle 5 Minuten. Aktien, ETFs und Indizes kommen von Twelve Data und brauchen einen kostenlosen Schlüssel (persönliche Nutzung, im kostenlosen Plan vor allem US-Börsen). Nur zum Beobachten, keine Anlageberatung.")}</p>
      <button className="text-button" onClick={() => open("https://www.coingecko.com/en/api/pricing")}><ExternalLink size={15} />{t("CoinGecko-Demo-Schlüssel")}</button>
      <KeyField label={t("CoinGecko-Schlüssel (optional)")} saved={status.markets.coingecko} busy={busy === "coingecko"} onSave={(key) => void set("coingecko", { key }, (r) => keyCheckMessage("coingecko", r.check))} onRemove={() => void set("coingecko", { remove: true }, t("CoinGecko-Schlüssel entfernt."))} />
      <button className="text-button" onClick={() => open("https://twelvedata.com/register")}><ExternalLink size={15} />{t("Twelve-Data-Schlüssel")}</button>
      <KeyField label={t("Twelve-Data-Schlüssel")} saved={status.markets.twelvedata} busy={busy === "twelvedata"} onSave={(key) => void set("twelvedata", { key }, (r) => keyCheckMessage("twelvedata", r.check))} onRemove={() => void set("twelvedata", { remove: true }, t("Twelve-Data-Schlüssel entfernt."))} />
    </Card>

    <Card icon={<Users size={20} />} title={t("Steam-Freunde")} ok={status.steam.key} state={status.steam.key ? t("Eingerichtet") : t("Nicht eingerichtet")}>
      <ol className="steps">
        <li>{t("Bei Steam einen Web-API-Schlüssel anlegen (als Domain genügt z. B. „localhost“).")}</li>
        <li>{t("In Steam unter Profil → Privatsphäre die Freundesliste auf „Öffentlich“ stellen.")}</li>
        <li>{t("Schlüssel hier einfügen. Die SteamID liest EmberDeck aus dem Steam-Client auf diesem PC.")}</li>
      </ol>
      <button className="text-button" onClick={() => open("https://steamcommunity.com/dev/apikey")}><ExternalLink size={15} />{t("Steam-Web-API-Schlüssel")}</button>
      <p className="muted">{status.steam.steamId ? t("SteamID: {id}{source}", { id: status.steam.steamId, source: status.steam.detected === status.steam.steamId ? t(" (vom Steam-Client)") : "" }) : t("Keine SteamID gefunden. Steam einmal starten oder unten eintragen.")}</p>
      <label className="field">{t("SteamID64 (optional)")}<input inputMode="numeric" value={steamId} maxLength={17} placeholder="7656119…" onChange={(e) => setSteamId(e.target.value.replace(/\D/g, ""))} /></label>
      {steamId && <button className="secondary-button" disabled={busy === "steam"} onClick={() => void set("steam", { steamId }, t("SteamID gespeichert."))}>{t("SteamID speichern")}</button>}
      <KeyField label={t("Steam-Web-API-Schlüssel")} saved={status.steam.key} busy={busy === "steam"} onSave={(key) => void set("steam", { key }, t("Steam-Schlüssel gespeichert."))} onRemove={() => void set("steam", { remove: true }, t("Steam-Zugang entfernt."))} />
    </Card>

    <Card icon={<Music2 size={20} />} title="Spotify" ok={status.spotify.connected} state={status.spotify.connected ? t("Verbunden{user}", { user: status.spotify.user ? ` · ${status.spotify.user}` : "" }) : status.spotify.clientId ? t("App eingetragen, nicht verbunden") : t("Nicht eingerichtet")}>
      {status.spotify.connected && <ConnectedBanner title={t("Spotify ist verbunden")}
        detail={[status.spotify.user, status.spotify.premium === false ? t("ohne Premium: nur lesen") : null].filter(Boolean).join(" · ") || undefined} />}
      <p className="muted">{t("Erweitert die Medienansicht um Warteschlange, Playlists, Lieblingssongs und Geräte. Die Windows-Mediensteuerung funktioniert auch ohne. Spotify verlangt dafür eine eigene App und für die App Spotify Premium; höchstens 5 Personen können eine solche App nutzen.")}</p>
      {helpShown &&
        <SpotifyHelp spotify={status.spotify} busy={!!busy} onCheck={() => void checkSpotify()} onCopy={() => void copySpotifyUri()} />}
      {!status.spotify.connected && <>
        <ol className="steps">
          <li>{t("Im Spotify-Entwicklerbereich eine App erstellen (Web API).")}</li>
          <li>{t("Als Redirect URI genau diese Adresse eintragen:")} <code>{status.spotify.redirectUri}</code></li>
          <li>{t("Die Client-ID der App hier eintragen und verbinden. Ein Client Secret ist nicht nötig.")}</li>
        </ol>
        <button className="text-button" onClick={() => open("https://developer.spotify.com/dashboard")}><ExternalLink size={15} />{t("Spotify-Entwicklerbereich")}</button>
        {!helpShown && <button className="text-button" onClick={() => void copySpotifyUri()}><Copy size={15} />{t("Weiterleitungs-URI kopieren")}</button>}
      </>}
      {status.spotify.clientId && !editClientId
        ? <SavedSecret label={t("Spotify-App eingetragen")} detail={t("Client-ID …{end}", { end: status.spotify.clientId.slice(-4) })} busy={!!busy}
          onReplace={() => { setClientId(""); setEditClientId(true); }} replaceLabel={t("Ändern")} />
        : <label className="field">{t("Client-ID")}<input autoComplete="off" spellCheck={false} value={clientId} maxLength={32} placeholder={t("32 Zeichen aus dem Spotify-Entwicklerbereich")} onChange={(e) => setClientId(e.target.value.trim())} /></label>}
      <div className="button-row">
        {clientId && <button className="secondary-button" disabled={!!busy} onClick={() => { void set("spotify", { clientId }, t("Client-ID gespeichert.")); setClientId(""); setEditClientId(false); }}><Check size={16} />{t("Client-ID speichern")}</button>}
        {editClientId && <button className="secondary-button" disabled={!!busy} onClick={() => { setClientId(""); setEditClientId(false); }}>{t("Abbrechen")}</button>}
        {status.spotify.clientId && <button className="primary-button" disabled={!!busy} onClick={async () => {
          setBusy("spotify"); setSpotifyFailed(false);
          toast(t("Spotify öffnet sich im Browser. Dort zustimmen; danach verbindet sich EmberDeck."));
          try {
            if (await run("spotify.signIn")) { const r = await run("integrations.status"); if (r) publish(r); toast(t("Spotify verbunden.")); }
            else { setSpotifyFailed(true); const r = await run("integrations.status", {}, { quiet: true }); if (r) publish(r); } // the host names the cause in the status
          }
          finally { setBusy(""); }
        }}>{busy === "spotify" ? <LoaderCircle className="spin" size={16} /> : <LogIn size={16} />}{status.spotify.connected ? t("Neu verbinden") : t("Mit Spotify verbinden")}</button>}
        {(status.spotify.connected || status.spotify.clientId) && <button className="secondary-button" disabled={!!busy} onClick={() => setAskSpotify(true)}><Trash2 size={16} />{t("Trennen und löschen")}</button>}
      </div>
      {askSpotify && <ConfirmDialog title={t("Spotify trennen und Zugang löschen?")} label={t("Trennen und löschen")}
        detail={t("Anmeldung und Client-ID werden von diesem PC gelöscht. Zum erneuten Verbinden meldest du dich wieder an.")}
        onCancel={() => setAskSpotify(false)} onConfirm={() => { setAskSpotify(false); void set("spotify", { remove: true, all: true }, t("Spotify getrennt und Zugang gelöscht.")); }} />}
    </Card>

    <Card icon={<MessageSquareText size={20} />} title={t("Discord-Textkanäle")} ok={!!profile.settings.discordText} state={profile.settings.discordText ? t("An") : t("Aus")}>
      <p className="muted">{t("Zeigt Textkanäle, neue Nachrichten und Erwähnungen über die lokale Discord-Schnittstelle der eigenen Discord-Anwendung. Schreiben geht nur in Discord selbst: EmberDeck öffnet dafür den Kanal. Discord erlaubt das Mitlesen nur Anwendungen, bei denen du Tester bist; lehnt Discord ab, steht das im Discord-Widget.")}</p>
      <Toggle label={t("Textkanäle in EmberDeck zeigen")} checked={profile.settings.discordText ?? false}
        onChange={(on) => update((p) => { if (on) p.settings.discordText = true; else delete p.settings.discordText; })} />
    </Card>
  </div>;
}
