// Home-Schalter with the direct controls (lane L9h, "Das Ding selbst ist der Knopf"): on a phone or tablet whose card is
// too small for the switch tiles (widgets/direct/controlStyle.ts, HomeControlsWidget in extraWidgets.tsx) each Home
// Assistant device is its own tile, like the iPhone's control centre:
// - tap = on/off ("ha.toggle": a light, switch, fan, a cover opens or closes, a player plays or pauses, a scene or
//   script starts), flipped at once and confirmed or corrected by the pushed state;
// - drag up/down on a dimmable lamp = brightness, on a cover with a position = position, on a fan = speed, on a player
//   = volume ("ha.call", "newest wins" while dragging, the last value at release; a lamp dragged to 0 turns off). The
//   fill shows the value. In a sheet the same values go sideways (its body scrolls up and down, README);
// - long press = the device's details in a sheet (HaFineBody, the panel's finer controls), where Home Assistant
//   reports any; a screen-reader button „Details zu …“ does the same, the slider takes arrow keys;
// - what does not fit becomes "+N" and opens a sheet with every chosen device (the only place that scrolls).
// Rights as everywhere on a device: „Bedienen“ and the data area Smart Home (scenes and scripts also
// „Home-Assistant-Skripte und Szenen“); without them a tap names the way instead of sending. The preview shows it but
// never sends. Thermostats and other devices a phone may not switch (remote/haDomains.ts) stay read-only.
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Lightbulb, ToggleRight } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { controlState, domainIcons } from "../extraWidgets";
import { fineControls, type HaControl } from "../haControls";
import { HaFineBody } from "../HaFineControl";
import type { HaFineAction } from "../commands";
import { t } from "../i18n";
import { throttleLatest } from "../latestWins";
import { remoteHaDomains } from "../remote/haDomains";
import type { LinkState } from "../remote/remoteLink";
import { useLinkState } from "../remote/useLink";
import { hostRole } from "../transport";
import { RefusalTextContext } from "../widgetContext";
import { dismissHint, HintChip, useOnceHint } from "./direct/OnceHint";
import { PlusChip, useFitCount } from "./direct/PlusChip";
import { useDirectGesture } from "./direct/useDirectGesture";
import { useInSheet, WidgetSheet } from "./sheet/WidgetSheet";
import "../locales/en-direct-l9h";
import "./homeDirect.css";

/** The one-time hint of these tiles. */
export const HOME_DRAG_HINT = "home-drag";
/** A tile's smallest place on the card (CSS px at --font-scale 1; the width grows with the text size, the height does
 * not: a flat tile drops its symbol instead) and the gap between tiles: what useFitCount counts with (homeDirect.css
 * uses the same values). */
export const HOME_TILE = { width: 84, height: 48 } as const;
export const HOME_GAP = 8;

const scriptLike = (domain: string) => domain === "scene" || domain === "script";

/** Whether this device may switch <domain>: „Bedienen“ (or more) and the data area Smart Home; scenes and scripts also
 * the right „Home-Assistant-Skripte und Szenen“ (the host checks each command again). */
export const mayControlHome = (link: LinkState | null, domain: string) =>
  (link?.tier === "control" || link?.tier === "launch") && (link.scopes === null || link.scopes.includes("homeAssistant"))
  && (!scriptLike(domain) || link.haScripts === true);

/** The check before every command of a device's Home tile and its details sheet: the preview never sends (and says
 * nothing); without the rights the way to them shows (RefusalTextContext) instead of a command the host would refuse. */
function useHomeGate() {
  const { toast } = useDeckActions();
  const refusal = useContext(RefusalTextContext);
  const link = useLinkState();
  return (method: "ha.toggle" | "ha.call", domain: string) => {
    if (hostRole() !== "remote") return false;
    if (!mayControlHome(link, domain)) { toast(refusal?.(method) ?? t("Für dieses Gerät nicht freigegeben.")); return false; }
    return true;
  };
}

interface TileDrag { action: HaFineAction; value: number; label: string }
interface TileModel { on: boolean; readOnly: boolean; drag: TileDrag | null; details: boolean; tapLabel: string }

/** What a tile of <c> does on a device. */
export function tileModel(c: HaControl): TileModel {
  const name = c.name;
  const on = c.state === "on" || c.state === "open" || c.state === "playing" || (c.domain === "climate" && c.state !== "off");
  const readOnly = !remoteHaDomains.has(c.domain) || c.state === "unavailable" || c.state === "unknown";
  const fine = readOnly ? null : fineControls(c);
  let drag: TileDrag | null = null;
  if (c.domain === "light" && fine?.brightness !== undefined) drag = { action: "brightness", value: on ? fine.brightness ?? 100 : 0, label: t("Helligkeit {name}", { name }) };
  else if (c.domain === "fan" && fine?.percentage !== undefined) drag = { action: "percentage", value: on ? fine.percentage ?? 100 : 0, label: t("Stufe {name}", { name }) };
  else if (c.domain === "cover" && fine?.cover?.position !== undefined) drag = { action: "position", value: fine.cover.position ?? (on ? 100 : 0), label: t("Position {name}", { name }) };
  else if (c.domain === "media_player" && fine?.media?.volume !== undefined) drag = { action: "volume", value: fine.media.volume ?? 0, label: t("Lautstärke {name}", { name }) };
  // A read-only device (a thermostat, one that is not reachable) promises no switching in its name.
  const tapLabel = readOnly ? t("{name} (nur Anzeige)", { name }) : scriptLike(c.domain) ? t("{name} starten", { name })
    : c.domain === "cover" ? t("{name} öffnen oder schließen", { name })
    : c.domain === "media_player" ? t("{name} abspielen oder pausieren", { name }) : t("{name} schalten", { name });
  return { on, readOnly, drag, details: !!fine && !scriptLike(c.domain), tapLabel };
}

/** What a tap or a drag showed at once, until the pushed state moves on (or a few seconds pass). */
interface Held { on?: boolean; value?: number; basis: string }
const HOLD_MS = 5000;
/** <c> as it will be after a tap (for its state line). */
const flipped = (c: HaControl, on: boolean): HaControl =>
  ({ ...c, state: c.domain === "cover" ? (on ? "open" : "closed") : c.domain === "media_player" ? (on ? "playing" : "paused") : on ? "on" : "off" });

/** One device as a tile. `hint`: the one-time hint chip, in the place of the state line. */
function HomeTile({ control, onDetails, hint }: { control: HaControl; onDetails: () => void; hint?: ReactNode }) {
  const model = tileModel(control);
  const inSheet = useInSheet();
  const { run } = useDeckActions();
  const link = useLinkState();
  const allowed = mayControlHome(link, control.domain);
  const gate = useHomeGate();
  const [held, setHeld] = useState<Held | null>(null);
  const basis = `${control.state}|${model.drag?.value ?? ""}`;
  // A held value is spent as soon as Home Assistant reports something new, at the latest after HOLD_MS.
  useEffect(() => { if (held && held.basis !== basis) setHeld(null); }, [held, basis]);
  useEffect(() => {
    if (!held) return;
    const timer = window.setTimeout(() => setHeld(null), HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [held]);
  const shownOn = held?.on ?? model.on;
  const action = model.drag?.action;
  // The last value sent while dragging ("newest wins"), so the release does not send it twice.
  const lastSent = useRef<number | null>(null);
  const sender = useMemo(() => throttleLatest((value: number) => {
    lastSent.current = value;
    if (action) void run("ha.call", { entity: control.id, action, value });
  }, 300), [control.id, action, run]);
  useEffect(() => () => sender.cancel(), [sender]);

  /** May this tap or value go to the PC? (useHomeGate) */
  const mayAct = (method: "ha.toggle" | "ha.call") => gate(method, control.domain);
  const toggle = async () => {
    if (!mayAct("ha.toggle")) return;
    if (!scriptLike(control.domain)) setHeld({ on: !shownOn, basis });
    if ((await run("ha.toggle", { entity: control.id })) === undefined) setHeld(null);
  };
  const commit = async (value: number) => {
    sender.cancel();
    const sent = lastSent.current;
    lastSent.current = null;
    if (!model.drag || !mayAct("ha.call")) return;
    dismissHint(HOME_DRAG_HINT);
    setHeld({ value, ...(model.drag.action === "volume" ? {} : { on: value > 0 }), basis });
    // A lamp dragged to 0 turns off (Home Assistant dims to 1 % at least).
    const off = model.drag.action === "brightness" && value === 0;
    if (!off && sent === value) return;
    const ok = await run("ha.call", off ? { entity: control.id, action: "off" } : { entity: control.id, action: model.drag.action, value });
    if (ok === undefined) setHeld(null);
  };
  // The value at rest: what was dragged or held, else Home Assistant's. A tap on a lamp or fan shows its level at once:
  // dark when off, its last level (or full) when on.
  const level = model.drag?.action === "brightness" || model.drag?.action === "percentage";
  const tapped = level && held?.on !== undefined && held.value === undefined ? (held.on ? model.drag!.value || 100 : 0) : undefined;
  const restValue = model.drag ? held?.value ?? tapped ?? model.drag.value : null;
  const g = useDirectGesture({
    onTap: () => void toggle(),
    onLongPress: model.details ? onDetails : undefined,
    label: model.tapLabel,
    disabled: model.readOnly,
    drag: model.drag && !model.readOnly ? {
      axis: inSheet ? "x" : "y", value: restValue ?? 0, min: 0, max: 100, step: 1, label: model.drag.label,
      valueText: (v) => t("{v} Prozent", { v }),
      onChange: (v) => { if (hostRole() === "remote" && allowed && !(model.drag!.action === "brightness" && v === 0)) sender(v); },
      onCommit: (v) => void commit(v),
    } : undefined,
  });
  const Icon = domainIcons[control.domain] ?? ToggleRight;
  const value = restValue === null ? null : g.dragValue ?? restValue;
  const fill = value ?? (shownOn ? 100 : 0);
  // The state line: the value while it is dragged or held, a lit lamp's or a running fan's level, else what Home
  // Assistant says (with a tap's flip at once).
  const percent = (v: number) => control.domain === "cover" ? t("{percent} % offen", { percent: v }) : t("{v} %", { v });
  const levelAtRest = shownOn && (control.domain === "light" || control.domain === "fan");
  const stateText = value !== null && (g.dragging || held?.value !== undefined || levelAtRest) ? percent(value)
    : controlState(held?.on !== undefined ? flipped(control, held.on) : control);
  return <div className={`home-tile${shownOn ? " on" : ""}${model.readOnly ? " read-only" : ""}`} data-domain={control.domain}
    data-axis={inSheet ? "x" : "y"} data-dragging={g.dragging || undefined}
    {...g.surface} style={{ ...g.surface.style, "--fill": `${fill}%` } as CSSProperties}>
    {g.slider ? <div className="home-tile-level" {...g.slider} /> : <div className="home-tile-level" aria-hidden="true" />}
    <button className="home-tile-switch" {...g.button} aria-pressed={scriptLike(control.domain) ? undefined : shownOn}
      aria-haspopup={model.details ? "dialog" : undefined} aria-description={stateText} />
    <div className="home-tile-face" aria-hidden="true">
      <Icon size={22} />
      <span className="home-tile-name" title={control.name}>{control.name}</span>
      <small className={`home-tile-state${hint ? " hint-due" : ""}`} title={stateText}>{stateText}</small>
    </div>
    {hint}
    {model.details && <button type="button" className="sr-only" onClick={onDetails}>{t("Details zu {name}", { name: control.name })}</button>}
  </div>;
}

function MissingTile({ id }: { id: string }) {
  return <div className="home-tile missing">
    <div className="home-tile-face"><span className="home-tile-name">{id}</span><small className="home-tile-state">{t("Nicht gefunden")}</small></div>
  </div>;
}

/** The direct controls of the Home-Schalter card: `selected` in the order chosen, `controls` as Home Assistant reports
 * them. */
export function HomeDirect({ controls, selected }: { controls: HaControl[]; selected: string[] }) {
  const list = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const [all, setAll] = useState(false);
  const [details, setDetails] = useState<string | null>(null);
  const link = useLinkState();
  const gate = useHomeGate();
  // The card's text size widens the tiles (their names grow), but a tile never needs more than the list's width: on a
  // narrow card (a 390 px iPhone at three columns, about 85 px inside) one tile takes the whole width, so at least one
  // device shows beside "+N" (homeDirect.css: min(100%, …)). Read again after every render; useFitCount follows resizes.
  const [box, setBox] = useState({ scale: 1, width: 0 });
  // No dependency list on purpose (after every render); setBox keeps the old object while nothing changed, so it settles.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const style = getComputedStyle(el);
    const scale = parseFloat(style.getPropertyValue("--font-scale")) || 1;
    const width = el.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    setBox((old) => (old.scale === scale && old.width === width ? old : { scale, width }));
  });
  const tileWidth = box.width > 0 ? Math.min(HOME_TILE.width * box.scale, box.width) : HOME_TILE.width * box.scale;
  const { shown, hidden, capacity } = useFitCount(list, { width: tileWidth, height: HOME_TILE.height }, HOME_GAP, selected.length);
  // One place only (a flat, narrow card): the device and "+N" share it, so the chip never falls out of the card.
  const shared = hidden > 0 && shown > 0 && shown + 1 > capacity;
  const byId = (id: string) => controls.find((c) => c.id === id);
  // The hint goes to the first tile on the card with a value to drag, while this device may use it.
  const hintTile = selected.slice(0, shown).find((id) => { const c = byId(id); return !!c && !!tileModel(c).drag && mayControlHome(link, c.domain); });
  const hint = useOnceHint(HOME_DRAG_HINT, !!hintTile);
  const tile = (id: string, withHint: boolean) => {
    const control = byId(id);
    if (!control) return <MissingTile key={id} id={id} />;
    return <HomeTile key={id} control={control} onDetails={() => setDetails(id)}
      hint={withHint && hint.visible ? <HintChip text={t("Ziehen stellt den Wert ein, lange drücken zeigt Details.")} onDismiss={hint.dismiss} /> : undefined} />;
  };
  const detail = details ? byId(details) : undefined;
  return <>
    <div ref={list} className="home-direct-grid">
      {selected.slice(0, shared ? shown - 1 : shown).map((id) => tile(id, id === hintTile))}
      {shared ? <div className="home-direct-last">{tile(selected[shown - 1], selected[shown - 1] === hintTile)}
        <PlusChip ref={more} count={hidden} onOpen={() => setAll(true)} /></div>
        : hidden > 0 && <PlusChip ref={more} count={hidden} onOpen={() => setAll(true)} />}
    </div>
    {all && <WidgetSheet title={t("Home-Schalter")} icon={<Lightbulb size={18} />} returnFocus={more} onClose={() => setAll(false)}>
      <div className="home-direct-list">{selected.map((id) => tile(id, false))}</div>
    </WidgetSheet>}
    {detail && <WidgetSheet title={detail.name} subtitle={t("Feinsteuerung · Home Assistant")} onClose={() => setDetails(null)}>
      {/* The same check as the tiles before every command of the sheet (the preview never sends). */}
      <HaFineBody control={detail} gate={(method) => gate(method, detail.domain)} />
    </WidgetSheet>}
  </>;
}
