// A clock face in a card of a phone or tablet: measures the card and the fonts and draws the plan of facePlan.ts – the
// time at its planned size, place and date below it or beside it. Sizes stand inline: they are results, not rules.
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { zoneOffset } from "../featureConfig";
import { levelZoom } from "../widgets/direct/controlStyle";
import type { ClockOptions } from "./clockConfig";
import { dateSteps, timeParts, timeText, zoneName } from "./clockTime";
import { digitForms, faceSteps, placeText, planFace, type DigitForms, type Em, type FaceBox, type FacePlan, type FaceText } from "./facePlan";

export interface MeasuredBox extends FaceBox { font: string; digits: string }
/** The box, the text size and the fonts of a face, while `on`; null before the first measuring. The box is the card's own
 * size on every level of its body (remote/fitLevel.ts): a plan made for a smaller level's larger pixels would never fit
 * the full one again. */
export function useFaceBox(root: RefObject<HTMLElement | null>, on: boolean): MeasuredBox | null {
  const [box, setBox] = useState<MeasuredBox | null>(null);
  const read = () => {
    const el = root.current;
    if (!on || !el) return;
    const style = getComputedStyle(el), zoom = levelZoom(el), width = Math.round(el.clientWidth * zoom), height = Math.round(el.clientHeight * zoom);
    const next = { width, height, scale: Number(style.getPropertyValue("--font-scale")) || 1, font: style.fontFamily, digits: style.getPropertyValue("--clock-font").trim() || style.fontFamily };
    setBox((old) => old && old.width === width && old.height === height && old.scale === next.scale && old.font === next.font && old.digits === next.digits ? old : next);
  };
  // After every drawing too: another font or text size changes no box.
  useLayoutEffect(read);
  useLayoutEffect(() => {
    const el = root.current;
    if (!on || !el || typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [root, on]);   // eslint-disable-line react-hooks/exhaustive-deps -- read uses only root and on
  return on && box && box.width > 0 && box.height > 0 ? box : null;
}

/** The plan for a card, made again only when the card or what it shows (`key`) changes: a ticking second changes neither. */
export function usePlan<T>(box: MeasuredBox | null, key: string, make: (box: MeasuredBox) => T): T | null {
  const kept = useRef<{ box: MeasuredBox; key: string; plan: T } | null>(null);
  if (!box) return null;
  if (kept.current?.box !== box || kept.current.key !== key) kept.current = { box, key, plan: make(box) };
  return kept.current.plan;
}

export interface FaceFont { weight: number; spacing?: number; upper?: boolean }
let pen: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();
function widthOf(text: string, family: string, { weight, spacing = 0, upper }: FaceFont): number {
  // Every digit as "0": the plan stays the same from minute to minute.
  const shown = (upper ? text.toUpperCase() : text).replace(/\d/g, "0"), key = `${weight} ${family} ${shown}`;
  let width = widths.get(key);
  if (width === undefined) {
    if (pen === undefined) pen = document.createElement("canvas").getContext("2d");
    if (pen) pen.font = `${weight} 100px ${family}`;
    width = pen ? pen.measureText(shown).width / 100 : [...shown].reduce((sum, ch) => sum + (/[:.,·| ]/.test(ch) ? .28 : /[A-ZÄÖÜ]/.test(ch) ? .68 : .56), 0);
    if (widths.size > 400) widths.clear();
    widths.set(key, width);
  }
  return width * 1.02 + spacing * shown.length;
}
/** Text widths of a face in its own fonts: the digits' weight, the texts' weight (the place's name always 600, the texts in the
 * LCD's housing 700). */
export const emOf = (box: MeasuredBox, digits: FaceFont, text: FaceFont = { weight: 550 }): Em => (value, kind = "text") =>
  kind === "digits" ? widthOf(value, box.digits, digits) : kind === "strong" ? widthOf(value, box.digits, { weight: 650 }) : widthOf(value, box.font, kind === "place" ? { weight: 600 } : kind === "strip" ? { weight: 700, spacing: .06 } : text);

/** The clock's place: `key` for usePlan and its line on a card. */
export function placeOf(o: ClockOptions, now: Date) {
  const name = zoneName(o.zone, o.zoneLabel), offset = name ? zoneOffset(o.zone, now) : "";
  return { key: name + offset, on: (card: FaceBox, em: Em) => placeText(card, name, offset, em) };
}
/** The time as a text beside or below a picture of it (dial, rings, dots, arc); only a card too small for AM/PM has it
 * without. Its room is the same all day: at ten o'clock nothing changes its place. */
export function saidTime(now: Date, o: ClockOptions, em: Em, size: number, ampm = o.hour12): FaceText {
  const p = timeParts(now, o.zone, o.hour12), half = ampm && p.ampm;
  return { key: "time", lines: [half || !p.ampm ? timeText(now, o.zone, o.hour12) : `${p.hh}:${p.mm}`], size, wide: em(half ? "00:00 AM" : "00:00", "strong") * size };
}
/** Where the small texts of hours above minutes stand: on a line below, or AM/PM alone behind the minutes ("side"). */
export const towerOf = (name?: string) => (name?.startsWith("tower") ? name === "tower ampm" ? "side" : "" : undefined);
/** A time made of digits, drawn at the plan's unit (`draw`), with place and date; without a box `fallback`. */
export function PlannedDigits({ o, now, box, digits, fonts = { weight: 700 }, text, draw, fallback }: {
  o: ClockOptions; now: Date; box: MeasuredBox | null; digits: (em: Em) => DigitForms; fonts?: FaceFont; text?: FaceFont;
  draw: (plan: FacePlan) => ReactNode; fallback: ReactNode;
}) {
  const place = placeOf(o, now), dates = dateSteps(now, o);
  const plan = usePlan(box, JSON.stringify([o.design, o.seconds, o.hour12, place.key, dates]), (card) => {
    const em = emOf(card, fonts, text), forms = digits(em);
    return planFace(card, faceSteps(o, place.on(card, em), dates, (step) => digitForms(forms, step, card)), em);
  });
  return plan ? <Planned plan={plan}>{draw(plan)}</Planned> : fallback;
}

/** The time as planned (children) with its texts. `nodes`: a text drawn with more than its plain lines. */
export function Planned({ plan, children, nodes = {} }: { plan: FacePlan; children: ReactNode; nodes?: Partial<Record<FaceText["key"], ReactNode>> }) {
  // The place stands above the time, like a heading, and the other texts below it; beside the time they are one block.
  const write = (texts: readonly FaceText[]) => texts.length > 0 && <div className="face-texts">
    {texts.map(({ key, lines, size = 1, offset }) => <span key={key} className={`face-${key}`} style={{ fontSize: plan.text * size }}>
      {nodes[key] ?? lines.map((line) => <span key={line}>{line}{offset && <small>{offset}</small>}</span>)}
    </span>)}
  </div>;
  const above = (key: FaceText["key"]) => key === "zone" && !plan.beside, texts = plan.texts.filter(({ key }) => key !== "strip");
  return <div className="face-plan" data-beside={plan.beside || undefined} style={{ padding: `${plan.pad.y}px ${plan.pad.x}px`, gap: plan.gap }}>
    {write(texts.filter(({ key }) => above(key)))}
    {children}
    {write(texts.filter(({ key }) => !above(key)))}
  </div>;
}
