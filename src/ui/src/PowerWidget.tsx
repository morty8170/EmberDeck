// PC actions as tiles: one action per widget, or the whole group. Actions that end the session ask first.
import { useCallback, useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Lock, LogOut, Moon, MonitorOff, Power, RotateCcw, Snowflake } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { ConfirmActions, Dialog } from "./dialogs";
import { DeckTile } from "./widgets";
import type { Widget } from "./types";
import { fitTiles } from "./tiles";
import type { PowerAction } from "./power";
import { localize, msg, t } from "./i18n";
import { hostRole } from "./transport";
import { lazyPart } from "./lazyPart";
import { useControlStyle } from "./widgets/direct/controlStyle";
import { powerGroupNormalSize } from "./widgets/pcDirect";

// Every action that locks, sleeps, ends or restarts the session asks first, wherever it is started (tile, PC controls,
// menu bar, widget builder). Only "screens off" runs at once: any input brings the screens back.
export const powerActions = {
  lock: { title: msg("Sperren"), state: msg("Windows sperren"), icon: Lock, confirm: true },
  sleep: { title: msg("Energiesparen"), state: msg("PC schlafen legen"), icon: Moon, confirm: true },
  displayoff: { title: msg("Bildschirme aus"), state: msg("Bis zur nächsten Eingabe"), icon: MonitorOff, confirm: false },
  hibernate: { title: msg("Ruhezustand"), state: msg("Sitzung auf Festplatte"), icon: Snowflake, confirm: true },
  logoff: { title: msg("Abmelden"), state: msg("Windows-Sitzung beenden"), icon: LogOut, confirm: true },
  restart: { title: msg("Neu starten"), state: msg("PC neu starten"), icon: RotateCcw, confirm: true },
  shutdown: { title: msg("Herunterfahren"), state: msg("PC ausschalten"), icon: Power, confirm: true },
} as const satisfies Record<PowerAction, { title: string; state: string; icon: ComponentType; confirm: boolean }>;
for (const action of Object.values(powerActions)) localize(action, ["title", "state"]);
/** Subtitle of the confirmation: locking keeps everything open, the others may lose unsaved work. */
export const powerSubtitle = (action: PowerAction) => action === "lock"
  ? t("Programme bleiben geöffnet; zum Entsperren brauchst du dein Windows-Passwort oder deine PIN.")
  : action === "sleep" || action === "hibernate"
    ? t("Laufende Downloads, Spiele und Anrufe werden unterbrochen.")
    : t("Nicht gespeicherte Arbeit in anderen Programmen kann verloren gehen.");
export const powerNeedsConfirm = (action: string) => action in powerActions && powerActions[action as PowerAction].confirm;

/** The group shows these six; hibernate only as a single tile (often switched off in Windows). */
const groupActions: PowerAction[] = ["lock", "sleep", "displayoff", "logoff", "restart", "shutdown"];
/** Shorter names for narrow tiles in a group, used only when the full one does not fit on one line (long German words
 * broke mid-word, "Energiespar-en"; the browser has no German hyphenation). The confirmation keeps the full name. */
const shortTitles: Partial<Record<PowerAction, string[]>> = {
  sleep: [msg("Ruhe")], displayoff: [msg("Anzeige aus")], restart: [msg("Neustart")], shutdown: [msg("Ausschalten"), msg("Aus")],
};

/** A tile grid that arranges any number of tiles to fill its card (no half tile, no empty column). */
export function TileGrid({ count, className = "", probe, children }: { count: number; className?: string; children: ReactNode;
  /** Also points at the grid (e.g. for useControlStyle, which finds the card from it). */
  probe?: RefObject<HTMLDivElement | null> }) {
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(() => fitTiles(count, 0, 0));
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const measure = () => setFit(fitTiles(count, el.clientWidth, el.clientHeight));
    measure();
    const observer = new ResizeObserver(measure); observer.observe(el);
    return () => observer.disconnect();
  }, [count]);
  const attach = useCallback((el: HTMLDivElement | null) => { box.current = el; if (probe) probe.current = el; }, [probe]);
  return <div ref={attach} className={`tile-grid fitted ${className}`}
    style={{ gridTemplateColumns: `repeat(${fit.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${fit.rows}, minmax(0, 1fr))` } as CSSProperties}>{children}</div>;
}

/** Power tiles with their confirmation dialog, for the PC actions widget and the PC controls. On a phone or tablet with
 * the grant "PC-Aktionen" (R42; the gate shows the widget only then) the same tiles ask the same questions there, and
 * the device says that the PC got it; the device centre's preview shows them but never sends one. */
export function usePowerTiles() {
  const { run, toast } = useDeckActions();
  const [ask, setAsk] = useState<PowerAction | null>(null);
  const send = (action: PowerAction) => {
    const role = hostRole();
    if (role === "preview") return;
    void Promise.resolve(run("power.action", { action })).then((done) => {
      if (role !== "remote") return;
      // Windows refused it (hibernate switched off, for example): the device says so instead of nothing.
      if (done === true) toast(t("„{action}“ am PC ausgelöst.", { action: powerActions[action].title }));
      else if (done === false) toast(t("Aktion fehlgeschlagen."));
    });
  };
  const start = (action: PowerAction) => powerActions[action].confirm ? setAsk(action) : send(action);
  const tile = (action: PowerAction, solo = false) => {
    const a = powerActions[action];
    return <DeckTile key={action} icon={a.icon} title={a.title} short={solo ? undefined : shortTitles[action]?.map((s) => t(s))} state={a.state} solo={solo} className={`power-${action}`} onClick={() => start(action)} />;
  };
  const dialog = ask && <Dialog title={`${powerActions[ask].title}?`} subtitle={powerSubtitle(ask)} onClose={() => setAsk(null)}>
    <ConfirmActions label={powerActions[ask].title} danger
      onCancel={() => setAsk(null)} onConfirm={() => { const action = ask; setAsk(null); send(action); }} />
  </Dialog>;
  return { tile, dialog, start };
}

export function PowerWidget({ widget }: { widget: Widget }) {
  const { tile, dialog } = usePowerTiles();
  const single = widget.config.powerAction;
  // The group on a phone or tablet card too small for six named tiles: what fits, the rest behind "+N" (each still asks
  // first). A single tile and the panel stay as they are.
  const probe = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("power", probe, powerGroupNormalSize) === "direct" && !single;
  return <>
    {single ? tile(single, true)
      : direct ? <div ref={probe} className="direct-tiles"><FittedTiles title={t("PC-Aktionen")} items={groupActions.map((a) => tile(a))} /></div>
        : <TileGrid count={groupActions.length} className="power-grid" probe={probe}>{groupActions.map((a) => tile(a))}</TileGrid>}
    {dialog}
  </>;
}
/** Tiles that fit a card with the rest behind "+N" (PcControlDirect.tsx, loaded only on a device). */
const FittedTiles = lazyPart(() => import("./widgets/PcControlDirect").then((m) => m.FittedTiles), { frame: () => null });
