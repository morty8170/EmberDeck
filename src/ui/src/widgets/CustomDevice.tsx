// A built widget on a phone or tablet (widgets.tsx picks it there; the PC and the builder keep CustomWidget.tsx's view):
// the same blocks, values, rules and actions, drawn for the card they stand on. customArrange.ts chooses the places and
// the sizes of the texts; nothing scrolls or is cut on the card: what has no room is behind "+N", and on a card too small
// for a finger per button the card itself is the button. Both open the sheet with every block, whole. Numbers keep the
// text's colour unless the block or one of its rules gives them one; the accent is for what is on, running or filled.
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import { AppWindow, BellOff, Blocks, Globe, HeadphoneOff, Headphones, House, LayoutDashboard, Lock, MicOff, MonitorOff, Play, SkipBack, SkipForward, Timer, Zap, type LucideIcon } from "lucide-react";
import { useBlockData, usePress } from "../CustomWidget";
import { useProfile } from "../DeckContext";
import { signs } from "../editor/lateSigns";
import { applyRules, blockLabels, drawnCustom, formatReading, readSource, startsPicture, type Action, type Block, type Context, type CustomWidget } from "../custom";
import { nameWidth } from "../evenRow";
import { controlState, domainIcons, RateGraph } from "../extraWidgets";
import { cardTextScale, useCardSize } from "../featureHooks";
import type { HotkeyAction } from "../hotkeys";
import { msg, t } from "../i18n";
import { useModule } from "../lazyPart";
import { unitText, withUnit } from "../numberFormat";
import { powerActions } from "../PowerWidget";
import { arrange, isStory, type Cell, type Piece, type Plan, type Room } from "./customArrange";
import { useDeviceBlocks } from "./DeviceBlocks";
import { DeviceEmpty } from "./direct/DeviceEmpty";
import { contentBox, PlusChip } from "./direct/PlusChip";
import { rulerOf } from "./direct/ruler";
import { WidgetSheet } from "./sheet/WidgetSheet";
import "./customDevice.css";

/** A block with what it shows now. `piece`: the same for the arrangement, its numbers at their widest. */
interface Shown { block: Block; piece: Piece; text: string; unit: string; states: string[]; tone?: string; fraction: number; on: boolean; away: boolean; Sign?: LucideIcon }

/** The symbols of the dashboard's own actions; a device knows of every other one only its kind. */
const deckSigns: Partial<Record<HotkeyAction, LucideIcon>> = { micMute: MicOff, dnd: BellOff, oled: MonitorOff, mediaToggle: Play, mediaNext: SkipForward, mediaPrevious: SkipBack,
  discordMute: MicOff, discordDeafen: HeadphoneOff, lock: Lock, displayOff: MonitorOff, sleepTimer: Timer, powerPlanNext: Zap };
const kindSigns: Partial<Record<Action["kind"], LucideIcon>> = { deck: LayoutDashboard, shortcut: AppWindow, url: Globe, ha: House, audio: Headphones };
const own = <T,>(map: Partial<Record<string, T>>, key: string): T | undefined => (Object.hasOwn(map, key) ? map[key] : undefined);
function signOf({ action, longAction, source }: Block): LucideIcon | undefined {
  const does = action ?? longAction;
  if (!does) return undefined;
  const special = does.kind === "power" ? own(powerActions, does.action)?.icon : does.kind === "deck" ? own(deckSigns, does.action)
    : does.kind === "ha" && source?.kind === "ha" ? own(domainIcons, source.entity.split(".")[0]) : undefined;
  return special ?? own(kindSigns, does.kind);
}

/** Both words of the sources that only know on and off, so a switch's place does not depend on which one it says. */
const words: Record<string, readonly [string, string]> = { playing: [msg("läuft"), msg("pausiert")], micMuted: [msg("stumm"), msg("an")], muted: [msg("stumm"), msg("an")], dnd: [msg("an"), msg("aus")] };
const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** A value, however it looks: with an action it is a button. */
const valued = (type: Block["type"]) => ["value", "ring", "bar", "graph"].includes(type);
/** The block as it shows now, or null when a rule hides it. `chosen`: the symbol the person gave it. */
function showBlock(block: Block, ctx: Context, chosen?: LucideIcon): Shown | null {
  const reading = readSource(block.source, ctx), { color, hide } = applyRules(block.rules, reading);
  if (hide) return null;
  const { type, source } = block, button = type === "button", toggle = type === "toggle", pressed = button || toggle, value = formatReading(block, reading);
  // A button or switch is its name and its state, whatever its data say; every other block shows them as its text.
  let label = block.label?.trim() || (button ? t("Knopf") : toggle ? t("Schalter") : ""), text = pressed ? "" : type === "text" ? (block.text ?? "{wert}").replaceAll("{wert}", value) : value;
  let unit = type !== "text" && reading.value != null && !reading.textual ? block.unit ?? "" : "";
  // "03:27 PM": the time is the number, the half of the day its unit.
  const half = /^(\d[\d:.]*)\s([ap]\.?\s?m\.?)$/i.exec(text);
  if (half) [, text, unit] = half;
  if (!text.trim() && !pressed && type !== "image") { text = label; label = ""; }
  // Room for the digits a number will soon have: "9" for "100", "-7.4" for "-12.3". A time never gets longer.
  const digits = (sample: string, of: number | null) => "8".repeat(Math.max(0, (block.decimals ? 2 : 3) - String(Math.trunc(Math.abs(of ?? 100))).length)) + sample.replace(/\d/g, "8");
  const widest = /^[-+−]?\d[\d.,:]*$/.test(text) ? (text.includes(":") ? text.replace(/\d/g, "8") : digits(text, reading.value)) : text === "—" ? "888" : null;
  // A switch says its state in a word, the same as the switch tiles; a button what its source reads.
  const device = source?.kind === "ha" && ctx.snapshot.haStatus === "Verbunden" ? ctx.snapshot.haControls?.find((c) => c.id === source.entity) : undefined;
  const away = toggle && source?.kind === "ha" && (!device || device.state === "unavailable" || device.state === "unknown");
  const on = reading.value === 1 || (toggle && (device?.state === "open" || device?.state === "playing"));
  const states = button ? (source && value.trim() ? [withUnit(value, unit)] : []) : !toggle || !source ? []
    : away ? [t("Nicht erreichbar"), t("Offline")] : [device ? controlState(device) : reading.words ? capital(reading.text ?? "") : on ? t("An") : t("Aus")];
  const both = source && "field" in source ? words[source.field] : undefined, Sign = button ? chosen ?? signOf(block) : undefined;
  const longest = (list: readonly string[]) => list.reduce((a, b) => (nameWidth(b, 1) > nameWidth(a, 1) ? b : a));
  const piece: Piece = { type, label, text: widest ?? text, unit, size: block.size, ...(widest === null ? { words: true } : {}), ...(Sign ? { sign: true } : {}), ...(away ? { away } : {}), ...(valued(type) && (block.action || block.longAction) ? { tap: true } : {}),
    states: button ? states.map((s) => digits(s, reading.value)) : states.length === 1 ? [longest([states[0], ...(both ? both.map((w) => capital(t(w))) : [t("An"), t("Aus")])])] : states };
  return { block, piece, text, unit, states, tone: color ?? block.color, on, Sign, away: away || (!source ? false : value === "—"),
    fraction: Math.max(0, Math.min(1, reading.value == null ? 0 : (reading.value - (block.min ?? 0)) / ((block.max ?? 100) - (block.min ?? 0) || 1))) };
}

/** The blocks of a widget as the arrangement of a device sees them, for the editor. `open`: one that counts as if it showed. */
export const devicePieces = (custom: CustomWidget, ctx: Context, open?: string) => custom.blocks.flatMap((block) => { const shown = showBlock(block.id === open ? { ...block, rules: undefined } : block, ctx); return shown ? [{ id: block.id, piece: shown.piece }] : []; });

/** A text wider than the arrangement counted with gets smaller until it is whole; what would need less than 12 px ends in
 * "…". Names, their states and labels keep one size each. */
function settle(root: HTMLElement) {
  for (const kind of [".cwd-name", ".cwd-state", ".cwd-label", ".cwd-value"]) {
    const texts = [...root.querySelectorAll<HTMLElement>(kind)], sizeOf = (el: HTMLElement) => parseFloat(getComputedStyle(el).fontSize);
    for (const el of texts) el.style.fontSize = "";
    let least = Infinity;
    for (const el of texts) for (let i = 0; i < 9 && el.dataset.whole !== undefined && el.clientWidth; i++) {
      const style = getComputedStyle(el), line = parseFloat(style.lineHeight) || 1, lines = (height: number) => Math.round(height / line);
      if (el.scrollWidth <= el.clientWidth + 1 && (style.whiteSpace === "nowrap" || lines(el.scrollHeight) <= lines(el.clientHeight))) break;
      const font = sizeOf(el), next = Math.max(Math.min(font, 12), font * .95);
      if (next === font) break;
      el.style.fontSize = `${next}px`;
      least = Math.min(least, next);
    }
    if (kind !== ".cwd-value" && least < Infinity) for (const el of texts) if (sizeOf(el) > least) el.style.fontSize = `${least}px`;
  }
}

/** The room inside the card and the person's text size there. */
function useRoom(ref: RefObject<HTMLElement | null>): Room {
  const [room, setRoom] = useState<Room>({ width: 0, height: 0, scale: 1 });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const next: Room = { ...contentBox(el), scale: cardTextScale(el), em: rulerOf(el) };
    setRoom((old) => (old.width === next.width && old.height === next.height && old.scale === next.scale && old.em === next.em ? old : next));
    settle(el);
  }, [ref]);
  // After every render, too: the text size may change without the card's size.
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [ref, measure]);
  return room;
}

const px = (value: number) => `${Math.round(value * 100) / 100}px`;

function Dial({ fraction }: { fraction: number }) {
  const r = 45, round = 2 * Math.PI * r;
  return <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r={r} />
    <circle cx="50" cy="50" r={r} className="cwd-fill" strokeDasharray={`${round * fraction} ${round}`} transform="rotate(-90 50 50)" visibility={fraction ? undefined : "hidden"} /></svg>;
}

/** A picture fills its place (`shape`: its width by its height) where that hides less than half of it, else it stands whole
 * in the middle, its own colours behind it. */
function Picture({ src, label, shape }: { src?: string; label: string; shape?: number }) {
  const [ratio, setRatio] = useState(0);
  if (!src) return <span className="cwd-label">{t("Kein Bild")}</span>;
  const stands = !!shape && !!ratio, fills = stands && Math.min(shape / ratio, ratio / shape) >= .55, whole = stands && !fills;
  return <>{whole && <img className="cwd-behind" src={src} alt="" aria-hidden="true" draggable={false} />}
    <img src={src} alt={label} draggable={false} data-fills={fills || undefined} style={whole ? { aspectRatio: ratio, ...(ratio > shape ? { width: "100%" } : { height: "100%" }) } : undefined}
      onLoad={(event) => setRatio(event.currentTarget.naturalWidth / (event.currentTarget.naturalHeight || 1))} /></>;
}

/** A name in the lines it was planned in, each ending for itself where a word alone is too long. */
const inLines = (text: string, parts?: string[]) => parts ? parts.map((part, i) => <span key={i} className="cwd-part">{part} </span>) : text;

interface BlockProps { shown: Shown; picture?: string; history: number[]; execute: (action: Action | undefined, block: Block, long: boolean) => void }
/** One block, in its place on the card (`cell`, `height`) or as a row of the sheet. `plain`: the card is the button, so
 * nothing on it is one. `onRead`: opens the sheet, for a text that ends early here. */
function BlockView({ shown, picture, cell, height = 0, plain, history, execute, onRead }: BlockProps & { cell?: Cell; height?: number; plain?: boolean; onRead?: (el: HTMLElement) => void }) {
  const { block, piece, text, unit, states, on, away, Sign } = shown, { type } = block, { label } = piece;
  const press = usePress(block.action ? () => execute(block.action, block, false) : undefined, block.longAction ? () => execute(block.longAction, block, true) : undefined);
  const control = type === "button" || type === "toggle", story = isStory(piece), whole = cell?.cut ? undefined : "", face = cell?.button;
  const props = { "data-type": type, "data-look": cell?.look ?? (story ? "stack" : "line"), "data-block": cell ? block.id : undefined, "data-away": away || undefined, "data-story": story ? (cell?.lines === 1 ? "line" : "") : undefined, "data-low": face?.low || undefined,
    style: { "--tone": shown.tone, ...(cell ? { width: px(cell.width), height: px(height), "--font": px(cell.font), "--lines": cell.lines, "--unit": px(cell.unit), "--label": px(cell.label),
      "--label-lines": cell.labelLines, "--mark": px(cell.mark), ...(cell.over || cell.amid || cell.below ? { "--over": px(cell.over), "--amid": px(cell.amid), "--below": px(cell.below) } : {}) } : {}), ...(face ? { "--state": px(face.state), "--pad": px(face.pad), "--space": px(face.space), "--wide": px(face.wide), "--tall": px(face.tall) } : {}) } as CSSProperties };
  // Enter or Space on a block that only knows a long press runs that one.
  const key = !block.action && block.longAction ? (event: KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); execute(block.longAction, block, true); } } : undefined;
  // On a low tile a switch that does not answer leaves its place to the word that says so, where that has room.
  const signed = !cell || (cell.mark > 0 && !(face?.low && face.state && piece.away));
  if (control && !plain) {
    const state = !face ? states[0] : face.state ? states[face.says] : undefined, said = states[0] && (type === "button" || away) ? `${label}: ${states[0]}` : label;
    return <button type="button" className="cwd-cell cwd-tile" {...props} {...(type === "toggle" ? { role: "switch", "aria-checked": on } : {})} aria-label={said} title={cell?.cut ? label : undefined} {...press} onKeyDown={key}>
      {signed && (type === "toggle" ? <i className="cwd-switch" aria-hidden="true" /> : picture ? <img className="cwd-sign" src={picture} alt="" draggable={false} /> : Sign && <Sign className="cwd-sign" aria-hidden="true" />)}
      <span className="cwd-names"><strong className="cwd-name" data-whole={whole}>{inLines(label, cell?.parts)}</strong>{state && <small className="cwd-state" data-whole="">{state}</small>}</span>
    </button>;
  }
  // A line of a card that is one button: a switch is a dot and its name, a button and a picture their name.
  if (plain && (control || type === "image")) return <div className="cwd-cell" data-name="" {...props} title={cell?.cut ? label : undefined}>
    {type === "toggle" && <i className="cwd-dot" data-on={on || undefined} aria-hidden="true" />}<strong className="cwd-value" data-words="" data-whole={whole}>{inLines(label || t("Bild"), cell?.parts)}</strong></div>;
  const inside = type === "ring" && signed && (!cell || cell.inside);
  const value = <strong className="cwd-value" data-words={piece.words || undefined} data-under={cell?.under || undefined} data-whole={whole}>
    {inLines(cell?.head ?? text, cell?.parts)}{unit && <small data-sign={unit === "%" || undefined}>{unitText(unit)}</small>}</strong>;
  const content = type === "image" ? <Picture src={block.image} label={label} shape={height ? cell!.width / height : undefined} /> : <>
    {type === "ring" && signed && <span className="cwd-dial"><Dial fraction={shown.fraction} />{inside && value}</span>}
    {label && !(plain && story) && <span className="cwd-label" data-whole={whole}>{inLines(label, cell?.labelParts)}</span>}
    {type === "graph" && signed && <span className="cwd-plot"><RateGraph values={history} /></span>}
    {!inside && value}
    {type === "bar" && signed && <span className="cwd-bar"><i style={{ width: `${shown.fraction * 100}%` }} /></span>}
  </>;
  const all = [label, withUnit(text, unit)].filter(Boolean).join(": ");
  if (!plain && (block.action || block.longAction) && valued(type)) return <button type="button" className="cwd-cell cwd-tile" {...props} aria-label={all || blockLabels[type]} {...press} onKeyDown={key}>{content}</button>;
  if (!plain && cell?.cut && onRead) return <button type="button" className="cwd-cell" {...props} aria-label={all} aria-haspopup="dialog" onClick={(event) => onRead(event.currentTarget)}>{content}</button>;
  return <div className="cwd-cell" {...props} title={cell?.cut ? all : undefined}>{content}</div>;
}

function Built({ custom: sent, title }: { custom: CustomWidget; title?: string }) {
  const custom = drawnCustom(sent), root = useRef<HTMLDivElement>(null), opener = useRef<HTMLElement | null>(null), more = useRef<HTMLButtonElement>(null);
  const room = useRoom(root), card = useCardSize(root);
  const { ctx, history } = useBlockData(custom), { shortcuts } = useProfile();
  const { execute, dialog } = useDeviceBlocks();
  const [open, setOpen] = useState(false);
  const show = (from: HTMLElement | null) => { opener.current = from; setOpen(true); };
  const icons = useModule(custom.blocks.some((block) => block.sign) ? signs : null);
  const blocks = custom.blocks.flatMap((block) => showBlock(block, ctx, icons?.signIcon(block.sign)) ?? []), pieces = blocks.map((b) => b.piece);
  // The same card gets the same arrangement; it is worked out anew only when something it counts with changed.
  const last = useRef<{ key: string; plan: Plan } | null>(null);
  const key = JSON.stringify([pieces, custom.layout, custom.columns, room, !room.em]);
  if (last.current?.key !== key) last.current = { key, plan: arrange(pieces, custom, room) };
  const { plan } = last.current;
  // The title line shows a name the person gave the widget, where it has room for it; "Custom widget" says nothing.
  const name = title?.trim(), headed = !blocks.length || (!!name && card.height >= 150 && card.width >= nameWidth(name, 1) * 15 * room.scale + 52);
  const chip = plan.hidden > 0 && !plan.card && !plan.slim ? blocks.length - plan.hidden : -1, plus = <PlusChip ref={more} count={plan.hidden} onOpen={() => show(more.current)} />;
  // The corners of everything with a surface go by its shorter side, as on the other cards of buttons.
  const edge = Math.min(...plan.rows.flatMap((row) => row.cells.filter((cell) => cell.at === chip || cell.button).map((cell) => Math.min(cell.width, row.height))));
  const view = (shown: Shown, place?: { cell: Cell; height: number }) => <BlockView key={shown.block.id} shown={shown} picture={startsPicture(shown.block, shortcuts)} {...place} plain={!!place && plan.card} history={history[shown.block.id] ?? []} execute={execute} onRead={show} />;
  return <>
    <div ref={root} className="cw-device" data-named={headed || undefined} data-alone={blocks.length === 1 ? blocks[0].block.type : undefined}
      data-tiles={(blocks.length > 0 && blocks.every(({ block }) => block.type === "button" || block.type === "toggle")) || undefined} data-slim={plan.slim > 0 || undefined} data-aside={plan.aside > 0 || undefined}
      style={{ gap: `${px(plan.apart)} ${px(plan.gap)}`, ...(edge < Infinity ? { "--edge": px(edge) } : {}), ...(plan.slim ? { "--slim": px(plan.slim), "--rows": plan.rows.length } : {}), ...(plan.card && plan.hidden ? { "--aside": px(plan.aside), "--foot": px(plan.foot) } : {}) } as CSSProperties}>
      {plan.rows.map((row, i) => <div key={i} className="cwd-row" style={{ gap: px(plan.card ? Math.max(row.gap, 12) : row.gap) }}>
        {row.cells.map((cell) => (cell.at === chip ? <span key="more" className="cwd-cell cwd-more" style={{ width: px(cell.width), height: px(row.height) }}>{plus}</span>
          : view(blocks[cell.at], { cell, height: row.height })))}
      </div>)}
      {plan.slim > 0 && <span className="cwd-cell cwd-more">{plus}</span>}
      {plan.card && <button type="button" className="cwd-open" aria-haspopup="dialog" aria-label={`${name || t("Eigenes Widget")} · ${t("Alle zeigen")}`} onClick={(event) => show(event.currentTarget)}>{plan.hidden > 0 && <span aria-hidden="true">+{plan.hidden}</span>}</button>}
    </div>
    {open && <WidgetSheet title={name || t("Eigenes Widget")} icon={<Blocks size={18} />} returnFocus={opener} onClose={() => setOpen(false)}><div className="cwd-sheet">{blocks.map((shown) => view(shown))}</div></WidgetSheet>}
    {dialog}
  </>;
}

/** The built widget, or that nothing is built yet (that is done on the PC). */
export function CustomDevice({ custom, title }: { custom?: CustomWidget; title?: string }) {
  if (custom?.blocks.length) return <Built custom={custom} title={title} />;
  return <DeviceEmpty icon={Blocks} title={t("Noch leer")} detail={t("Am PC einrichten.")} />;
}
