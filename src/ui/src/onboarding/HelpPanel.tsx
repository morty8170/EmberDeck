// "Hilfe & Info" in the settings: setup and tour again, single tour chapters, the community server, what's new, a
// check of every connection with the place to fix it, the way to "Problem melden" (report, log and system overview live
// there since 0.27), backup-first resets and the folders of this copy.
import { useState } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, FolderOpen, MessageSquarePlus, MessageSquareWarning, Play, RotateCcw, Sparkles, Trash2, Wand2 } from "lucide-react";
import { useIntegrations } from "../Integrations";
import { agentMark, agentSetup } from "../agentStatus";
import { earlierTours, hasNewsTour, withAllToursOffered, type EarlierTour } from "./newsTour";
import { FeedbackDialog } from "../GitHubWidget";
import { useDeckActions, useDeckStatus, useProfile, useSnapshot, useSnapshotOf } from "../DeckContext";
import { shallowEqual } from "../snapshotStore";
import { DiscordLogo } from "../DeckIcons";
import { useDemand } from "../featureHooks";
import { applyStyle } from "../themes";
import type { AgentState, Profile, Usage } from "../types";
import { applyPreset, capabilitiesFrom, capabilityKeys, presetById } from "./presets";
import { firstRunProfile } from "./state";
import { chaptersFor } from "./tourChapters";
import { useReleaseNotes } from "./releaseNotes";
import type { Release } from "./whatsNew";
import { UpdatesSection } from "./Updates";
import { UsageSection } from "../usage/UsageSection";
import { evenRow } from "../evenRow";
import { language, t } from "../i18n";
import "../locales/en-pc-windows";
import { summaryText } from "../security";
import { useFpsPermit } from "../FpsPermit";
import { ConfirmDialog } from "../ConfirmDialog";
// The tours' English (their steps and short names), for the tours started here.
import "../locales/en-tours34";
import "../locales/en-whatsnew34";
import "../locales/en-whatsnew35";
import "../locales/en-whatsnew36";
import "../locales/en-whatsnew37";
import "../locales/en-tour35";
import { dayAndTime } from "../calendarTime";

type State = "ok" | "off" | "warn";
const icons = { ok: CheckCircle2, off: CircleDashed, warn: AlertTriangle };

export function HelpPanel({ onRerunSetup, onStartTour, onOpenTab, onNewsTour, onEarlierTour, usage = null }: {
  onRerunSetup: () => void;
  onStartTour: (chapterIds?: string[]) => void;
  onOpenTab: (tab: string) => void;
  /** The tour of this version's new things (only versions that have one). */
  onNewsTour?: () => void;
  /** An earlier version's tour from the list "Frühere Neuheiten-Touren". */
  onEarlierTour?: (entry: EarlierTour) => void;
  /** The PC's usage (null while unknown): with "Handy & Tablet" alone the chapters about the panel's grid are left out. */
  usage?: Usage | null;
}) {
  const { run, replace, update, toast } = useDeckActions();
  const profile = useProfile();
  const { app, version } = useDeckStatus();
  const snapshot = useSnapshotOf(...capabilityKeys, "audioError", "cpuTemperatureIssue", "fps", "security", "sensorError");
  // Counts and flags instead of whole lists: sensor values, the media position and network rates change with nearly
  // every host update.
  const sensorsWithValue = useSnapshot((s) => s.sensors.filter((x) => x.value !== null).length);
  const audioDevices = useSnapshot((s) => s.audio?.devices.length ?? 0);
  const mediaFound = useSnapshot((s) => !!s.media?.available);
  const network = useSnapshot((s) => ({ connected: s.network?.connected, name: s.network?.name }), shallowEqual);
  // The connection check shows Discord's live status (the host checks Discord only while something shows it).
  useDemand("discord");
  const online = useIntegrations();
  const onlineOn = online ? [
    online.spotify.connected && "Spotify", online.github.authenticated && "GitHub", online.steam.key && t("Steam-Freunde"),
    (online.markets.coingecko || online.markets.twelvedata) && t("Kurse"),
  ].filter((x): x is string => !!x) : [];
  // Resets and the removal ask in a window (ConfirmDialog) instead of a second tap that ran out silently.
  const [asking, setAsking] = useState<"design" | "layout" | "all" | "uninstall" | null>(null);
  const [feedback, setFeedback] = useState(false);
  const chapters = chaptersFor(profile, snapshot, { usage });
  const done = new Set(profile.settings.onboarding?.tour?.done ?? []);
  const paused = profile.settings.onboarding?.tour?.resume?.chapter;
  // What "Tour fortsetzen" goes on with: the chapter it was paused in (also one seen before and started again) and those not
  // seen yet. Nothing begun, or nothing left here: the tour starts from the beginning.
  const left = paused || done.size ? chapters.filter((c) => c.id === paused || !done.has(c.id)).map((c) => c.id) : [];
  // What's-new tours of earlier versions not offered yet (onboarding/newsTour.ts); one that was started leaves the list.
  const earlier = onEarlierTour ? earlierTours(profile.settings.onboarding, version) : [];

  /** Resets keep the current profile as a profile slot first; nothing happens if that fails. */
  const reset = async (change: (p: Profile) => Profile) => {
    setAsking(null);
    const saved = await run("profiles.create", { name: t("Vor dem Zurücksetzen {value}", { value: dayAndTime(Date.now()) }), profile, auto: true });
    if (!saved) return;
    const next = change(structuredClone(profile));
    // Refused: nothing was reset, and a toast has said why.
    if (!replace(next)) return;
    // A preset with half cells of the coarse raster switches to the fine one (applyPreset): say so.
    const finer = profile.settings.columns === 6 && next.settings.columns === 12;
    toast(t("Zurückgesetzt. Der vorige Stand liegt unter Seiten & Profile.") + (finer ? " " + t("Das Raster steht jetzt auf 12 Spalten, weil die Vorlage halbe Spalten des groben Rasters nutzt.") : ""));
  };
  /** Removal from the app (as the signed-in user, then the uninstaller). */
  const [removeData, setRemoveData] = useState(false);
  const uninstall = async () => {
    setAsking(null);
    const r = await run("app.uninstall", { deleteData: removeData });
    if (r && !r.started) toast(t("Deinstallation abgebrochen. Es wurde nichts entfernt."));
  };
  const caps = capabilitiesFrom(snapshot, profile.settings);
  const fps = snapshot.fps;
  const fpsPermit = useFpsPermit();
  // The same words as in the settings, the KI-Center and the setup (agentStatus.ts); the button leads to the one next step.
  const agentCheck = (name: string, agent: AgentState): [string, State, string, string] => {
    const setup = agentSetup(agent), { word } = agentMark(agent), problem = agent.connection?.problem;
    return [name, setup === "ready" ? "ok" : setup === "failed" ? "warn" : "off",
      setup === "ready" ? `${word}.` : setup === "failed" ? (problem ? t(problem) : `${word}.`) : `${word}. ${t("Optional, für Aufgaben im KI-Center.")}`, "agents"];
  };
  const checks: [string, State, string, string?, (() => void)?][] = [
    ["Home Assistant", snapshot.haStatus === "Verbunden" ? "ok" : snapshot.haStatus === "Nicht eingerichtet" ? "off" : "warn",
      snapshot.haStatus === "Verbunden" ? t("Verbunden.") : snapshot.haStatus === "Nicht eingerichtet" ? t("Optional, für Lichter, Szenen, Termine und Meldungen.") : t("{status} Ursachen und Lösungen stehen in der Anleitung.", { status: /[.…]$/.test(t(snapshot.haStatus)) ? t(snapshot.haStatus) : t(snapshot.haStatus) + "." }), "ha"],
    [t("Wetter"), profile.settings.weather.enabled ? "ok" : "off", profile.settings.weather.enabled ? t("Ort: {name}.", { name: t(profile.settings.weather.name) }) : t("Optional, dafür einen Ort festlegen."), "weather"],
    [t("Sensoren"), snapshot.sensorError ? "warn" : sensorsWithValue ? "ok" : "warn", snapshot.sensorError ? t(snapshot.sensorError) : t("{n} Sensoren liefern Werte.", { n: sensorsWithValue }) + (snapshot.cpuTemperatureIssue ? " " + t(snapshot.cpuTemperatureIssue) : "")],
    [t("FPS in Spielen"), fps?.status == null ? "ok" : fps.needsPermission ? "off" : "warn",
      fps?.status == null ? (fps?.source === "service" ? t("Bereit (über den EmberDeck-Dienst).") : t("Bereit.")) : fps.needsPermission ? t("Einmal freischalten; gilt ab der nächsten Windows-Anmeldung. Mit der Installation „Für alle Benutzer“ ist es sofort bereit.") : t(fps.status),
      undefined, fps?.needsPermission ? fpsPermit.ask : undefined],
    [t("Audio & Medien"), snapshot.audioError ? "warn" : "ok", snapshot.audioError ? t(snapshot.audioError) : t("{n} Audiogeräte", { n: audioDevices }) + (mediaFound ? t(", Wiedergabe erkannt") : "") + "."],
    agentCheck("Codex", snapshot.codex),
    agentCheck("Claude Code", snapshot.claude),
    ["Discord", caps.has("discord") ? "ok" : "off", caps.has("discord") ? t("Verbunden.") : (snapshot.discord?.message ? t(snapshot.discord.message) : t("Discord-Desktop starten.")), "integrations"],
    [t("Online-Dienste"), onlineOn.length ? "ok" : "off", onlineOn.length ? t("Eingerichtet: {list}.", { list: onlineOn.join(", ") }) : t("Optional: GitHub, Kurse, Steam-Freunde und Spotify."), "integrations"],
    // Windows protection: a warning only for a part Windows actually blocks; the details are one tap away.
    [t("Windows-Schutz"), snapshot.security?.summary === "blocked" ? "warn" : snapshot.security?.summary === "attention" ? "off" : "ok",
      summaryText(snapshot.security)[0] + (snapshot.security ? "." : ""), "security"],
    [t("Netzwerk"), network.connected === false ? "warn" : "ok", network.connected === false ? t("Keine Verbindung. Lokale Funktionen laufen weiter.") : network.name ? t("Verbunden ({name}).", { name: network.name }) : t("Verbunden.")],
  ];
  const start = left.length ? t("Tour fortsetzen") : t("Tour starten");
  const news = onNewsTour && hasNewsTour(version) ? t("Neuheiten-Tour ({version})", { version }) : "";
  return <>
    <h3>{t("Erste Schritte")}</h3>
    <div className="help-actions even-row" style={evenRow([start, t("Einrichtung erneut starten"), ...(news ? [news] : [])])}>
      <button className="primary-button" onClick={() => onStartTour(left.length ? left : undefined)}><Play size={18} />{start}</button>
      <button className="secondary-button" onClick={onRerunSetup}><Wand2 size={18} />{t("Einrichtung erneut starten")}</button>
      {news && <button className="secondary-button" onClick={onNewsTour}><Sparkles size={18} />{news}</button>}
    </div>
    <p className="muted">{t("Einzelne Bereiche erklären lassen:")}</p>
    <div className="help-chapters">
      {chapters.map((c) => <button key={c.id} onClick={() => onStartTour([c.id])}>
        <strong>{c.name}</strong><small>{c.summary}</small>{done.has(c.id) && <CheckCircle2 size={18} aria-label={t("angesehen")} />}
      </button>)}
    </div>
    {earlier.length > 0 && <>
      <p className="muted">{t("Frühere Neuheiten-Touren, die du noch nicht gesehen hast:")}</p>
      <div className="help-chapters" role="group" aria-label={t("Frühere Neuheiten-Touren")}>
        {earlier.map((e) => <button key={e.id} onClick={() => onEarlierTour?.(e)}>
          <strong>{e.version}{e.title ? ` – ${e.title}` : ""}</strong><small>{t("Tour starten")}</small>
        </button>)}
      </div>
      <div className="help-actions">
        <button className="secondary-button" onClick={() => update((p) => { p.settings.onboarding = withAllToursOffered(p.settings.onboarding); })}>{t("Liste ausblenden")}</button>
      </div>
    </>}
    <div className="section-divider" />
    <h3>{t("Community")}</h3>
    <p className="muted">{snapshot.discord?.community
      ? t("Du bist schon auf dem EmberDeck-Server bei Discord. Dort stellst du Fragen, teilst Ideen, meldest Fehler und erfährst von neuen Versionen.")
      : t("Fragen, Ideen oder ein Fehler? Auf dem EmberDeck-Server bei Discord kannst du direkt mitreden, und neue Versionen werden dort angekündigt.")}</p>
    <div className="help-actions even-row" style={evenRow([t("Discord-Server öffnen"), t("Fehler melden oder Funktion wünschen")])}>
      <button className="secondary-button" onClick={() => void run("system.open", { name: "community" })}><DiscordLogo size={18} />{t("Discord-Server öffnen")}</button>
      <button className="secondary-button" onClick={() => setFeedback(true)}><MessageSquarePlus size={18} />{t("Fehler melden oder Funktion wünschen")}</button>
    </div>
    {feedback && <FeedbackDialog onClose={() => setFeedback(false)} />}
    <WhatsNew version={version} />
    <div className="section-divider" />
    <UpdatesSection />
    <div className="section-divider" />
    <UsageSection />
    <div className="section-divider" />
    <h3>{t("Verbindungen prüfen")}</h3>
    <div className="help-checks">
      {checks.map(([name, state, text, tab, action]) => { const Icon = icons[state]; return <div key={name}>
        <Icon size={20} className={`state-${state}`} aria-label={state === "ok" ? t("in Ordnung") : state === "off" ? t("nicht eingerichtet") : t("Problem")} />
        <strong>{name}</strong><span>{text}</span>
        {action && state !== "ok" ? <button onClick={action}>{t("Freischalten")}</button> : tab && state !== "ok" ? <button onClick={() => onOpenTab(tab)}>{tab === "security" || (tab === "agents" && state === "warn") ? t("Ansehen") : t("Einrichten")}</button> : <i />}
      </div>; })}
    </div>
    {fpsPermit.dialog}
    <p className="muted">{t("Probleme meldest du unter „Problem melden“: EmberDeck sucht bekannte Ursachen und erstellt einen Bericht für das Discord-Forum.")}</p>
    <div className="help-actions">
      <button className="secondary-button" onClick={() => onOpenTab("report")}><MessageSquareWarning size={18} />{t("Problem melden")}</button>
    </div>
    <div className="section-divider" />
    <h3>{t("Zurücksetzen")}</h3>
    <p className="muted">{t("Vorher wird dein aktueller Stand automatisch als Profil gesichert (Seiten & Profile).")}</p>
    <div className="danger-zone even-row" style={evenRow([t("Design zurücksetzen"), t("Start-Dashboard zurücksetzen"), t("Alles zurücksetzen und neu einrichten")])}>
      <button className="secondary-button" onClick={() => setAsking("design")}><RotateCcw size={18} />{t("Design zurücksetzen")}</button>
      <button className="secondary-button" onClick={() => setAsking("layout")}><RotateCcw size={18} />{t("Start-Dashboard zurücksetzen")}</button>
      <button className="secondary-button" onClick={() => setAsking("all")}><RotateCcw size={18} />{t("Alles zurücksetzen und neu einrichten")}</button>
    </div>
    {asking === "design" && <ConfirmDialog icon={<RotateCcw size={24} />} title={t("Design zurücksetzen?")} label={t("Design zurücksetzen")} onCancel={() => setAsking(null)}
      detail={t("Theme, Abstände, Rundung und Schriftgröße gehen auf den Standard. Der jetzige Stand wird vorher als Profil gesichert.")}
      onConfirm={() => void reset((p) => { applyStyle(p.settings, "ember", "dark"); p.settings.gap = 12; p.settings.radius = 22; p.settings.fontScale = 1; return p; })} />}
    {asking === "layout" && <ConfirmDialog icon={<RotateCcw size={24} />} title={t("Start-Seiten ersetzen?")} label={t("Start-Dashboard zurücksetzen")} onCancel={() => setAsking(null)}
      detail={t("Die Start-Seiten werden durch die Standardvorlage ersetzt. Der jetzige Stand wird vorher als Profil gesichert.")}
      onConfirm={() => void reset((p) => applyPreset(p, presetById("balanced")!, caps, "replace"))} />}
    {asking === "all" && <ConfirmDialog icon={<RotateCcw size={24} />} title={t("Alles zurücksetzen?")} label={t("Alles zurücksetzen und neu einrichten")} onCancel={() => setAsking(null)}
      detail={t("Einstellungen und Seiten gehen auf den Anfang, danach startet die Einrichtung. Der jetzige Stand wird vorher als Profil gesichert.")}
      onConfirm={() => void reset((p) => {
        const next = firstRunProfile(language());
        next.settings.displayId = p.settings.displayId; next.settings.fullscreen = p.settings.fullscreen;
        return next;
      })} />}
    <p className="muted">{t("Verbindungen und Zugangsdaten (Home Assistant, Discord, Spotify, Steam, API-Schlüssel) bleiben dabei erhalten. Entfernen lassen sie sich unter Einstellungen → Integrationen.")}</p>
    <div className="section-divider" />
    <h3>{t("Über EmberDeck")}</h3>
    {/* Installation, sensors and the host's values: Problem melden → Systemübersicht. */}
    <p className="muted">{t("Version")}{" "}{version || t("Browser-Vorschau")}</p>
    <div className="help-actions even-row" style={evenRow([t("Datenordner öffnen"), t("Lizenzen und Programmordner"), ...(app?.touch ? [t("Touch dem Bildschirm zuordnen")] : [])])}>
      <button className="secondary-button" onClick={() => void run("system.open", { name: "data" })}><FolderOpen size={18} />{t("Datenordner öffnen")}</button>
      <button className="secondary-button" onClick={() => void run("system.open", { name: "app" })}><FolderOpen size={18} />{t("Lizenzen und Programmordner")}</button>
      {app?.touch && <button className="secondary-button" onClick={() => void run("system.open", { name: "touch" })}>{t("Touch dem Bildschirm zuordnen")}</button>}
    </div>
    <p className="muted">{t("Netzwerkzugriffe gibt es nur für eingerichtete Funktionen (Wetter, Home Assistant, Netzwerk-Ping, Spielecover), für Updates von GitHub und – nur wenn du zugestimmt hast – für die anonymen Nutzungszahlen (eine zufällige ID und die Version; einstellbar unter Nutzungszahlen).")}</p>
    <button className="link-button" onClick={() => update((p) => { p.settings.onboarding = { ...p.settings.onboarding, tour: { done: [], dismissed: false } }; })}>{t("Tour-Fortschritt zurücksetzen")}</button>
    {app?.canUninstall && <>
      <div className="section-divider" />
      <h3>{t("EmberDeck entfernen")}</h3>
      <p className="muted">{t("Nimmt zuerst für dein Windows-Konto zurück, was EmberDeck geändert hat (Taskleisten-Einstellung, Autostart, Claude-Code-Hooks), und startet dann die Deinstallation. Bei einer Installation für alle Benutzer fragt Windows um Erlaubnis. Lehnst du dort ab, kommen Autostart und Hooks zurück und Zugangsdaten und Datenordner bleiben; sie werden erst gelöscht, wenn EmberDeck wirklich entfernt ist.")}</p>
      <label className="check-row"><input type="checkbox" checked={removeData} onChange={(e) => setRemoveData(e.target.checked)} />
        {t("Auch Einstellungen, Dashboards und gespeicherte Zugangsdaten löschen")}</label>
      <div className="danger-zone">
        <button className="secondary-button" data-tour="uninstall" onClick={() => setAsking("uninstall")}>
          <Trash2 size={18} />{t("EmberDeck vollständig entfernen")}</button>
      </div>
      {asking === "uninstall" && <ConfirmDialog title={t("EmberDeck vollständig entfernen?")} label={t("Entfernen")} onCancel={() => setAsking(null)}
        detail={(removeData ? t("Auch Einstellungen, Dashboards und gespeicherte Zugangsdaten werden gelöscht.") : t("Einstellungen und Dashboards bleiben im Datenordner erhalten."))
          + " " + t("Bewusst erhalten bleiben der Treiber PawnIO für die CPU-Temperatur, falls er installiert wurde (entfernen unter Einstellungen → Apps), und die FPS-Freigabe in der Windows-Gruppe „Leistungsprotokollbenutzer“, falls du sie eingerichtet hast (entfernen in der Computerverwaltung → Lokale Benutzer und Gruppen).")
          + " " + t("Screenshots und Clips bleiben in ihren Ordnern.")}
        onConfirm={() => void uninstall()} />}
    </>}
  </>;
}

/** What's new in this version, older versions on request. The release notes load with the first open of the help
 * (releaseNotes.ts: not part of the start); until they are there (a few milliseconds) the section is left out. */
function WhatsNew({ version }: { version: string }) {
  const notes = useReleaseNotes();
  const [showAll, setShowAll] = useState(false);
  if (!notes) return null;
  const { releases } = notes;
  const latest = releases.find((r) => r.version === version) ?? releases[0];
  return <>
    <div className="section-divider" />
    <h3>{t("Neu in Version")}{" "}{latest.version}</h3>
    <ul className="whats-new">{latest.items.map((item) => <li key={item}>{item}</li>)}</ul>
    <ReleaseSections release={latest} />
    {releases.length > 1 && <button className="link-button" onClick={() => setShowAll(!showAll)}>{showAll ? t("Ältere Versionen ausblenden") : t("Ältere Versionen zeigen")}</button>}
    {showAll && releases.filter((r) => r !== latest).map((r) => <div key={r.version}><h4>{t("Version")}{" "}{r.version}</h4><ul className="whats-new">{r.items.map((i) => <li key={i}>{i}</li>)}</ul><ReleaseSections release={r} /></div>)}
  </>;
}

/** The full list of a release (folded): new, changed, fixed. */
function ReleaseSections({ release }: { release: Release }) {
  const s = release.sections;
  if (!s) return null;
  const groups = [[t("Neu"), s.added], [t("Geändert"), s.changed], [t("Behoben"), s.fixed]] as const;
  return <details className="release-details">
    <summary>{t("Alle Änderungen in {version}", { version: release.version })}</summary>
    {groups.map(([title, items]) => items?.length ? <div key={title}><h4>{title}</h4><ul className="whats-new">{items.map((i) => <li key={i}>{i}</li>)}</ul></div> : null)}
  </details>;
}