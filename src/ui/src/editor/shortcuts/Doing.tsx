// What a button does, as both editors show it: one step with its value, or several as cards one below the other, and one more after it.
import "../../locales/en-editors";
import "../../locales/en-settings35";
import "../../locales/en-shortcut-editor";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, ChevronRight, CircleAlert, GripVertical, LoaderCircle, Plus, RotateCcw, X, type LucideIcon } from "lucide-react";
import type { StepFields } from "../../actions/stepCheck";
import { useDeckActions } from "../../DeckContext";
import { t } from "../../i18n";
import { ChosenCard, Field, Fold, intoView, TypedInput } from "../controls";
import { pictureId, ProgramPicture } from "./ProgramPicture";
import { useSort } from "./sort";
import { hasValue, StepValue } from "./StepValue";
import { canGrow, maxSteps, onlyLast, say, type Known } from "./steps";
import type { Outcome } from "./useTrial";

export interface DoingProps {
  steps: readonly StepFields[];
  known: Known;
  /** How each step ended when it was tried. */
  trial: ReadonlyMap<number, Outcome>;
  /** The step to begin with, open. */
  first?: number;
  /** The names its ways to the shelf have, so the focus finds back to them. */
  swapName: (step: number | "next") => string;
  onSteps: (change: (steps: StepFields[]) => StepFields[], then?: () => void) => void;
  /** Something else in the place of this step. */
  onSwap: (step: number) => void;
  onNext: () => void;
  onAgain: (from: number) => void;
}
export function Doing({ steps, known, trial, first, swapName, onSteps, onSwap, onNext, onAgain }: DoingProps) {
  const [open, setOpen] = useState<number | null>(first ?? null), many = steps.length > 1, only = steps[0]!, one = say(only, known);
  return <>
    {many ? <Steps steps={steps} known={known} trial={trial} open={open} onOpen={setOpen} swapName={swapName} onSteps={onSteps} onSwap={onSwap} onAgain={onAgain} />
      : <><ChosenCard icon={one.icon} picture={pictureOf(only, one.icon, known)} name={one.name} line={one.line} action={t("Etwas anderes tun")} what={swapName(0)} onChange={() => onSwap(0)} />
        <StepValue step={only} known={known} onChange={(next) => onSteps(() => [next])} /></>}
    {canGrow(steps) ? <button type="button" className="we-quiet we-next" data-swap={swapName("next")} onClick={onNext}><Plus size={18} aria-hidden="true" />{many ? t("Noch ein Schritt") : t("Danach noch etwas tun")}</button>
      : steps.length >= maxSteps && <p className="we-hint">{t("Mehr als {n} Schritte gehen nicht.", { n: maxSteps })}</p>}
  </>;
}
/** What a program starts with: seldom needed. Nothing for everything else. */
export function ProgramFields({ steps, onSteps }: Pick<DoingProps, "steps" | "onSteps">) {
  const only = steps[0]!;
  return steps.length > 1 || (only.type !== "app" && only.type !== "script") ? null : <><Field label={t("Startargumente")}><TypedInput value={only.arguments ?? ""} maxLength={2000} onWrite={(text) => onSteps(([s]) => [withField(s!, "arguments", text)])} /></Field>
    <Folder value={only.workingDirectory} onChange={(path) => onSteps(([s]) => [withField(s!, "workingDirectory", path)])} /></>;
}

/** What a step starts with its own icon; undefined: it has a symbol. */
const pictureOf = (step: StepFields, icon: LucideIcon, known: Known) => { const id = pictureId(step, known.programs); return id && <ProgramPicture id={id} icon={icon} />; };
/** The step with a field, or without it when nothing is in it. */
function withField(step: StepFields, field: "arguments" | "workingDirectory", text: string): StepFields {
  const next = { ...step };
  if (text.trim()) next[field] = text; else delete next[field];
  return next;
}
function Folder({ value, onChange }: { value: string | undefined; onChange: (path: string) => void }) {
  const { run } = useDeckActions();
  return <div className="we-group"><h4>{t("Startordner")}</h4><div className="we-starts"><button type="button" className="we-quiet" onClick={() => void run("project.pick").then((path) => { if (typeof path === "string" && path) onChange(path); })}><span className="we-path">{value || t("Der Ordner des Programms")}</span></button>
    {value && <button type="button" className="we-quiet" onClick={() => onChange("")}><X size={18} aria-hidden="true" />{t("Ohne Startordner")}</button>}</div></div>;
}

function Steps({ steps, known, trial, open, onOpen, swapName, onSteps, onSwap, onAgain }: { steps: readonly StepFields[]; known: Known; trial: ReadonlyMap<number, Outcome>; open: number | null; onOpen: (step: number | null) => void } & Pick<DoingProps, "swapName" | "onSteps" | "onSwap" | "onAgain">) {
  const list = useRef<HTMLOListElement>(null), last = steps.length - 1;
  /** A PC action stays the last one: nothing after it would run. */
  const may = (from: number, to: number) => to >= 0 && to <= last && !onlyLast(steps[from]!) && !(to === last && onlyLast(steps[last]!));
  const move = (from: number, to: number) => {
    const at = to === last && onlyLast(steps[last]!) ? last - 1 : to;
    if (at === from || !may(from, at)) return;
    onSteps((all) => { const next = [...all], [one] = next.splice(from, 1); next.splice(at, 0, one!); return next; }, () => { if (open !== null) onOpen(open === from ? at : open > from && open <= at ? open - 1 : open < from && open >= at ? open + 1 : open); });
  };
  const { held, lift, styleOf } = useSort(list, ":scope > li", move);
  const failing = [...trial].find(([, { state }]) => state === "failed")?.[0];
  useEffect(() => { if (failing !== undefined) intoView(list.current?.querySelector(`[data-step="${failing}"]`)); }, [failing]);
  useEffect(() => { if (open !== null) intoView(list.current?.querySelector(`[data-step="${open}"]`)); }, [open]);
  return <ol ref={list} className="we-chain" data-sorting={held ? "" : undefined}>{steps.map((step, i) => {
    const { name, line, icon: Icon, gone } = say(step, known), result = trial.get(i), shown = open === i && !held, fixed = onlyLast(step), id = `we-step-${i}`;
    return <li key={i} data-step={i} data-open={shown || undefined} data-state={result?.state} data-held={held?.from === i || undefined} style={styleOf(i)}>
      <div className="we-step">
        <button type="button" className="we-grip" aria-label={t("Schritt {n} verschieben: {name}", { n: i + 1, name })} title={fixed ? t("Bleibt der letzte Schritt") : t("Ziehen zum Sortieren")} aria-disabled={fixed || undefined}
          onPointerDown={(event) => { if (!fixed) lift(event.nativeEvent, i); }} onKeyDown={(event) => { const by = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0; if (!by) return; event.preventDefault(); if (may(i, i + by)) { const grip = event.currentTarget; move(i, i + by); window.setTimeout(() => grip.closest("ol")?.querySelectorAll<HTMLElement>(".we-grip")[i + by]?.focus()); } }}>
          <GripVertical size={18} aria-hidden="true" /></button>
        <button type="button" className="we-step-main" aria-expanded={shown} aria-controls={shown ? id : undefined} aria-label={`${t("Schritt {n}", { n: i + 1 })}: ${[name, line].filter(Boolean).join(", ")}`} data-swap={swapName(i)} onClick={() => onOpen(shown ? null : i)}>
          {pictureOf(step, Icon, known) ?? <Icon size={24} aria-hidden="true" />}<span><strong>{name}</strong>{result?.state === "failed" ? <small className="we-wrong" role="alert">{result.error || t("Das hat gerade nicht geklappt.")}</small> : result?.state === "partial" ? <small>{t("Hat zum Teil geklappt.")}</small> : line && <small data-gone={gone || undefined}>{line}</small>}</span>
          {result?.state === "running" ? <LoaderCircle className="we-turns" size={20} aria-label={t("Läuft …")} /> : result?.state === "done" ? <Check className="we-good" size={20} aria-label={t("Hat geklappt.")} /> : result?.state === "failed" ? <CircleAlert className="we-bad" size={20} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}</button>
        <button type="button" className="we-icon" aria-label={t("{name} entfernen", { name })} title={t("{name} entfernen", { name })} onClick={() => { onOpen(null); onSteps((all) => all.filter((_, at) => at !== i)); }}><X size={18} aria-hidden="true" /></button>
      </div>
      {result?.state === "failed" && <button type="button" className="we-quiet we-again" onClick={() => onAgain(i)}><RotateCcw size={18} aria-hidden="true" />{t("Ab hier noch mal")}</button>}
      {shown && <div id={id} className="we-step-more">
        {hasValue(step) && <StepValue step={step} known={known} pauses={steps.reduce((sum, one, at) => sum + (at !== i && one.type === "wait" ? Number(one.value) : 0), 0)} onChange={(next) => onSteps((all) => all.map((one, at) => (at === i ? next : one)))} />}
        {(step.type === "app" || step.type === "script") && <Fold title={t("Mehr einstellen")}><ProgramFields steps={[step]} onSteps={(change) => onSteps((all) => all.map((one, at) => (at === i ? change([one])[0]! : one)))} /></Fold>}
        <div className="we-step-moves"><button type="button" className="we-quiet" disabled={!may(i, i - 1)} onClick={() => move(i, i - 1)}><ArrowUp size={18} aria-hidden="true" />{t("Früher")}</button>
          <button type="button" className="we-quiet" disabled={!may(i, i + 1)} onClick={() => move(i, i + 1)}><ArrowDown size={18} aria-hidden="true" />{t("Später")}</button>
          <button type="button" className="we-quiet" onClick={() => onSwap(i)}>{t("Etwas anderes tun")}</button></div>
      </div>}
    </li>; })}</ol>;
}
