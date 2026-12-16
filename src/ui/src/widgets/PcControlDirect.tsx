// The PC controls with the direct controls on a phone or tablet (lane L9p, "Das Ding selbst ist der Knopf"): loaded only
// where a card uses them (Controls.tsx, SystemWidgets.tsx, PowerWidget.tsx decide with useControlStyle), never on the PC's
// panel.
//
// - Brightness and volume: drag on the tile = the value (the tile fills like the iPhone's control centre; up and down on
//   a card, sideways in the sheet, whose body scrolls up and down); a tap opens every monitor or the mixer. The value
//   under the surface is a real slider (arrow keys, screen readers).
// - "Nicht stören" and the OLED protection: a tap switches (Controls.tsx, DeviceOled.tsx with `direct`).
// - Power plan: a tap goes to the next plan of the card (its name stays visible), a long press or the small list button
//   opens all plans in the sheet.
// - PC actions keep their question (PowerWidget.tsx usePowerTiles); nothing irreversible runs on a gesture.
// - What does not fit the card becomes "+N" and opens the sheet with every tile (the only place that scrolls).
// Each control checks the device's right before it sends (pcDirect.ts useDirectGuard); the preview never sends.
import { useEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { List, LoaderCircle, SlidersHorizontal, Sun, Volume2, VolumeX, Zap } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { t } from "../i18n";
import { mixerSelection } from "../mixer";
import { TileGrid, usePowerTiles } from "../PowerWidget";
import { PlanList, planIcon, usePowerPlans } from "../SystemWidgets";
import type { ControlTile, Widget } from "../types";
import { defaultControlTiles } from "../types";
import { DeviceMixerSheet } from "./Audio";
import { BrightnessSheet, useBrightnessTile } from "./Brightness";
import { DndTile, MicTile, OledWidget, RefusedPowerTile, usePcActionsHeld } from "./Controls";
import { PlusChip, useFitCount } from "./direct/PlusChip";
import { useDirectGesture } from "./direct/useDirectGesture";
import { useDirectGuard } from "./pcDirect";
import { UnderSheet, useUnderSheet } from "./pcDirectCover";
import { useInSheet, WidgetSheet } from "./sheet/WidgetSheet";
import "./pcControlDirect.css";

/** The smallest place of a direct tile in a card (CSS px; 44 px touch targets with room for the icon) and the gap. */
const PLACE = { width: 64, height: 64 } as const;
/** In a card lower than one place (a phone turned in a browser: 56 px) a row of finger-high tiles, their icons alone
 * (tiles.css; the names stay the tiles' names) – instead of "+N" alone (fit fix FF4). */
const FLAT_PLACE = { width: 64, height: 44 } as const;
const GAP = 8;

/** Tiles in a card: as many as fit, the last place "+N" for the rest; the sheet holds every tile. While the sheet is
 * open the card's tiles stay in place (no jump behind the sheet) but rest: the sheet's copies read (pcDirectCover.ts). */
export function FittedTiles({ title, icon, items }: { title: string; icon?: ReactNode; items: ReactElement[] }) {
  const box = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const roomy = useFitCount(box, PLACE, GAP, items.length);
  const flat = useFitCount(box, FLAT_PLACE, GAP, items.length);
  const { shown, hidden } = roomy.capacity > 0 || flat.capacity === 0 ? roomy : flat;
  return <div ref={box} className="direct-fit">
    <TileGrid count={shown + (hidden > 0 ? 1 : 0)} className="direct-grid">
      <UnderSheet.Provider value={open}>{items.slice(0, shown)}</UnderSheet.Provider>
      {hidden > 0 && <PlusChip ref={more} count={hidden} onOpen={() => setOpen(true)} />}
    </TileGrid>
    {open && <WidgetSheet title={title} icon={icon} returnFocus={more} onClose={() => setOpen(false)}>
      <div className="direct-sheet-tiles">{items}</div>
    </WidgetSheet>}
  </div>;
}

/** The PC controls card with the direct controls: its chosen tiles, the direct ones where the content is the control. */
export function DirectControls({ widget, onOpen }: { widget: Widget; onOpen?: () => void }) {
  const tiles = widget.config.controlTiles ?? defaultControlTiles;
  const { tile, dialog } = usePowerTiles();
  const pcActions = usePcActionsHeld();
  const render = (id: ControlTile): ReactElement => {
    switch (id) {
      case "volume": return <DirectVolumeTile key={id} onOpen={onOpen} />;
      case "oled": return <OledWidget key={id} widget={widget} compact direct />;
      case "mic": return <MicTile key={id} />;
      case "dnd": return <DndTile key={id} direct />;
      case "powerplan": return <DirectPlan key={id} />;
      case "brightness": return <DirectBrightnessTile key={id} />;
      default: return pcActions ? tile(id) : <RefusedPowerTile key={id} action={id} />;
    }
  };
  return <><FittedTiles title={t("PC-Steuerung")} icon={<SlidersHorizontal size={20} />} items={tiles.map(render)} />{dialog}</>;
}

/** A tile whose content is a value (0–100): drag = the value, tap = `onOpen`. The surface is a role-less wrapper, the
 * slider and the button are siblings in it (README). `value` null: nothing to drag (not read, not adjustable).
 * `allowed` false (the device lacks the right, or the preview): the fill stays where it is and `onRefused` says why as
 * soon as the value would move – once per drag or key press, not first at the release. */
function DirectLevelTile({ icon: Icon, title, state, value, label, sliderLabel, disabled = false, allowed, onRefused, onOpen, onCommit }: {
  icon: ComponentType<{ size?: number; strokeWidth?: number }>; title: string; state: string; value: number | null; label: string; sliderLabel: string;
  disabled?: boolean; allowed: boolean; onRefused: () => void; onOpen: () => void; onCommit: (value: number) => void;
}) {
  const inSheet = useInSheet();
  const refused = useRef(false);
  const g = useDirectGesture({ onTap: onOpen, label, disabled,
    drag: value === null ? undefined : { axis: inSheet ? "x" : "y", value, min: 0, max: 100, step: 5, label: sliderLabel,
      valueText: (v) => t("{v} Prozent", { v }),
      onChange: () => { if (!allowed && !refused.current) { refused.current = true; onRefused(); } },
      onCommit: (next) => { refused.current = false; if (allowed) onCommit(next); } } });
  const moving = allowed ? g.dragValue : null;
  const shown = moving ?? value ?? 0;
  return <div className={`deck-tile direct-level${moving !== null ? " dragging" : ""}`} data-axis={inSheet ? "x" : "y"} {...g.surface}
    style={{ ...g.surface.style, "--level": `${shown}%` } as CSSProperties}>
    {g.slider && <div className="direct-level-fill" {...g.slider} {...(allowed ? {} : { "aria-valuenow": value ?? 0 })} />}
    <button className="direct-level-open" {...g.button}>
      <span className="deck-tile-inner"><span className="deck-tile-icon"><Icon strokeWidth={1.8} /></span>
        <span className="deck-tile-text"><strong>{title}</strong><small>{moving !== null ? `${moving} %` : state}</small></span></span>
    </button>
  </div>;
}

/** The main monitor's brightness: drag on the tile; a tap opens every monitor (Brightness.tsx's sheet). */
function DirectBrightnessTile() {
  const [open, setOpen] = useState(false);
  const { monitors, levels, read, set, main, level, state } = useBrightnessTile(open, useUnderSheet());
  const guard = useDirectGuard();
  return <>
    <DirectLevelTile icon={Sun} title={t("Helligkeit")} state={state} value={typeof level === "number" ? level : null} disabled={!main}
      label={t("Helligkeit {state}, für jeden Monitor einstellen", { state })} sliderLabel={t("Helligkeit von {name}", { name: main?.label ?? "" })}
      allowed={guard.may("pcControl")} onRefused={() => guard.refuse("display.brightness")}
      onOpen={() => setOpen(true)} onCommit={(value) => { if (main && guard("display.brightness", "pcControl")) set(main.id, value); }} />
    {open && monitors && <BrightnessSheet monitors={monitors} levels={levels} read={read} set={set} onClose={() => setOpen(false)} />}
  </>;
}

/** A change stays on the tile until Windows confirms it (at most this long), as the volume widget does. */
const VOLUME_HOLD_MS = 1500;
/** The default output's volume: drag on the tile (tier "Bedienen"); a tap opens the mixer sheet. */
function DirectVolumeTile({ onOpen }: { onOpen?: () => void }) {
  const { run } = useDeckActions();
  const profile = useProfile();
  const output = useSnapshot((s) => s.audio?.devices.find((d) => d.active && d.flow === "Render"));
  const guard = useDirectGuard();
  const [sheet, setSheet] = useState(false);
  const [draft, setDraft] = useState<number | null>(null);
  useEffect(() => { setDraft(null); }, [output?.volume, output?.mute]);
  useEffect(() => {
    if (draft === null) return;
    const timer = window.setTimeout(() => setDraft(null), VOLUME_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [draft]);
  const pct = draft ?? (output ? Math.round(output.volume * 100) : null);
  const muted = draft === null && !!output?.mute;
  const state = !output ? t("Kein Gerät") : muted ? t("Stumm") : `${pct} %`;
  return <>
    <DirectLevelTile icon={muted ? VolumeX : Volume2} title={t("Lautstärke")} state={state} value={output ? pct : null}
      label={t("Lautstärke {state}, Mixer öffnen", { state })} sliderLabel={t("Lautstärke")}
      allowed={guard.may("control")} onRefused={() => guard.refuse("audio.set")}
      onOpen={() => (onOpen ? onOpen() : setSheet(true))}
      onCommit={(value) => {
        if (!output || !guard("audio.set", "control")) return;
        setDraft(value);
        // Like Windows: changing a muted output's volume unmutes it.
        void run("audio.set", { deviceId: output.id, volume: value / 100, ...(output.mute ? { mute: false } : {}) });
      }} />
    {sheet && <DeviceMixerSheet onClose={() => setSheet(false)} selection={mixerSelection(allPages(profile).flatMap((page) => page.widgets), [], null)} />}
  </>;
}

/** The power plan as one control: a tap goes to the next plan of the card (`chosen`, else all), its name visible; a long
 * press or the list button opens every plan in the sheet. `solo`: the power plan widget's own card. */
export function DirectPlan({ chosen, solo = false }: { chosen?: string[]; solo?: boolean }) {
  const { state, busy, choose } = usePowerPlans();
  const guard = useDirectGuard();
  const [open, setOpen] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const all = state?.plans ?? [];
  const plans = all.filter((p) => !chosen?.length || chosen.includes(p.id) || p.id === state?.active);
  // While the PC switches, the plan asked for already shows.
  const active = all.find((p) => p.id === (busy || state?.active));
  const name = active?.name ?? (state ? t("Unbekannt") : "…");
  const pick = (id: string) => { if (guard("power.setPlan", "pcControl")) void choose(id); };
  // Only one plan to go to (the card's choice, or Windows has one): the tap opens the list instead of doing nothing.
  const single = plans.length < 2;
  const next = () => {
    if (single) { setOpen(true); return; }
    const at = plans.findIndex((p) => p.id === state?.active);
    const target = plans[(at + 1) % plans.length];
    if (target && target.id !== state?.active) pick(target.id);
  };
  const g = useDirectGesture({ onTap: next, onLongPress: () => setOpen(true),
    label: single ? t("Energieplan: {name}. Alle Energiepläne zeigen", { name }) : t("Energieplan: {name}. Zum nächsten wechseln", { name }),
    disabled: !all.length || !!busy });
  const Icon = active ? planIcon(active) : Zap;
  return <>
    <div className={`deck-tile direct-plan${solo ? " solo" : ""}`} {...g.surface}>
      <button className="direct-plan-next" {...g.button}>
        <span className="deck-tile-inner"><span className="deck-tile-icon">{busy ? <LoaderCircle className="spin" /> : <Icon strokeWidth={1.8} />}</span>
          <span className="deck-tile-text"><small>{t("Energieplan")}</small><strong>{name}</strong></span></span>
      </button>
      <button ref={more} type="button" className="direct-plan-list" aria-label={t("Alle Energiepläne")} title={t("Alle Energiepläne")}
        disabled={!all.length} onClick={() => setOpen(true)}><List size={16} aria-hidden="true" /></button>
    </div>
    {open && state && <WidgetSheet title={t("Energiesparplan")} icon={<Zap size={20} />} returnFocus={more} onClose={() => setOpen(false)}>
      <PlanList plans={all} active={state.active} busy={busy} onChoose={(id) => { pick(id); setOpen(false); }} />
    </WidgetSheet>}
  </>;
}
