// Shown when the saved profile exists but cannot be read. Nothing is saved until the person picks a way out,
// so the unreadable file is never silently replaced by defaults.
import { useEffect, useState } from "react";
import { History, RefreshCw, Wand2 } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { Dialog } from "../dialogs";
import { loadRepairedProfile } from "../profile";
import type { Profile } from "../types";
import { firstRunProfile } from "./state";
import { language, t } from "../i18n";

export function LoadErrorDialog({ reason }: { reason: string }) {
  const { run, replace, clearLoadError, toast } = useDeckActions();
  const [backups, setBackups] = useState<{ id: string }[] | null>(null);
  useEffect(() => { void run<{ id: string }[]>("backups.list").then((list) => setBackups(Array.isArray(list) ? list : [])); }, [run]);
  // The unreadable file is copied to a name that is never rotated before anything replaces it.
  const preserve = async () => { const kept = await run<{ file: string | null }>("profile.preserve"); return kept !== undefined; };
  const restore = async (day: string) => {
    const saved = await run<Profile>("backups.read", { day });
    if (!saved || !(await preserve())) return;
    try {
      const { profile, repairs } = loadRepairedProfile(saved);
      if (!replace(profile)) return;
      clearLoadError();
      toast(repairs.length
        ? t("Sicherung vom {day} wiederhergestellt; {count} ungültige Einträge wurden ausgelassen oder auf den Standard gesetzt.", { day, count: repairs.length })
        : t("Sicherung vom {day} wiederhergestellt.", { day: day }));
    }
    catch (error) { toast(t("Auch diese Sicherung ist nicht lesbar: {message}", { message: t((error as Error).message) })); }
  };
  return <Dialog title={t("Profil konnte nicht gelesen werden")} subtitle={t("Bis du dich entscheidest, speichert EmberDeck nichts.")} onClose={() => undefined}>
    <p className="info-box">{t(reason)}</p>
    <h3>{t("Sicherung wiederherstellen")}</h3>
    {backups === null ? <p className="muted">{t("Sicherungen werden gesucht …")}</p>
      : backups.length ? <div className="help-actions">{backups.slice(0, 5).map((b) => <button key={b.id} className="secondary-button" onClick={() => void restore(b.id)}><History size={18} />{t("Stand vom")}{" "}{b.id}</button>)}</div>
      : <p className="muted">{t("Keine automatische Sicherung vorhanden.")}</p>}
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
  return <Dialog title={t("EmberDeck konnte nicht vollständig starten")} subtitle={t("Bis zum Neuladen speichert EmberDeck nichts, damit dein Profil nicht überschrieben wird.")} onClose={() => undefined}>
    <p className="info-box">{t(reason)}</p>
    <div className="help-actions">
      <button className="primary-button" onClick={() => window.location.reload()}><RefreshCw size={18} />{t("Erneut laden")}</button>
    </div>
  </Dialog>;
}
