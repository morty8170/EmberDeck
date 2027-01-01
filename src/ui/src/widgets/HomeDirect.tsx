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
// - all tiles are equal and fill the card; what does not fit is behind "+N", which opens a sheet with every chosen device
//   (direct/EvenTiles.tsx).
// Rights as everywhere on a device: „Bedienen“ and the data area Smart Home (scenes and scripts also
// „Home-Assistant-Skripte und Szenen“); without them a tap names the way instead of sending. The preview shows it but
// never sends. Thermostats and other devices a phone may not switch (remote/haDomains.ts) stay read-only.
import { useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { House, Lightbulb, ToggleRight } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { controlStates, domainIcons } from "../extraWidgets";
import { FitLabel } from "../FitLabel";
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
import { EvenTiles, type EvenTile } from "./direct/EvenTiles";
import { dismissHint, HintChip, useOnceHint } from "./direct/OnceHint";
import { useDirectGesture } from "./direct/useDirectGesture";
import { Bubble, useBubble } from "./fader/Bubble";
import { useInSheet, WidgetSheet } from "./sheet/WidgetSheet";
import "../locales/en-direct-l9h";
import "./fader/fader.css";
import "./homeDirect.css";

/** The one-time hint of these tiles. */
export const HOME_DRAG_HINT = "home-drag";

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
  const inSheet = useInSheet(), root = useRef<HTMLDivElement>(null);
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
  const fill = model.readOnly ? 0 : value ?? (shownOn ? 100 : 0);
  // The state line: the value while it is dragged or held, a lit lamp's or a running fan's level, else what Home
  // Assistant says (with a tap's flip at once).
  const percent = (v: number) => control.domain === "cover" ? [t("{percent} % offen", { percent: v }), t("{v} %", { v })] : [t("{v} %", { v })];
  const levelAtRest = shownOn && (control.domain === "light" || control.domain === "fan");
  // A player's volume says its number as every volume does, above the finger.
  const loud = model.drag?.action === "volume", bubble = useBubble(root, { dragging: loud && g.dragging, axis: inSheet ? "x" : "y", part: (value ?? 0) / 100 });
  const states = value !== null && !loud && (g.dragging || held?.value !== undefined || levelAtRest) ? percent(value)
    : controlStates(held?.on !== undefined ? flipped(control, held.on) : control);
  const stateText = states[0];
  return <div ref={root} className={`home-tile${shownOn ? " on" : ""}${model.readOnly ? " read-only" : ""}`} data-domain={control.domain}
    data-axis={inSheet ? "x" : "y"} data-dragging={g.dragging || undefined}
    {...g.surface} style={{ ...g.surface.style, "--fill": `${fill}%` } as CSSProperties}
    {...(loud ? { onPointerDownCapture: bubble.act.follow, onPointerMoveCapture: bubble.act.follow, onFocus: bubble.act.focus, onBlur: bubble.act.blur, onKeyDown: () => { if (document.activeElement?.getAttribute("role") === "slider") bubble.act.step(); } } : {})}>
    {g.slider ? <div className="home-tile-level" {...g.slider} /> : <div className="home-tile-level" aria-hidden="true" />}
    <button className="home-tile-switch" {...g.button} aria-pressed={scriptLike(control.domain) ? undefined : shownOn}
      aria-haspopup={model.details ? "dialog" : undefined} aria-description={stateText} />
    <div className="home-tile-face" aria-hidden="true">
      <Icon size={22} />
      <span className="home-tile-name" title={control.name}>{control.name}</span>
      <small className={`home-tile-state${hint ? " hint-due" : ""}`} title={stateText}><FitLabel options={states} /></small>
    </div>
    {hint}
    {loud && <Bubble bubble={bubble} value={value ?? 0} name={control.name} muted={false} />}
    {model.details && <button type="button" className="sr-only" onClick={onDetails}>{t("Details zu {name}", { name: control.name })}</button>}
  </div>;
}

function MissingTile({ id }: { id: string }) {
  return <div className="home-tile missing">
    <div className="home-tile-face"><span className="home-tile-name">{id}</span><small className="home-tile-state"><FitLabel options={[t("Nicht gefunden"), t("Fehlt")]} /></small></div>
  </div>;
}

/** The Home-Schalter card of a device: `selected` in the order chosen, `controls` as Home Assistant reports them. `buttons`: its tiles
 * with the normal controls instead of the direct ones. One component for both, with the open device kept by the card: the way it is
 * controlled may change when the device is turned, and what is open stays. */
export function HomeDirect({ controls, selected, buttons, details, onDetails: setDetails }: { controls: HaControl[]; selected: string[]; buttons?: readonly EvenTile[]; details: string | null; onDetails: (id: string | null) => void }) {
  const link = useLinkState();
  const gate = useHomeGate();
  const byId = (id: string) => controls.find((c) => c.id === id);
  // The hint goes to the first tile with a value to drag, while this device may use it.
  const hintTile = selected.find((id) => { const c = byId(id); return !!c && !!tileModel(c).drag && mayControlHome(link, c.domain); });
  const hint = useOnceHint(HOME_DRAG_HINT, !!hintTile && !buttons);
  const tile = (id: string, withHint = false) => {
    const control = byId(id);
    if (!control) return <MissingTile key={id} id={id} />;
    return <HomeTile key={id} control={control} onDetails={() => setDetails(id)}
      hint={withHint && hint.visible ? <HintChip short={t("Ziehen · Halten für Details")} text={t("Ziehen stellt den Wert ein, lange drücken zeigt Details.")} onDismiss={hint.dismiss} /> : undefined} />;
  };
  const detail = details ? byId(details) : undefined;
  return <>
    <EvenTiles title={t("Home-Schalter")} icon={<Lightbulb size={20} />} live tiles={buttons ?? selected.map((id) => ({ names: [byId(id)?.name ?? id], node: tile(id, id === hintTile) }))}
      sheet={buttons ? undefined : () => <div className="home-direct-list">{selected.map((id) => tile(id))}</div>} />
    {detail && <WidgetSheet icon={<House size={20} />} title={detail.name} subtitle={t("Feinsteuerung · Home Assistant")} onClose={() => setDetails(null)}>
      {/* The same check as the tiles before every command of the sheet (the preview never sends). */}
      <HaFineBody control={detail} gate={(method) => gate(method, detail.domain)} />
    </WidgetSheet>}
  </>;
}
