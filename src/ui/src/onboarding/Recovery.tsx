// Shown when the saved profile exists but cannot be read. Nothing is saved until the person picks a way out,
// so the unreadable file is never silently replaced by defaults.
import { useEffect, useState } from "react";
import { FileUp, History, RefreshCw, TriangleAlert, UserRound, Wand2 } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { Dialog } from "../dialogs";
import { loadRepairedProfile, profileErrorText } from "../profile";
import type { ProfileSlotList, SavedProfile } from "../commands";
import { firstRunProfile } from "./state";
import { displaySlotName } from "../slotNames";
import { language, t } from "../i18n";
import { notOnPhone } from "../notOnPhone";

/** Only for a file from elsewhere. Should it not load, nothing of the file is taken over: never without its marks. */
const fileMarks = notOnPhone("onboarding/fileMarks.ts", () => import("./fileMarks"));

type Slots = ProfileSlotList;

/** Every way back in one place: the previous version of the file, the daily backups, the other profiles and a file. */
export function LoadErrorDialog({ reason }: { reason: string }) {
  const { run, replace, clearLoadError, toast, fileDone } = useDeckActions();
  const [backups, setBackups] = useState<{ id: string }[] | null>(null);
  const [slots, setSlots] = useState<Slots["items"]>([]);
  useEffect(() => {
    void run("backups.list").then((list) => setBackups(Array.isArray(list) ? list : []));
    void run("profiles.list").then((list) => setSlots(list ? list.items.filter((item) => item.id !== list.active) : []));
  }, [run]);
  // The unreadable file is copied to a name that is never rotated before anything replaces it.
  const preserve = async () => { const kept = await run("profile.preserve"); return kept !== undefined; };
  /** Reads a state, keeps the unreadable file, then loads the state tolerantly. A file from elsewhere asks before its
   *  actions run, like any import; its keyboard shortcuts come switched off, because a key press asks nobody (an ordinary import
   *  keeps those of this PC, which cannot be read here). */
  const take = async (read: () => Promise<SavedProfile | null | undefined>, done: (repairs: number) => string, imported = false) => {
    const saved = await read();
    if (!saved) return;
    if (!(await preserve())) return;
    try {
      const { profile, repairs } = loadRepairedProfile(saved), marks = imported ? await fileMarks() : null;
      const keys = imported && profile.settings.hotkeys?.enabled ? profile.settings.hotkeys : undefined;
      if (keys) keys.enabled = false;
      if (!replace(marks ? marks.markImportedActions(profile) : profile)) return;
      clearLoadError();
      toast(done(repairs.length) + (keys ? ` ${t("Tastenkürzel daraus sind ausgeschaltet.")}` : ""));
    }
    catch (error) { toast(t("Auch diese Sicherung ist nicht lesbar: {message}", { message: profileErrorText(error) })); }
  };
  const takeFile = async () => {
    const read = await run("profile.import");
    if (!read) return;
    await take(async () => read.data, (count) => repaired(t("Profil aus der Datei übernommen. Shortcuts daraus fragen beim ersten Start einmal."), count), true);
    fileDone(read.file);
  };
  const repaired = (text: string, count: number) => count ? `${text} ${t("{count} ungültige Einträge wurden ausgelassen oder auf den Standard gesetzt.", { count })}` : text;
  const restore = (day: string) => take(() => run("backups.read", { day }), (count) => count
    ? t("Sicherung vom {day} wiederhergestellt; {count} ungültige Einträge wurden ausgelassen oder auf den Standard gesetzt.", { day, count })
    : t("Sicherung vom {day} wiederhergestellt.", { day: day }));
  // A decision is needed: no X, Escape or tap beside it, and the default dashboard behind it stays dark.
  return <Dialog icon={<TriangleAlert size={24} />} title={t("Profil konnte nicht gelesen werden")} subtitle={t("Bis du dich entscheidest, speichert EmberDeck nichts.")} onClose={() => undefined}
    closable={false} backdropClassName="blocking-backdrop" className="recovery-dialog">
    <p className="info-box">{t(reason)}</p>
    <h3>{t("Sicherung wiederherstellen")}</h3>
    {backups === null ? <p className="muted">{t("Sicherungen werden gesucht …")}</p>
      : <div className="help-actions">
        <button className="secondary-button" onClick={() => void take(() => run("profile.backup.read"), (count) => repaired(t("Vorversion wiederhergestellt."), count))}>
          <History size={18} />{t("Vorversion (letztes Speichern davor)")}</button>
        {backups.slice(0, 14).map((b) => <button key={b.id} className="secondary-button" onClick={() => void restore(b.id)}><History size={18} />{t("Stand vom")}{" "}{b.id}</button>)}
      </div>}
    {backups?.length === 0 && <p className="muted">{t("Keine automatische Sicherung vorhanden.")}</p>}
    {slots.length > 0 && <>
      <h3>{t("Anderes Profil übernehmen")}</h3>
      <p className="muted">{t("Lädt eine Kopie dieses Profils als aktuelle Einrichtung; das Profil selbst bleibt.")}</p>
      <div className="help-actions">{slots.map((slot) => <button key={slot.id} className="secondary-button"
        onClick={() => void take(() => run("profiles.read", { id: slot.id }), (count) => repaired(t("Profil „{name}“ übernommen.", { name: displaySlotName(slot) }), count))}>
        <UserRound size={18} />{displaySlotName(slot)}</button>)}</div>
    </>}
    <h3>{t("Aus Datei")}</h3>
    <div className="help-actions">
      <button className="secondary-button" onClick={() => void takeFile()}>
        <FileUp size={18} />{t("Datei importieren …")}</button>
    </div>
    <h3>{t("Neu beginnen")}</h3>
    <p className="muted">{t("Startet die Einrichtung mit einem neuen Profil. Die nicht lesbare Datei wird vorher als „profile.unreadable-…json“ im Datenordner aufbewahrt.")}</p>
    <div className="help-actions">
      <button className="primary-button" onClick={async () => { if (!(await preserve())) return; if (replace(firstRunProfile(language()))) clearLoadError(); }}><Wand2 size={18} />{t("Neu einrichten")}</button>
    </div>
  </Dialog>;
}

/** The interface could not finish its start ("init" failed). The saved profile is probably fine, so this offers no
 * backups and no "Start over" – only loading the interface again. Until then nothing is saved. */
export function InitErrorDialog({ reason }: { reason: string }) {
  return <Dialog icon={<TriangleAlert size={24} />} title={t("EmberDeck konnte nicht vollständig starten")} subtitle={t("Bis zum Neuladen speichert EmberDeck nichts, damit dein Profil nicht überschrieben wird.")} onClose={() => undefined}
    closable={false} backdropClassName="blocking-backdrop" className="recovery-dialog">
    <p className="info-box">{t(reason)}</p>
    <div className="help-actions">
      <button className="primary-button" onClick={() => window.location.reload()}><RefreshCw size={18} />{t("Erneut laden")}</button>
    </div>
  </Dialog>;
}
