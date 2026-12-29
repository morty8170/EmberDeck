// The PC controls on a phone or tablet (lane L9p, "Das Ding selbst ist der Knopf"): equal tiles that fill the card
// (direct/EvenTiles.tsx), as on the PC or, on a small card, with the direct controls (Controls.tsx, SystemWidgets.tsx
// decide with useControlStyle). Loaded only there, never on the PC's panel.
//
// - Brightness and volume: drag on the tile = the value (the tile fills like the iPhone's control centre; up and down on
//   a card, sideways in the sheet, whose body scrolls up and down); a tap opens every monitor or the mixer. The value
//   under the surface is a real slider (arrow keys, screen readers).
// - "Nicht stören" and the OLED protection: a tap switches (Controls.tsx, DeviceOled.tsx with `direct`).
// - Power plan: a tap goes to the next plan of the card (its name stays visible), a long press or the small list button
//   opens all plans in the sheet.
// - PC actions keep their question (PowerWidget.tsx usePowerTiles); nothing irreversible runs on a gesture.
// Each control checks the device's right before it sends (pcDirect.ts useDirectGuard); the preview never sends.
import { useEffect, useRef, useState, type ComponentType, type CSSProperties } from "react";
import { List, LoaderCircle, SlidersHorizontal, Sun, Volume2, VolumeX, Zap } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { FitLabel } from "../FitLabel";
import { t } from "../i18n";
import { percent } from "../numberFormat";
import { mixerSelection } from "../mixer";
import { powerText, usePowerTiles } from "../PowerWidget";
import { PlanList, planIcon, usePowerPlans } from "../SystemWidgets";
import type { ControlTile, Widget } from "../types";
import { shownTiles } from "../newer";
import { MixerSheet } from "./audioDirectParts";
import { BrightnessSheet, BrightnessTile, useBrightnessTile } from "./Brightness";
import { DndTile, MicTile, OledWidget, RefusedPowerTile, usePcActionsHeld, VolumeTile } from "./Controls";
import { EvenTiles, type EvenTile } from "./direct/EvenTiles";
import { useDirectGesture } from "./direct/useDirectGesture";
import { noAudioState, useFirstAudio } from "./firstAudio";
import { useDirectGuard } from "./pcDirect";
import { useUnderSheet } from "./pcDirectCover";
import { planNames } from "./powerPlanNames";
import { useInSheet, WidgetSheet } from "./sheet/WidgetSheet";
import "./pcControlDirect.css";

/** The chosen tiles of the PC controls card. `direct`: with the direct controls where the content is the control. */
export function DeviceControls({ widget, direct, onOpen }: { widget: Widget; direct: boolean; onOpen: () => void }) {
  const { tile, dialog } = usePowerTiles();
  const pcActions = usePcActionsHeld();
  const plan = useSnapshot((s) => s.powerPlan?.plans.find((p) => p.id === s.powerPlan?.active)?.name);
  const tileOf = (id: ControlTile): EvenTile => {
    switch (id) {
      case "volume": return { names: [t("Lautstärke"), t("Audio")], bar: !direct, node: direct ? <DirectVolumeTile key={id} onOpen={onOpen} /> : <VolumeTile key={id} onOpen={onOpen} /> };
      case "oled": return { names: [t("OLED-Schutz"), "OLED"], node: <OledWidget key={id} widget={widget} compact direct={direct} /> };
      case "mic": return { names: [t("Mikrofon"), t("Mikro")], node: <MicTile key={id} /> };
      case "dnd": return { names: [t("Nicht stören"), t("Stille")], node: <DndTile key={id} /> };
      case "powerplan": return { names: planNames(plan ?? t("Energieplan")), node: <DirectPlan key={id} list={!direct} /> };
      case "brightness": return { names: [t("Helligkeit")], bar: !direct, node: direct ? <DirectBrightnessTile key={id} /> : <BrightnessTile key={id} /> };
      default: return { ...powerText(id), node: pcActions ? tile(id) : <RefusedPowerTile key={id} action={id} /> };
    }
  };
  return <><EvenTiles title={t("PC-Steuerung")} icon={<SlidersHorizontal size={20} />} live tiles={shownTiles(widget.config).map(tileOf)} />{dialog}</>;
}

/** A tile whose content is a value (0–100): drag = the value, tap = `onOpen`. The surface is a role-less wrapper, the
 * slider and the button are siblings in it (README). `value` null: nothing to drag (not read, not adjustable).
 * `allowed` false (the device lacks the right, or the preview): the fill stays where it is and `onRefused` says why as
 * soon as the value would move – once per drag or key press, not first at the release. `target`: whose value it is; a drag
 * sets only the one it began on, headphones that become the output meanwhile keep their volume. */
function DirectLevelTile({ target, icon: Icon, title, short, state, shortState = [], value, label, sliderLabel, disabled = false, allowed, onRefused, onOpen, onCommit }: {
  target?: string; icon: ComponentType<{ size?: number; strokeWidth?: number }>; title: string; short?: string; state: string; shortState?: string[]; value: number | null; label: string; sliderLabel: string;
  disabled?: boolean; allowed: boolean; onRefused: () => void; onOpen: () => void; onCommit: (value: number) => void;
}) {
  const inSheet = useInSheet();
  const refused = useRef(false), held = useRef(target);
  // The short wording on the tile is part of its spoken name (Controls.tsx DeckTile).
  const [wording, setWording] = useState(title);
  const g = useDirectGesture({ onTap: onOpen, label: label.toLowerCase().includes(wording.toLowerCase()) ? label : `${wording}, ${label}`, disabled,
    drag: value === null ? undefined : { axis: inSheet ? "x" : "y", value, min: 0, max: 100, step: 5, label: sliderLabel,
      valueText: (v) => t("{v} Prozent", { v }),
      onChange: () => { if (!allowed && !refused.current) { refused.current = true; onRefused(); } },
      onCommit: (next) => { refused.current = false; if (allowed && (!g.dragging || held.current === target)) onCommit(next); } } });
  const moving = allowed ? g.dragValue : null;
  const shown = moving ?? value ?? 0;
  return <div className={`deck-tile direct-level${moving !== null ? " dragging" : ""}`} data-axis={inSheet ? "x" : "y"} {...g.surface} onPointerDown={(event) => { held.current = target; g.surface.onPointerDown(event); }}
    style={{ ...g.surface.style, "--level": `${shown}%` } as CSSProperties}>
    {g.slider && <div className="direct-level-fill" {...g.slider} {...(allowed ? {} : { "aria-valuenow": value ?? 0 })} />}
    <button className="direct-level-open" {...g.button}>
      <span className="deck-tile-inner"><span className="deck-tile-icon"><Icon strokeWidth={1.8} /></span>
        <span className="deck-tile-text"><strong>{short ? <FitLabel options={[title, short]} onShown={setWording} /> : title}</strong><small><FitLabel options={moving !== null ? [percent(moving)] : [state, ...shortState]} /></small></span></span>
    </button>
  </div>;
}

/** The main monitor's brightness: drag on the tile; a tap opens every monitor (Brightness.tsx's sheet). */
function DirectBrightnessTile() {
  const [open, setOpen] = useState(false);
  const { monitors, levels, read, set, main, level, state, shortState } = useBrightnessTile(open, useUnderSheet());
  const guard = useDirectGuard();
  return <>
    <DirectLevelTile target={main?.id} icon={Sun} title={t("Helligkeit")} state={state} shortState={shortState} value={typeof level === "number" ? level : null} disabled={!main}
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
  useEffect(() => { setDraft(null); }, [output?.id, output?.volume, output?.mute]);
  useEffect(() => {
    if (draft === null) return;
    const timer = window.setTimeout(() => setDraft(null), VOLUME_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [draft]);
  const pct = draft ?? (output ? Math.round(output.volume * 100) : null);
  const muted = draft === null && !!output?.mute, wait = useFirstAudio();
  const [first, ...shorter] = noAudioState(wait), state = wait ? first : !output || pct === null ? t("Kein Gerät") : muted ? t("Stumm") : percent(pct);
  return <>
    <DirectLevelTile target={output?.id} icon={muted ? VolumeX : Volume2} title={t("Lautstärke")} short={t("Audio")} state={state} shortState={wait ? shorter : output ? [] : [t("Fehlt")]} value={output ? pct : null}
      label={t("Lautstärke {state}, Mixer öffnen", { state })} sliderLabel={t("Lautstärke")}
      allowed={guard.may("control")} onRefused={() => guard.refuse("audio.set")}
      onOpen={() => (onOpen ? onOpen() : setSheet(true))}
      onCommit={(value) => {
        if (!output || !guard("audio.set", "control")) return;
        setDraft(value);
        // Like Windows: changing a muted output's volume unmutes it.
        void run("audio.set", { deviceId: output.id, volume: value / 100, ...(output.mute ? { mute: false } : {}) });
      }} />
    {sheet && <MixerSheet onClose={() => setSheet(false)} selection={mixerSelection(allPages(profile).flatMap((page) => page.widgets), [], null)} />}
  </>;
}

/** The power plan as one control: a tap goes to the next plan, its name visible; a long press or the list button opens
 * every plan in the sheet. `list`: among tiles as on the PC, where a tap opens the list. The power plans' own card is
 * PowerPlanDevice.tsx. */
function DirectPlan({ list = false }: { list?: boolean }) {
  const { state, busy, choose } = usePowerPlans();
  const guard = useDirectGuard();
  const [open, setOpen] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const all = state?.plans ?? [];
  // While the PC switches, the plan asked for already shows.
  const active = all.find((p) => p.id === (busy || state?.active));
  const name = active?.name ?? (state ? t("Unbekannt") : "…");
  const [wording, setWording] = useState(name);
  const pick = (id: string) => { if (guard("power.setPlan", "pcControl")) void choose(id); };
  // Windows has only one: the tap opens the list instead of doing nothing.
  const single = list || all.length < 2;
  const next = () => {
    if (single) { setOpen(true); return; }
    const at = all.findIndex((p) => p.id === state?.active);
    const target = all[(at + 1) % all.length];
    if (target && target.id !== state?.active) pick(target.id);
  };
  const label = single ? t("Energieplan: {name}. Alle Energiepläne zeigen", { name }) : t("Energieplan: {name}. Zum nächsten wechseln", { name });
  const g = useDirectGesture({ onTap: next, onLongPress: () => setOpen(true),
    label: label.toLowerCase().includes(wording.toLowerCase()) ? label : `${wording}, ${label}`,
    disabled: !all.length || !!busy });
  const Icon = active ? planIcon(active) : Zap;
  return <>
    <div className="deck-tile direct-plan" {...g.surface}>
      <button className="direct-plan-next" {...g.button}>
        <span className="deck-tile-inner"><span className="deck-tile-icon">{busy ? <LoaderCircle className="spin" /> : <Icon strokeWidth={1.8} />}</span>
          <span className="deck-tile-text"><small><FitLabel options={[t("Energieplan"), t("Plan")]} /></small><strong><FitLabel options={planNames(name)} onShown={setWording} /></strong></span></span>
      </button>
      {!list && <button ref={more} type="button" className="direct-plan-list" aria-label={t("Alle Energiepläne")} title={t("Alle Energiepläne")}
        disabled={!all.length} onClick={() => setOpen(true)}><List size={16} aria-hidden="true" /></button>}
    </div>
    {open && state && <WidgetSheet title={t("Energiesparplan")} icon={<Zap size={20} />} returnFocus={list ? undefined : more} onClose={() => setOpen(false)}>
      <PlanList plans={all} active={state.active} busy={busy} onChoose={(id) => { pick(id); setOpen(false); }} />
    </WidgetSheet>}
  </>;
}
