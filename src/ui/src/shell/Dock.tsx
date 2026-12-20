// The menu bar at the bottom: the chosen entries (dialogs and PC actions), or the layout editor's tools while editing.
// It reads the save state and the undo history itself, so App does not render for every save.
import { useRef, useState } from "react";
import { Activity, Bell, Bot, Check, Gamepad2, LayoutDashboard, Music2, Plus, QrCode, Redo2, RotateCcw, Settings2, Trash2, Undo2, Volume2 } from "lucide-react";
import { useDeckActions, useHistory, useInbox, useSaving } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { openPairing } from "../devices/openDeviceCenter";
import { useDockIconsOnly } from "../dockFit";
import { GlassSurface } from "../GlassSurface";
import { t } from "../i18n";
import { powerActions } from "../PowerWidget";
import { dockLabels, dockPowerItems } from "../types";
import type { Panel } from "./panels";

export function Dock({ editing, panel, onPanel, onDone, pageCount, onAddPage, onRemovePage, confirmRemove, session, onPower, pending, center = false, singlePage = false }: {
  editing: boolean;
  /** The layout edited has exactly one page (the Standby page, standby/standbyTarget.ts): no page buttons. */
  singlePage?: boolean;
  /** The window is the device centre (usage "devices"): "Gerät koppeln" and "Einstellungen" instead of the entries. */
  center?: boolean;
  /** The dialog open now (its entry is marked as expanded). */
  panel: Panel;
  onPanel: (panel: Panel) => void;
  /** "Fertig": leaves the layout editor. */
  onDone: () => void;
  pageCount: number;
  onAddPage: () => void;
  /** "Löschen": removes the page shown (asks with a second tap when it has widgets). */
  onRemovePage: () => void;
  confirmRemove: boolean;
  /** The editing session: whether something changed, and "Verwerfen" (editSession.ts). */
  session: { changed: boolean; discard: () => void };
  /** PC actions ask first like the tiles do. */
  onPower: (action: typeof dockPowerItems[number]) => void;
  /** Approvals waiting (badge on the KI-Center). */
  pending: number;
}) {
  const { undo, redo } = useDeckActions();
  const history = useHistory();
  const profile = history.present;
  const saving = useSaving();
  const { notifications } = useInbox();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // Names only while all of them fit (dockFit.ts).
  const dockRef = useRef<HTMLDivElement>(null);
  const dockCompact = useDockIconsOnly(dockRef, `${editing}|${center}|${pageCount}|${singlePage}|${profile.settings.dockItems.join()}|${profile.settings.language}|${profile.settings.fontScale}|${profile.settings.uiScale}`);
  return <GlassSurface ref={dockRef} className={`top-actions deck-dock glass-container${dockCompact ? " icons-only" : ""}`} role="navigation" aria-label={t("Hauptaktionen")} data-tour="dock">
    {editing ? <>
      <span className={`save-status ${saving==="Nicht gespeichert"?"error":""}`}>{t(saving)}</span>
      <button className="touch-action" aria-label={t("Rückgängig")} disabled={!history.past.length} onClick={undo}><Undo2 size={22}/></button>
      <button className="touch-action" aria-label={t("Wiederholen")} disabled={!history.future.length} onClick={redo}><Redo2 size={22}/></button>
      {/* Back to the Start pages as they were when editing began (second tap within 3.5 s confirms). */}
      <button className={`touch-action ${confirmDiscard?"danger-action":""}`} aria-label={confirmDiscard?t("Alle Änderungen wirklich verwerfen"):t("Alle Änderungen dieser Bearbeitung verwerfen")}
        disabled={!session.changed} onClick={()=>{ if (!confirmDiscard) { setConfirmDiscard(true); window.setTimeout(()=>setConfirmDiscard(false),3500); return; } setConfirmDiscard(false); session.discard(); }}>
        <RotateCcw size={22}/><span>{confirmDiscard?t("Wirklich?"):t("Verwerfen")}</span></button>
      <button className="touch-action" data-tour="add-widget" aria-label={t("Widget hinzufügen")} onClick={()=>onPanel("library")}><Plus size={23}/><span>Widget</span></button>
      {!singlePage&&<button className="touch-action" aria-label={t("Seite hinzufügen")} disabled={pageCount>=12} onClick={onAddPage}><LayoutDashboard size={22}/><span>{t("Seite")}</span></button>}
      {!singlePage&&pageCount>1&&<button className={`touch-action ${confirmRemove?"danger-action":""}`} aria-label={confirmRemove?t("Seite wirklich löschen"):t("Seite löschen")}
        onClick={onRemovePage}>
        <Trash2 size={22}/><span>{confirmRemove?t("Wirklich?"):t("Löschen")}</span></button>}
      <button className="touch-action primary-action" aria-label={t("Fertig")} onClick={onDone}><Check size={23}/><span>{t("Fertig")}</span></button>
    </> : center ? <>
      <button className="touch-action" aria-label={t("Gerät koppeln")} onClick={openPairing}><QrCode size={23}/><span>{t("Gerät koppeln")}</span></button>
      <button className="touch-action" aria-label={dockLabels.settings} aria-expanded={panel === "settings"} onClick={() => onPanel("settings")}>
        <Settings2 size={23}/><span>{dockLabels.settings}</span>
        {saving === "Nicht gespeichert" && <span className="badge save-failed" role="status" title={t("Nicht gespeichert")} aria-label={t("Nicht gespeichert")}>!</span>}
      </button>
    </> : profile.settings.dockItems.map(item => {
      const icons = { views: LayoutDashboard, audio: Volume2, agents: Bot, notifications: Bell,
        settings: Settings2, media: Music2, discord: DiscordLogo, hardware: Activity, shortcuts: Gamepad2,
        lock: powerActions.lock.icon, sleep: powerActions.sleep.icon, restart: powerActions.restart.icon, shutdown: powerActions.shutdown.icon };
      const Icon = icons[item];
      const power = (dockPowerItems as readonly string[]).includes(item);
      return <button key={item} className={`touch-action${power ? ` dock-power power-${item}` : ""}`} aria-label={dockLabels[item]}
        aria-expanded={power ? undefined : panel === item} onClick={() => power ? onPower(item as typeof dockPowerItems[number]) : onPanel(item as Panel)}>
        <Icon size={23}/><span>{dockLabels[item]}</span>
        {item === "agents" && pending > 0 && <span className="badge">{pending}</span>}
        {item === "notifications" && notifications.some(n => !n.read) && <span className="unread-dot"/>}
        {/* Saving fails (full disk, rights): stays visible until a save works again, not only while editing. */}
        {item === "settings" && saving === "Nicht gespeichert" && <span className="badge save-failed" role="status" title={t("Nicht gespeichert")} aria-label={t("Nicht gespeichert")}>!</span>}
      </button>;
    })}
  </GlassSurface>;
}
