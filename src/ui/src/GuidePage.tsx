// Full guide pages for the optional integrations that need something from outside EmberDeck: an own Discord
// application, a Home Assistant token and a SteamGridDB key. One page per topic with numbered steps, the fields right
// at the step where they are needed and the live status, so nobody has to find their way through the settings.
// Opened from widgets, the settings and the setup with openGuide(topic); App renders the page.
import { useEffect, useState, type ReactNode } from "react";
import { BookOpen, Check, ExternalLink, Gamepad2, House } from "lucide-react";
import { useDeckActions, useSnapshotOf } from "./DeckContext";
import { DiscordLogo } from "./DeckIcons";
import { Dialog, DiscordApplicationFields } from "./dialogs";
import { ConfirmDialog } from "./ConfirmDialog";
import { useDemand } from "./featureHooks";
import { language, msg, t } from "./i18n";

export type GuidePageTopic = "discord" | "ha" | "steamgriddb";
type Status = { games: { steamGridDb: boolean; invalidKey?: boolean }; discord: { configured: boolean; consoleFallback: boolean } };

const titles: Record<GuidePageTopic, string> = {
  discord: msg("Discord einrichten"),
  ha: msg("Home Assistant verbinden"),
  steamgriddb: msg("Spielcover von SteamGridDB"),
};
const intros: Record<GuidePageTopic, string> = {
  discord: msg("Optional. Für Sprachkanal, Mitglieder, Stummschaltung und Kanalwechsel braucht EmberDeck eine eigene, kostenlose Discord-Anwendung. Das dauert etwa drei Minuten; ohne sie öffnet EmberDeck Discord nur."),
  ha: msg("Optional. Für Lichter, Schalter, Szenen und Termine braucht EmberDeck die Adresse deines Home Assistant und einen Zugangstoken. Das dauert etwa zwei Minuten."),
  steamgriddb: msg("Optional. Cover für Spiele, für die Steam kein Bild hat (etwa aus anderen Launchern), lädt EmberDeck von SteamGridDB. Dafür brauchst du einen kostenlosen API-Schlüssel; das dauert etwa eine Minute."),
};
const notes: Record<GuidePageTopic, string> = {
  discord: msg("Client-ID und Secret liegen nur in der Windows-Anmeldeinformationsverwaltung; dein persönlicher Discord-Zugang wird nie verwendet. Hinweis: Discord gibt seine lokale Schnittstelle offiziell nur für freigeschaltete Anwendungen frei. Die eigene Anwendung für das eigene Konto ist ein üblicher Weg, eine Sperre der Anwendung durch Discord lässt sich aber nicht ausschließen; im Developer Portal steht dann der Grund."),
  ha: msg("Der Token wird verschlüsselt nur auf diesem PC gespeichert. Löschen kannst du ihn jederzeit unter Einstellungen → Home Assistant und in Home Assistant selbst."),
  steamgriddb: msg("Der Schlüssel liegt nur in der Windows-Anmeldeinformationsverwaltung. SteamGridDB erfährt mit deinem Schlüssel die Titel deiner Spiele aus anderen Launchern und die Nummern der Steam-Spiele, für die Steam selbst kein Bild hat."),
};

/** Opens a guide page from anywhere (widgets, settings, setup). */
export const openGuideEvent = "emberdeck:open-guide";
export function openGuidePage(topic: GuidePageTopic) {
  window.dispatchEvent(new CustomEvent<GuidePageTopic>(openGuideEvent, { detail: topic }));
}

function Step({ index, title, done, children }: { index: number; title: string; done?: boolean; children?: ReactNode }) {
  return <li className={`guide-step${done ? " done" : ""}`}>
    <span className="guide-step-number" aria-hidden="true">{done ? <Check size={20} /> : index}</span>
    <div><h3>{title}</h3>{children}</div>
  </li>;
}

export function GuidePage({ topic, onClose }: { topic: GuidePageTopic; onClose: () => void }) {
  const { run, toast } = useDeckActions();
  // The Discord page shows the live connection status (the host checks Discord only while something shows it).
  useDemand("discord", topic === "discord");
  const snapshot = useSnapshotOf("discord", "haStatus");
  const [status, setStatus] = useState<Status>();
  const [apiKey, setApiKey] = useState("");
  const [url, setUrl] = useState(""), [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [askRemove, setAskRemove] = useState(false);
  useEffect(() => { void run<{ integrations?: Status }>("settings.read").then((r) => setStatus(r?.integrations)); }, [run]);
  const web = (name: string) => void run("system.open", { name });
  const browserGuide = `guide-${topic}${language() === "de" ? "-de" : ""}`;
  const discordReady = !!snapshot.discord?.ready;
  const haConnected = snapshot.haStatus === "Verbunden";
  const Icon = topic === "discord" ? DiscordLogo : topic === "ha" ? House : Gamepad2;
  const connected = topic === "discord" ? discordReady : topic === "ha" ? haConnected : !!status?.games.steamGridDb && !status.games.invalidKey;
  const statusText = topic === "discord"
    ? (discordReady ? t("Discord ist verbunden.") : snapshot.discord?.message ? t(snapshot.discord.message) : t("Nicht verbunden"))
    : topic === "ha" ? t(snapshot.haStatus || "Nicht eingerichtet")
    : status?.games.invalidKey ? t("SteamGridDB lehnt den gespeicherten Schlüssel ab.") : status?.games.steamGridDb ? t("Schlüssel hinterlegt.") : t("Noch kein Schlüssel hinterlegt.");

  const saveHa = async () => {
    setBusy(true);
    const ok = await run("ha.configure", { enabled: true, url: url.trim(), token: token.trim() });
    setBusy(false);
    if (ok) { setToken(""); toast(t("Home Assistant wird verbunden …")); }
  };
  const saveKey = async (args: unknown, done: string) => {
    setBusy(true);
    try {
      const games = await run<Status["games"]>("games.configure", args);
      if (games !== undefined) { setApiKey(""); setStatus((s) => s && { ...s, games }); toast(done); }
    } finally { setBusy(false); }
  };

  // A Dialog like every other window: focus inside, Tab stays here, Escape closes only this page and the focus goes
  // back to where it was (until 0.26 the settings below kept Tab and Escape). Above the settings on its own layer.
  return <Dialog className="guide-page" backdropClassName="guide-backdrop" wide icon={<Icon size={24} />} title={t(titles[topic])} onClose={onClose}>
      <p className={`guide-status ${connected ? "ok" : ""}`} role="status">{connected && <Check size={16} />}{statusText}</p>
      <p className="guide-intro">{t(intros[topic])}</p>
      <ol className="guide-steps">
        {topic === "discord" && <>
          <Step index={1} title={t("Anwendung anlegen")}>
            <p>{t("Im Discord Developer Portal mit demselben Konto anmelden, das in deiner Discord-App angemeldet ist, und „New Application“ wählen. Der Name ist frei, zum Beispiel „EmberDeck“.")}</p>
            <button className="secondary-button" onClick={() => web("discord-portal")}>{t("Discord Developer Portal öffnen")}<ExternalLink size={16} /></button>
          </Step>
          <Step index={2} title={t("Client-ID und Secret kopieren")}>
            <p>{t("Links „OAuth2“ öffnen. Die „Client ID“ kopieren, bei „Client Secret“ auf „Reset Secret“ tippen und den neuen Schlüssel kopieren.")}</p>
          </Step>
          <Step index={3} title={t("Hier einfügen und verbinden")} done={status?.discord.configured}>
            <DiscordApplicationFields status={status?.discord} onStatus={(discord) => setStatus((s) => s && { ...s, discord })} />
          </Step>
          <Step index={4} title={t("Discord geöffnet lassen")} done={discordReady}>
            <p>{t("Die Discord-App auf diesem PC geöffnet lassen. EmberDeck verbindet sich dann innerhalb weniger Sekunden von selbst, ohne Neustart.")}</p>
          </Step>
        </>}
        {topic === "ha" && <>
          <Step index={1} title={t("Token in Home Assistant erstellen")}>
            <p>{t("Home Assistant im Browser öffnen, unten links auf deinen Namen tippen (Profil) und oben den Reiter „Sicherheit“ wählen. Ganz unten bei den langlebigen Zugangstoken „Token erstellen“ wählen, einen Namen wie „EmberDeck“ vergeben und den Token kopieren. Home Assistant zeigt ihn nur dieses eine Mal.")}</p>
          </Step>
          <Step index={2} title={t("Adresse und Token eintragen")} done={haConnected}>
            <label className="field">{t("Adresse")}<input placeholder={t("http://homeassistant.local:8123")} value={url} onChange={(e) => setUrl(e.target.value)} /></label>
            <label className="field">{t("Long-Lived Access Token")}<input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} /></label>
            {/^http:\/\//i.test(url.trim()) && <p className="muted"><small>{t("Mit http:// geht der Token unverschlüsselt durchs Netzwerk; https:// verwenden, wenn Home Assistant es anbietet.")}</small></p>}
            <button className="primary-button" disabled={busy || !url.trim() || !token.trim()} onClick={() => void saveHa()}>{busy ? t("Verbinde …") : t("Verbinden")}</button>
          </Step>
          <Step index={3} title={t("Schalter und Termine wählen")}>
            <p>{t("Danach ein Widget „Home-Schalter“ hinzufügen und im Bearbeiten-Modus über das Zahnrad Lichter, Schalter oder Szenen wählen. Termine zeigt das Widget „Kalender“.")}</p>
          </Step>
        </>}
        {topic === "steamgriddb" && <>
          <Step index={1} title={t("Bei SteamGridDB anmelden")}>
            <p>{t("Auf steamgriddb.com mit deinem Steam-Konto anmelden und unter Profil → Preferences → API einen Schlüssel erstellen.")}</p>
            <button className="secondary-button" onClick={() => web("steamgriddb-api")}>{t("API-Seite von SteamGridDB öffnen")}<ExternalLink size={16} /></button>
          </Step>
          <Step index={2} title={t("Schlüssel hier einfügen")} done={status?.games.steamGridDb}>
            <label className="field">{t("SteamGridDB-API-Schlüssel")}<input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)}
              placeholder={status?.games.steamGridDb ? t("Gespeichert · zum Ersetzen neu eingeben") : t("Nicht hinterlegt")} /></label>
            <div className="button-row">
              <button className="primary-button" disabled={busy || !apiKey.trim()} onClick={() => void saveKey({ apiKey }, t("SteamGridDB-Schlüssel gespeichert."))}>{t("Schlüssel speichern")}</button>
              {status?.games.steamGridDb && <button className="secondary-button" disabled={busy} onClick={() => setAskRemove(true)}>{t("Entfernen")}</button>}
            </div>
            {askRemove && <ConfirmDialog title={t("{name} entfernen?", { name: t("SteamGridDB-API-Schlüssel") })} label={t("Entfernen")}
              detail={t("Der gespeicherte Zugang wird von diesem PC gelöscht. Zum erneuten Verbinden brauchst du ihn noch einmal.")}
              onCancel={() => setAskRemove(false)} onConfirm={() => { setAskRemove(false); void saveKey({ remove: true }, t("SteamGridDB-Schlüssel entfernt.")); }} />}
          </Step>
          <Step index={3} title={t("Fertig")}>
            <p>{t("Fehlende Cover erscheinen in der Spielebibliothek und im Gaming-Modus nach und nach von selbst.")}</p>
          </Step>
        </>}
      </ol>
      <p className="guide-note"><small>{t(notes[topic])}</small></p>
      <div className="button-row">
        <button className="secondary-button" onClick={() => web(browserGuide)}><BookOpen size={16} />{t("Ausführliche Anleitung im Browser")}<ExternalLink size={16} /></button>
        <button className="secondary-button" onClick={() => web("community")}><DiscordLogo size={16} />{t("Hilfe auf dem Discord-Server")}<ExternalLink size={16} /></button>
        <button className="primary-button" onClick={onClose}>{connected ? t("Fertig") : t("Später")}</button>
      </div>
  </Dialog>;
}
