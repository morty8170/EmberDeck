// "Einstellungen → Integrationen": games and covers, the own Discord application, and the optional online services (GitHub,
// market data, Steam friends, Spotify, Discord text channels), each as a card with its state. Part of the settings window
// only, so it loads with it and never on a phone.
import "./locales/en-settings35";
import { Children, isValidElement, useEffect, useState, type ReactNode } from "react";
import { BookOpen, Check, ChevronDown, Copy, ExternalLink, Gamepad2, GitBranch, LoaderCircle, LogIn, MessageSquareText, Music2, Trash2, TrendingUp, Unplug, Users } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot, useSnapshotOf } from "./DeckContext";
import { DiscordLogo } from "./DeckIcons";
import { useDemand } from "./featureHooks";
import { GamesLibraryDialog } from "./GamesLibrary";
import { openGuidePage } from "./guidePages";
import { IntegrationGuide } from "./IntegrationGuide";
import { ConnectedBanner, SavedSecret, SecretField, ServiceState } from "./ServiceStatus";
import { Toggle } from "./dialogs";
import { DiscordApplicationFields } from "./dialogs/ConnectionSettings";
import { ConfirmDialog } from "./ConfirmDialog";
import { publishIntegrations as publish, useIntegrations, type Integrations } from "./Integrations";
import { spotifyRefused } from "./Spotify";
import { useOpenLink } from "./InfoWidgets";
import { msg, t } from "./i18n";
import "./locales/en-pc-windows";
import { keyCheckMessage } from "./keyCheck";
import { lazyPart } from "./lazyPart";
import type { CommandArgs, IntegrationService, SettingsRead } from "./commands";
import { timeOfDay } from "./calendarTime";

type IntegrationStatus = SettingsRead["integrations"];

// Only needed after a failed Spotify connection: loads then (with its English), so the start stays within its budget.
const SpotifyHelp = lazyPart(() => import("./SpotifyHelp").then((m) => m.SpotifyHelp));

export function IntegrationCard({ icon, title, state, ok = false, failed = false, children }: { icon: ReactNode; title: string; state: string; ok?: boolean; failed?: boolean; children: ReactNode }) {
  return <details className="pref-service" data-state={failed ? "warn" : ok ? "ok" : "off"}>
    <summary>
      <span className="service-icon">{icon}</span>
      <span><strong>{title}</strong><ServiceState ok={ok} failed={failed}>{state}</ServiceState></span>
      <ChevronDown size={20} aria-hidden="true" />
    </summary>
    <div className="pref-service-inner">{children}</div>
  </details>;
}
function KeyField({ label, saved, placeholder, onSave, onRemove, busy, type = "password" }: {
  label: string; saved: boolean; placeholder?: string; onSave: (value: string) => void; onRemove?: () => void; busy: boolean; type?: string;
}) {
  return <SecretField label={label} saved={saved} placeholder={placeholder} onSave={onSave} onRemove={onRemove} busy={busy} type={type} />;
}

/** Sort the actual keyed cards, so tab order follows the visible order and open forms keep their contents. */
function ServiceList({ children }: { children: ReactNode }) {
  const connected = (node: ReactNode) => isValidElement<{ ok?: boolean; failed?: boolean }>(node) && !!node.props.ok && !node.props.failed;
  return Children.toArray(children).sort((a, b) => Number(connected(b)) - Number(connected(a)));
}

export function OnlineServices({ children }: { children?: ReactNode }) {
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
  // The host retains GitHub's last quota headers until its next request. Expire the label locally, without polling.
  const resetAt = status?.github.reset == null ? null : status.github.reset * 1000;
  const [, refreshQuota] = useState(0);
  useEffect(() => {
    if (resetAt === null) return;
    const remaining = resetAt - Date.now();
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => refreshQuota((n) => n + 1), remaining);
    return () => window.clearTimeout(timer);
  }, [resetAt]);
  // While the browser waits for the sign-in, the host's status says when the answer takes long ("waiting").
  useEffect(() => {
    if (busy !== "spotify") return;
    const timer = setInterval(() => void run("integrations.status", {}, { quiet: true }).then((r) => { if (r) publish(r); }), 5000);
    return () => clearInterval(timer);
  }, [busy, run]);
  // What Discord answered, not only that the switch is on: refused, allowed, or not known yet (Discord is closed).
  const discordText = useSnapshot((s) => s.discord?.text?.refused ? "refused" : s.discord?.ready && s.discord.text?.granted ? "granted" : "waiting");
  const cards = (status: Integrations) => {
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
    // A stored refresh token can coexist with an explicit refusal from Spotify; a new sign-in that failed ends no connection.
    const spotifyIdle = !status.spotify.signingIn && !status.spotify.checking;
    const spotifyProblem = status.spotify.connected ? spotifyRefused(status.spotify)
      : spotifyIdle && (!!status.spotify.problem || (!!status.spotify.clientId && spotifyFailed));
    const retryFailed = status.spotify.connected && spotifyIdle && !spotifyProblem && !!status.spotify.problem;
    const quotaCurrent = resetAt === null || resetAt > Date.now();
    const githubLimited = quotaCurrent && status.github.remaining === 0;
    const helpShown = !!status.spotify.clientId && !!(status.spotify.problem || status.spotify.waiting || status.spotify.checked || spotifyFailed);
    const reset = status.github.reset ? timeOfDay(status.github.reset * 1000) : "";
    return [
      <IntegrationCard key="github" icon={<GitBranch size={20} />} title="GitHub" ok={status.github.authenticated} failed={githubLimited || status.github.rejected} state={status.github.rejected ? t("Token abgelehnt") : githubLimited ? t("Anfragelimit erreicht") : status.github.authenticated ? t("Verbunden mit Token{login}", { login: status.github.login ? ` · ${status.github.login}` : "" }) : t("Ohne Anmeldung")}>
        <p className="muted">{t("Öffentliche Repositories gehen ohne Anmeldung (60 Abfragen pro Stunde). Ein eigenes Token erlaubt 5.000, private Repositories und direktes Anlegen von Issues.")}</p>
        <ol className="steps">
          <li>{t("Auf GitHub ein „Fine-grained token“ erstellen.")}</li>
          <li>{t("Repository-Zugriff wählen; für Issues „Issues: Read and write“, sonst reicht nur Lesen.")}</li>
          <li>{t("Token hier einfügen. Es bleibt in der Windows-Anmeldeinformationsverwaltung.")}</li>
        </ol>
        <button className="text-button" onClick={() => open("https://github.com/settings/personal-access-tokens/new")}><ExternalLink size={15} />{t("Token auf GitHub erstellen")}</button>
        <KeyField label={t("GitHub-Token")} saved={status.github.authenticated || !!status.github.rejected} busy={busy === "github"} onSave={(key) => void set("github", { key }, t("GitHub-Token gespeichert."))} onRemove={() => void set("github", { remove: true }, t("GitHub-Token entfernt."))} />
        {quotaCurrent && status.github.limit != null && <small className="muted">{t("Noch {remaining} von {limit} Abfragen, neu ab {time}.", { remaining: status.github.remaining ?? "?", limit: status.github.limit, time: reset })}</small>}
      </IntegrationCard>,

      <IntegrationCard key="markets" icon={<TrendingUp size={20} />} title={t("Kurse")} ok={status.markets.coingecko || status.markets.twelvedata} state={[status.markets.coingecko ? "CoinGecko ✓" : "CoinGecko", status.markets.twelvedata ? "Twelve Data ✓" : "Twelve Data"].join(" · ")}>
        <p className="muted">{t("Kryptowährungen kommen von CoinGecko: ohne Schlüssel höchstens alle 15 Minuten, mit kostenlosem Demo-Schlüssel alle 5 Minuten. Aktien, ETFs und Indizes kommen von Twelve Data und brauchen einen kostenlosen Schlüssel (persönliche Nutzung, im kostenlosen Plan vor allem US-Börsen). Nur zum Beobachten, keine Anlageberatung.")}</p>
        <button className="text-button" onClick={() => open("https://www.coingecko.com/en/api/pricing")}><ExternalLink size={15} />{t("CoinGecko-Demo-Schlüssel")}</button>
        <KeyField label={t("CoinGecko-Schlüssel (optional)")} saved={status.markets.coingecko} busy={busy === "coingecko"} onSave={(key) => void set("coingecko", { key }, (r) => keyCheckMessage("coingecko", r.check))} onRemove={() => void set("coingecko", { remove: true }, t("CoinGecko-Schlüssel entfernt."))} />
        <button className="text-button" onClick={() => open("https://twelvedata.com/register")}><ExternalLink size={15} />{t("Twelve-Data-Schlüssel")}</button>
        <KeyField label={t("Twelve-Data-Schlüssel")} saved={status.markets.twelvedata} busy={busy === "twelvedata"} onSave={(key) => void set("twelvedata", { key }, (r) => keyCheckMessage("twelvedata", r.check))} onRemove={() => void set("twelvedata", { remove: true }, t("Twelve-Data-Schlüssel entfernt."))} />
      </IntegrationCard>,

      <IntegrationCard key="steam" icon={<Users size={20} />} title={t("Steam-Freunde")} ok={status.steam.key} state={status.steam.key ? t("Eingerichtet") : t("Nicht eingerichtet")}>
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
      </IntegrationCard>,

      <IntegrationCard key="spotify" icon={<Music2 size={20} />} title="Spotify" ok={status.spotify.connected} failed={spotifyProblem} state={spotifyProblem ? t("Verbindung fehlgeschlagen") : status.spotify.connected ? t("Verbunden{user}", { user: status.spotify.user ? ` · ${status.spotify.user}` : "" }) : status.spotify.clientId ? t("App eingetragen, nicht verbunden") : t("Nicht eingerichtet")}>
        {status.spotify.connected && !spotifyProblem && <ConnectedBanner title={t("Spotify ist verbunden")}
          detail={[status.spotify.user, status.spotify.premium === false ? t("ohne Premium: nur lesen") : null].filter(Boolean).join(" · ") || undefined} />}
        {retryFailed && <p className="info-box" role="note">{t("Spotify bleibt verbunden. Der Hinweis unten betrifft nur das erneute Anmelden.")}</p>}
        <p className="muted">{t("Erweitert die Medienansicht um Warteschlange, Playlists, Lieblingssongs und Geräte. Die Windows-Mediensteuerung funktioniert auch ohne. Spotify verlangt dafür eine eigene App und für die App Spotify Premium; höchstens 5 Personen können eine solche App nutzen.")}</p>
        {helpShown &&
          <SpotifyHelp spotify={status.spotify} busy={!!busy} onCheck={() => void checkSpotify()} onCopy={() => void copySpotifyUri()} />}
        {!status.spotify.connected && <>
          {!helpShown && <ol className="steps">
            <li>{t("Im Spotify-Entwicklerbereich eine App erstellen (Web API).")}</li>
            <li>{t("Als Redirect URI genau diese Adresse eintragen:")} <code>{status.spotify.redirectUri}</code></li>
            <li>{t("Die Client-ID der App hier eintragen und verbinden. Ein Client Secret ist nicht nötig.")}</li>
          </ol>}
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
        {askSpotify && <ConfirmDialog icon={<Unplug size={24} />} title={t("Spotify trennen und Zugang löschen?")} label={t("Trennen und löschen")}
          detail={t("Anmeldung und Client-ID werden von diesem PC gelöscht. Zum erneuten Verbinden meldest du dich wieder an.")}
          onCancel={() => setAskSpotify(false)} onConfirm={() => { setAskSpotify(false); void set("spotify", { remove: true, all: true }, t("Spotify getrennt und Zugang gelöscht.")); }} />}
      </IntegrationCard>,

      <IntegrationCard key="discordText" icon={<MessageSquareText size={20} />} title={t("Discord-Textkanäle")} ok={!!profile.settings.discordText && discordText === "granted"}
        failed={!!profile.settings.discordText && discordText === "refused"}
        state={!profile.settings.discordText ? t("Aus") : discordText === "refused" ? t("Von Discord abgelehnt") : discordText === "granted" ? t("An") : t("An · wartet auf Discord")}>
        <p className="muted">{t("Zeigt Textkanäle, neue Nachrichten und Erwähnungen über die lokale Discord-Schnittstelle der eigenen Discord-Anwendung. Schreiben geht nur in Discord selbst: EmberDeck öffnet dafür den Kanal. Discord erlaubt das Mitlesen nur Anwendungen, bei denen du Tester bist; lehnt Discord ab, steht das im Discord-Widget.")}</p>
        <Toggle label={t("Textkanäle in EmberDeck zeigen")} checked={profile.settings.discordText ?? false}
          onChange={(on) => update((p) => { if (on) p.settings.discordText = true; else delete p.settings.discordText; })} />
      </IntegrationCard>];
  };
  // The same tree before and after the answer, so a card that is open already (and what was typed there) stays.
  return <div className="online-services">
    <h3>{t("Online-Dienste (optional)")}</h3>
    <p className="muted">{t("Alles hier ist freiwillig. Ohne Einrichtung arbeitet EmberDeck wie gewohnt; ein fehlender Dienst betrifft nur sein eigenes Widget.")}</p>
    <ServiceList>
      {children}
      {status && cards(status)}
    </ServiceList>
    {!status && <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Wird geladen …")}</p>}
  </div>;
}

/** The whole section: the two local parts first, the online services after them. */
export function IntegrationSettings() {
  const { run, toast } = useDeckActions();
  // The Discord status here stays current (the host checks Discord only while something shows it).
  useDemand("discord");
  const snapshot = useSnapshotOf("discord");
  const [status, setStatus] = useState<IntegrationStatus>();
  const [busy, setBusy] = useState(false);
  // The game library (favourites, hidden or renamed games, games added by hand) is the same one the Gaming view opens.
  const [library, setLibrary] = useState(false);
  const discordUser =snapshot.discord?.ready ? (snapshot.discord.user as { global_name?: string; username?: string } | undefined) : undefined;
  useEffect(() => {
    void run("settings.read").then(result => setStatus(result?.integrations));
  }, [run]);
  async function save(args: CommandArgs<"games.configure">, done: string, apply: (value: IntegrationStatus["games"]) => void) {
    setBusy(true);
    try {
      const result = await run("games.configure", args);
      if (result !== undefined) { apply(result); toast(done); }
    } finally { setBusy(false); }
  }
  const artwork = !!status?.games.steamGridDb && !status.games.invalidKey;
  const gamesStatus = !status ? t("Wird geladen …") : artwork ? t("SteamGridDB ist eingerichtet")
    : status.games.invalidKey ? t("SteamGridDB-Schlüssel ungültig") : t("SteamGridDB optional");
  const account = discordUser?.global_name ?? discordUser?.username;
  const discordProblem = !snapshot.discord?.ready && !!status?.discord.configured && !!snapshot.discord?.message && snapshot.discord.message !== msg("Discord wird geprüft.");
  const discordStatus = discordProblem ? t("Verbindung fehlgeschlagen") : snapshot.discord?.ready
    ? account ? t("Angemeldet als {name}", { name: account }) : t("Discord ist verbunden")
    : !status ? t("Wird geladen …") : status.discord.configured ? t("Eingerichtet") : t("Noch keine Anwendung hinterlegt.");
  return <OnlineServices>
    <IntegrationCard icon={<Gamepad2 size={20} />} title={t("Spiele & Artwork")} state={gamesStatus} ok={artwork} failed={status?.games.invalidKey}>
      {!status ? <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Wird geladen …")}</p> : <>
        {status.games.steamGridDb && !status.games.invalidKey && <ConnectedBanner title={t("SteamGridDB ist eingerichtet")} detail={t("Fehlende Spielcover kommen von SteamGridDB.")} />}
        {status.games.steamGridDb && status.games.invalidKey && <p className="info-box" role="alert">{t("SteamGridDB lehnt den gespeicherten Schlüssel ab. Bis ein neuer Schlüssel gespeichert ist, fragt EmberDeck SteamGridDB nicht mehr.")}</p>}
        <p className="muted">{t("EmberDeck liest Steam und Epic direkt. Cover kommen von diesem PC, von Steam und bei Epic-Spielen von Epics Bildservern. Mit einem SteamGridDB-Schlüssel lassen sich fehlende Cover ergänzen.")}</p>
        {!status.games.steamGridDb && <>
          <p className="muted"><small>{t("Schlüssel unter steamgriddb.com → Profil → Preferences → API erstellen. Er wird nur in der Windows-Anmeldeinformationsverwaltung gespeichert.")}</small></p>
          <button className="secondary-button" onClick={() => openGuidePage("steamgriddb")}><BookOpen size={16} />{t("Anleitung: Spielcover von SteamGridDB")}</button>
        </>}
        <SecretField label={t("SteamGridDB-API-Schlüssel")} saved={status.games.steamGridDb} busy={busy} saveLabel={t("Schlüssel speichern")}
          onSave={(apiKey) => void save({ apiKey }, t("SteamGridDB-Schlüssel gespeichert."), games => setStatus(s => s && { ...s, games }))}
          onRemove={() => void save({ remove: true }, t("SteamGridDB-Schlüssel entfernt."), games => setStatus(s => s && { ...s, games }))} />
      </>}
      <button className="secondary-button" onClick={() => setLibrary(true)}><Gamepad2 size={16} /><span>{t("Spielebibliothek öffnen")}</span></button>
      {library && <GamesLibraryDialog onClose={() => setLibrary(false)} />}
    </IntegrationCard>
    <IntegrationCard icon={<DiscordLogo size={23} />} title={t("Discord-Anwendung")} state={discordStatus} ok={!!snapshot.discord?.ready} failed={discordProblem}>
      <p className="muted">{t("Für Sprachkanäle, Stummschaltung und Kanalwechsel braucht die lokale Discord-Schnittstelle eine eigene Anwendung aus dem Discord Developer Portal (Client-ID und Client Secret).")}</p>
      {!snapshot.discord?.ready && snapshot.discord?.message && status?.discord.configured && <p className="info-box" role="status">{t(snapshot.discord.message)}</p>}
      {!status?.discord.configured && <>
        <p className="muted"><small>{status?.discord.consoleFallback ? t("Derzeit wird die vorhandene Console-Anbindung mitbenutzt.") : t("Noch keine Anwendung hinterlegt.")}</small></p>
        <IntegrationGuide topic="discord" />
      </>}
      <DiscordApplicationFields status={status?.discord} onStatus={discord => setStatus(s => s && { ...s, discord })} />
    </IntegrationCard>
  </OnlineServices>;
}
