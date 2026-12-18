// Updates from the GitHub releases: where things stand, "check now", "update now", the update mode and the automatic
// installation. The host does the work (UpdateService: stable releases only, the installer runs only with a valid
// signature); this shows it and, in mode "auto", starts the installation after a countdown.
import { useEffect, useRef, useState } from "react";
import { Download, ExternalLink, RefreshCw, ShieldAlert } from "lucide-react";
import { useDeckActions, useDeckStatus, useProfile, useSnapshotOf } from "../DeckContext";
import { ChoiceChips, Toggle } from "../dialogs";
import { labels, locale, msg, t } from "../i18n";
import type { UpdateMode, UpdateState } from "../types";
import { updateModes } from "../types";
import { isAppControlMessage, openSecuritySettings } from "../security";
import { HintCard } from "../HintCard";
import { autoUpdateDelay, autoUpdateNote, releaseNotesBlocks, updateAvailable, updateModeOf, type NotesBlock } from "./updatePolicy";

/** Release notes from GitHub (English Markdown) as plain text: headings, lists and paragraphs, no links or HTML. */
function ReleaseNotes({ markdown }: { markdown: string }) {
  const groups: NotesBlock[][] = [];
  for (const block of releaseNotesBlocks(markdown)) {
    const last = groups[groups.length - 1];
    if (block.kind === "item" && last?.[0].kind === "item") last.push(block); else groups.push([block]);
  }
  return <div className="update-notes-text" lang="en">
    {groups.map((group, i) => group[0].kind === "heading" ? <h4 key={i}>{group[0].text}</h4>
      : group[0].kind === "item" ? <ul key={i}>{group.map((item, j) => <li key={j}>{item.text}</li>)}</ul>
      : <p key={i}>{group[0].text}</p>)}
  </div>;
}

export { autoUpdateDelay, autoUpdateNote, autoUpdateReady, autoUpdateWaitingUntil, updateAvailable, updateFailed, updateModeOf } from "./updatePolicy";
export const updateBusy = (u?: UpdateState) => !!u && ["downloading", "verifying", "installing"].includes(u.status);
const busy = (u?: UpdateState) => u?.status === "checking" || updateBusy(u);

export const updateModeNames: Record<UpdateMode, string> = labels({ auto: msg("Automatisch"), manual: msg("Manuell") });
export function updateModeDetail(mode: UpdateMode, perUser = true): string {
  switch (mode) {
    case "auto": return t("Neue Versionen werden im Hintergrund geladen und frühestens 3 Stunden nach Erscheinen nach einem Hinweis mit 60 Sekunden Countdown installiert, nie während eines Spiels. Mit „Später“ wartet das Update 6 Stunden.")
      + (perUser ? "" : t(" Bei einer Installation für alle Benutzer fragt Windows dabei um Erlaubnis; der Countdown beginnt deshalb nur, wenn gerade jemand am PC ist."));
    case "manual": return t("Neue Versionen werden im Hintergrund geladen. Danach erinnert EmberDeck bei jedem Start daran; installiert wird erst, wenn du „Jetzt aktualisieren“ tippst.");
  }
}
export function updateStatusText(u?: UpdateState): string {
  if (!u) return t("Updates sind in der Browser-Vorschau nicht verfügbar.");
  switch (u.status) {
    case "checking": return t("Suche nach Updates …");
    case "current": return t("Du hast die neueste Version ({current}).", { current: u.current });
    case "available": return u.prepared === "loading"
      ? t("Version {latest} wird im Hintergrund geladen … {progress} %", { latest: u.latest ?? "", progress: u.progress ?? 0 })
      : u.prepared === "ready"
        ? t("Version {latest} ist geladen und bereit (installiert: {current}).", { latest: u.latest ?? "", current: u.current })
        : t("Version {latest} ist verfügbar (installiert: {current}).", { latest: u.latest ?? "", current: u.current });
    case "downloading": return t("Update wird geladen … {progress} %", { progress: u.progress ?? 0 });
    case "verifying": return t("Signatur und Prüfsumme werden geprüft …");
    case "installing": return t("Das Update wird installiert. EmberDeck schließt sich kurz und startet neu.");
    case "error": return u.error ? t(u.error) : t("Update-Prüfung fehlgeschlagen.");
    default: return t("Noch nicht geprüft.");
  }
}

/** Choice of the update mode (settings and setup). */
export function UpdateModeChoice({ columns = 2 }: { columns?: number }) {
  const { update } = useDeckActions();
  const profile = useProfile();
  const { app } = useDeckStatus();
  const mode = updateModeOf(profile.settings);
  return <>
    <ChoiceChips label={t("Updates")} value={mode} columns={columns} options={updateModes.map((m) => [m, updateModeNames[m]] as const)}
      onChange={(m) => update((p) => { p.settings.updateMode = m; delete p.settings.updateCheck; })} />
    <p className="muted">{updateModeDetail(mode, app?.perUser ?? true)}</p>
  </>;
}

/** What the switch "Anonyme Nutzungszahlen" says (settings, setup, what's new). */
export const usageStatsText = () => t("EmberDeck sendet alle 10 Minuten eine zufällige ID und die Versionsnummer, damit gezählt werden kann, wie viele EmberDeck nutzen. Keine Namen, Pfade, Spiele oder Einstellungen; die IP-Adresse wird nicht gespeichert.");

/** "Anonyme Nutzungszahlen" (host UsageStats, docs/PRIVACY.md). On unless switched off. "Aus" is kept twice: on this PC
 * by the host ("usage.set", outside the profile, so a profile switch, a restored backup or an import never switches it
 * on again) and in the profile. Switching it (or leaving it on in the setup) counts as being told. */
export function UsageStatsToggle() {
  const { update, run } = useDeckActions();
  const profile = useProfile();
  const [pcOn, setPcOn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void run("usage.get", {}, { quiet: true }).then((s) => { if (live && s && typeof s.on === "boolean") setPcOn(s.on); });
    return () => { live = false; };
  }, [run]);
  return <Toggle label={t("Anonyme Nutzungszahlen senden")} checked={pcOn !== false && profile.settings.usageStats !== false} detail={usageStatsText()}
    onChange={async (on) => {
      const s = await run("usage.set", { on });
      if (s && typeof s.on === "boolean") setPcOn(s.on);
      update((p) => { p.settings.usageStats = on; });
    }} />;
}

/** Countdown card before an automatic installation; "Später" lets it wait. Installs once when the time is up. */
export function AutoUpdateCard({ latest, onLater, onInstall }: { latest: string; onLater: () => void; onInstall: () => void }) {
  // Counts against a fixed deadline, so throttled timers (hidden window) cannot stretch the wait.
  const [deadline] = useState(() => Date.now() + autoUpdateDelay * 1000);
  const [left, setLeft] = useState(autoUpdateDelay);
  const started = useRef(false);
  useEffect(() => {
    const timer = window.setInterval(() => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 500);
    return () => window.clearInterval(timer);
  }, [deadline]);
  useEffect(() => {
    if (left > 0 || started.current) return;
    started.current = true;
    onInstall();
  }, [left, onInstall]);
  return <HintCard label={t("Update wird installiert")} onDismiss={onLater} actions={<>
    <button className="secondary-button" onClick={onLater}>{t("Später")}</button>
    <button className="primary-button" onClick={() => { if (!started.current) { started.current = true; onInstall(); } }}>{t("Jetzt aktualisieren")}</button>
  </>}>
    <h2>{t("Update auf {latest}", { latest })}</h2>
    <p role="timer" aria-live="off">{t("EmberDeck installiert das Update in {seconds} s und startet danach neu. Einstellungen und Dashboards bleiben erhalten.", { seconds: left })}</p>
  </HintCard>;
}

/** Full-screen "installing" screen on the panel while an update is downloaded, checked and installed: the engine runs
 *  invisibly (no setup window on the main screen), closes EmberDeck and starts it again. */
export function UpdateScreen() {
  const snapshot = useSnapshotOf("update");
  const u = snapshot.update;
  if (!updateBusy(u)) return null;
  const step = u!.status === "downloading" ? 1 : u!.status === "verifying" ? 2 : 3;
  return <div className="update-screen" role="alertdialog" aria-live="polite" aria-label={t("Update wird installiert")}>
    <div className="update-screen-mark" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} className={i === 5 ? "key" : ""} />)}</div>
    <h2>{t("Update auf {latest}", { latest: u!.latest ?? "" })}</h2>
    <p>{updateStatusText(u)}</p>
    <div className="update-screen-bar"><i style={{ width: `${u!.status === "downloading" ? Math.round((u!.progress ?? 0) * 0.6) : step === 2 ? 70 : 90}%` }} /></div>
    <small>{step === 3 ? t("Windows fragt bei einer Installation für alle Benutzer einmal um Erlaubnis. EmberDeck startet danach von selbst neu.") : t("Einstellungen und Dashboards bleiben erhalten.")}</small>
  </div>;
}

/** The "Updates" section in Hilfe & Info. */
export function UpdatesSection() {
  const { run } = useDeckActions();
  const snapshot = useSnapshotOf("update", "game");
  const profile = useProfile();
  const u = snapshot.update;
  const available = updateAvailable(u);
  const note = autoUpdateNote(u, updateModeOf(profile.settings), Date.now(), !!snapshot.game);
  return <>
    <h3>{t("Updates")}</h3>
    <p className="muted" role="status">{updateStatusText(u)}
      {u?.checkedAt && u.status !== "checking" && <> · {t("Zuletzt geprüft: {time}", { time: new Date(u.checkedAt).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) })}</>}</p>
    {u?.error && u.status !== "error" && <p className="info-box">{t(u.error)}</p>}
    {note && <p className="muted">{note}</p>}
    {available && u.notes && <details className="update-notes">
      <summary>{t("Was ist neu in {latest}?", { latest: u.latest })}</summary>
      <ReleaseNotes markdown={u.notes} />
    </details>}
    {available && !u.canInstall && <p className="muted">{t("Diese Kopie aktualisiert sich nicht selbst (portable Kopie oder eigener Datenordner). Die neue Version gibt es auf GitHub.")}</p>}
    <div className="help-actions">
      {available && u.canInstall && <button className="primary-button" disabled={busy(u) || u.prepared === "loading"} onClick={() => void run("update.install")}><Download size={18} />{t("Jetzt aktualisieren")}</button>}
      {u?.page && <button className="secondary-button" onClick={() => void run("update.page")}><ExternalLink size={18} />{t("Auf GitHub ansehen")}</button>}
      {u && <button className="secondary-button" disabled={busy(u) || u.prepared === "loading"} onClick={() => void run("update.check")}><RefreshCw size={18} />{t("Jetzt suchen")}</button>}
      {u?.error && isAppControlMessage(u.error) && <button className="secondary-button" onClick={openSecuritySettings}><ShieldAlert size={18} />{t("Details zum Windows-Schutz")}</button>}
    </div>
    <UpdateModeChoice />
    <h3>{t("Nutzungszahlen")}</h3>
    <UsageStatsToggle />
  </>;
}
