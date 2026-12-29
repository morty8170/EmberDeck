// The menu bar at the bottom: the chosen entries (dialogs and PC actions), or the layout editor's tools while editing.
// It reads the save state and the undo history itself, so App does not render for every save.
import { useRef, useState } from "react";
import { Activity, Bell, Bot, Check, Gamepad2, Grid2x2Plus, History, LayoutDashboard, Music2, Pencil, Plus, QrCode, Redo2, RotateCcw, Settings2, Trash2, Undo2, Volume2 } from "lucide-react";
import { captureState, keepsSeconds } from "../capture/captureTypes";
import { useDeckActions, useHistory, useInbox, useSaving, useSnapshot } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { openPairing } from "../devices/openDeviceCenter";
import { useDockNames } from "../dockFit";
import { GlassSurface } from "../GlassSurface";
import { t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import { powerActions } from "../PowerWidget";
import { dockLabels, dockPowerItems } from "../types";
import type { Panel } from "./panels";

export const dockIcons = {
  views: LayoutDashboard, audio: Volume2, agents: Bot, notifications: Bell, settings: Settings2,
  media: Music2, discord: DiscordLogo, hardware: Activity, shortcuts: Gamepad2,
  lock: powerActions.lock.icon, sleep: powerActions.sleep.icon, restart: powerActions.restart.icon, shutdown: powerActions.shutdown.icon,
};

export function Dock({ editing, editTitle, panel, onPanel, onDone, pageCount, onAddPage, onRemovePage, confirmRemove, session, onPower, pending, center = false, singlePage = false }: {
  editing: boolean;
  /** What is edited, the layout editor's title at the left of its bar. */
  editTitle?: string;
  /** The layout edited has exactly one page (the Standby page, standby/standbyTarget.ts): no page buttons. */
  singlePage?: boolean;
  /** The window is "Handy & Tablet" (usage "devices"): "Gerät koppeln" and "Einstellungen" instead of the entries. */
  center?: boolean;
  /** The dialog open now (its entry is marked as expanded). */
  panel: Panel;
  onPanel: (panel: Panel) => void;
  /** "Fertig": leaves the layout editor. */
  onDone: () => void;
  pageCount: number;
  onAddPage: () => void;
  /** "Seite löschen": removes the page shown (asks with a second tap when it has widgets). */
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
  // Whether seconds of a screen lie in memory ("kept"); "on": they may at any time, so the sign's place stays free and nothing in the bar moves
  // when it comes and goes.
  const clips = useSnapshot((s) => { const state = captureState(s.capture); return state && keepsSeconds(state) ? "kept" : state && state.replay.mode !== "off" && state.replay.holds > 0 ? "on" : ""; });
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // Names only while all of them fit (dockFit.ts).
  const dockRef = useRef<HTMLDivElement>(null);
  const names = useDockNames(dockRef, `${editTitle}|${center}|${pageCount}|${singlePage}|${profile.settings.dockItems.join()}|${profile.settings.language}|${profile.settings.fontScale}|${profile.settings.uiScale}`, editing);
  return <GlassSurface ref={dockRef} className={`top-actions deck-dock glass-container ${editing ? "edit-bar" : ""} ${names}${clips && " clips-on"}`} role="navigation" aria-label={t("Hauptaktionen")} data-tour="dock">
    {editing ? <>
      {/* What this is, and that nothing has to be saved. */}
      <span className="edit-title"><Pencil size={18} aria-hidden="true"/><span><strong>{editTitle ?? t("Layout anpassen")}</strong><span className={`save-status ${saving==="Nicht gespeichert"?"error":""}`}>{t(saving)}</span></span></span>
      <button className="touch-action edit-minor" aria-label={t("Rückgängig")} disabled={!history.past.length} onClick={undo}><Undo2 size={22}/><span>{t("Rückgängig")}</span></button>
      <button className="touch-action edit-minor" aria-label={t("Wiederholen")} disabled={!history.future.length} onClick={redo}><Redo2 size={22}/><span>{t("Wiederholen")}</span></button>
      {/* Back to the Start pages as they were when editing began (second tap within 3.5 s confirms). */}
      <button className={`touch-action edit-minor ${confirmDiscard?"danger-action":""}`} aria-label={confirmDiscard?t("Alle Änderungen wirklich verwerfen"):t("Alle Änderungen dieser Bearbeitung verwerfen")}
        disabled={!session.changed} onClick={()=>{ if (!confirmDiscard) { setConfirmDiscard(true); window.setTimeout(()=>setConfirmDiscard(false),3500); return; } setConfirmDiscard(false); session.discard(); }}>
        <RotateCcw size={22}/><span>{confirmDiscard?t("Wirklich?"):t("Verwerfen")}</span></button>
      <button className="touch-action" data-tour="add-widget" aria-label={t("Widget hinzufügen")} onClick={()=>onPanel("library")}><Plus size={23}/><span>Widget</span></button>
      {!singlePage&&<button className="touch-action" aria-label={t("Seite hinzufügen")} disabled={pageCount>=12} onClick={onAddPage}><Grid2x2Plus size={22}/><span>{t("Seite")}</span></button>}
      {!singlePage&&pageCount>1&&<button className={`touch-action ${confirmRemove?"danger-action":""}`} aria-label={confirmRemove?t("Seite wirklich löschen"):t("Seite löschen")}
        onClick={onRemovePage}>
        <Trash2 size={22}/><span>{confirmRemove?t("Wirklich?"):t("Seite löschen")}</span></button>}
      <button className="touch-action primary-action" aria-label={t("Fertig")} onClick={onDone}><Check size={23}/><span>{t("Fertig")}</span></button>
    </> : center ? <>
      <button className="touch-action" aria-label={t("Gerät koppeln")} onClick={openPairing}><QrCode size={23}/><span>{t("Gerät koppeln")}</span></button>
      <button className="touch-action" aria-label={dockLabels.settings} aria-expanded={panel === "settings"} onClick={() => onPanel("settings")}>
        <Settings2 size={23}/><span>{dockLabels.settings}</span>
        {saving === "Nicht gespeichert" && <span className="badge save-failed" role="status" title={t("Nicht gespeichert")} aria-label={t("Nicht gespeichert")}>!</span>}
      </button>
    </> : profile.settings.dockItems.map(item => {
      const Icon = dockIcons[item];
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
    {/* Everybody at the deck can see that something is being kept, on every page; the settings have the switch. */}
    {clips === "kept" && <button className="clip-sign" aria-label={t("Die letzten Sekunden werden bereitgehalten. Zu den Einstellungen „Aufnahme“")} onClick={() => openSettingsTab("capture")}><History aria-hidden="true" /></button>}
  </GlassSurface>;
}
