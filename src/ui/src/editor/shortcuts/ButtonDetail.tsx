// One button, opened at the left where the shelf was: its symbol and name, what a tap does (one step, or several as cards one below
// the other), trying it out, and whether it asks. What is needed seldom stands below "Mehr". A choice counts at once.
import "../../locales/en-editors";
import "../../locales/en-settings35";
import "../../locales/en-shortcut-editor";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Check, ChevronRight, CircleAlert, CircleHelp, Copy, GripVertical, ImagePlus, LoaderCircle, Play, Plus, RotateCcw, Square, Trash2, X, type LucideIcon } from "lucide-react";
import { everyTime, setEveryTime } from "../../actions/asking";
import { asksOnce } from "../../actions/catalogue";
import type { StepFields } from "../../actions/stepCheck";
import { useDeckActions } from "../../DeckContext";
import { t } from "../../i18n";
import { needsNewer, newerShortcut } from "../../newer";
import type { Shortcut } from "../../types";
import { ShortcutIcon } from "../../widgets/Shortcuts";
import { ChosenCard, Field, Fold, NameInput, SwitchRow, TypedInput } from "../controls";
import { signNames } from "../signNames";
import { signs } from "../signs";
import { pictureId, ProgramPicture } from "./ProgramPicture";
import { useSort } from "./sort";
import { hasValue, StepValue } from "./StepValue";
import { endsSession, maxSteps, onlyLast, say, stepsOf, type Known } from "./steps";
import { useTrial, type Outcome } from "./useTrial";

export interface ButtonDetailProps {
  shortcut: Shortcut;
  known: Known;
  /** On so many other cards and in so many other places as well. */
  others: number;
  /** Its place on the card, and how many there are. */
  at: number;
  count: number;
  /** No room for a copy. */
  full: boolean;
  groups: readonly string[];
  /** The step to begin with, open. */
  step?: number;
  change: (change: (shortcut: Shortcut) => Shortcut) => void;
  onSteps: (change: (steps: StepFields[]) => StepFields[], then?: () => void) => void;
  onPicture: () => void;
  /** Name, symbol and picture as they come by themselves. */
  onUsual: () => void;
  /** Something else in the place of this step. */
  onSwap: (step: number) => void;
  onNext: () => void;
  onBack: () => void;
  onCopy: () => void;
  onRemove: () => void;
  onMove: (by: number) => void;
}

export function ButtonDetail({ shortcut, known, others, at, count, full, groups, step: first, change, onSteps, onPicture, onUsual, onSwap, onNext, onBack, onCopy, onRemove, onMove }: ButtonDetailProps) {
  const steps = stepsOf(shortcut), many = steps.length > 1, /** Steps of a later version among known ones stand in the list like the others. */ newer = newerShortcut(shortcut) && !shortcut.steps, [symbols, showSymbols] = useState(false), [open, setOpen] = useState<number | null>(first ?? null), body = useRef<HTMLDivElement>(null);
  const trial = useTrial(shortcut), ends = steps.some(endsSession), tries = steps.some((one) => !endsSession(one)), only = steps[0]!, one = say(only, known);
  useEffect(() => { if (first !== undefined) body.current?.querySelector(`[data-step="${first}"]`)?.scrollIntoView?.({ block: "nearest" }); }, [first]);
  const set = (patch: Partial<Shortcut>) => change((s) => { const next = { ...s, ...patch }; for (const key of Object.keys(patch) as (keyof Shortcut)[]) if (patch[key] === undefined) delete next[key]; return next; });
  const outcome = many ? undefined : trial.states.get(0), failed = outcome?.state === "failed";
  const every = everyTime(shortcut), asks = <SwitchRow label={t("Jedes Mal fragen")} checked={every} onChange={(on) => change((s) => { setEveryTime(s, on); return s; })}
    detail={every ? t("Zeigt vor jedem Start, was gleich passiert.") : asksOnce(shortcut) ? t("Aus einer Datei: fragt nur beim ersten Start.") : t("Startet sofort.")} />;
  const program = !many && (only.type === "app" || only.type === "script"), inSight = many || ends;
  return <div className="we-detail">
    <header>
      <button type="button" className="we-icon we-back" aria-label={t("Zurück zur Auswahl")} title={t("Zurück zur Auswahl")} onClick={onBack}><ArrowLeft size={22} aria-hidden="true" /></button>
      {!newer && <button type="button" className="we-icon we-sign" aria-label={t("Symbol ändern")} title={t("Symbol ändern")} aria-expanded={symbols} onClick={() => showSymbols(!symbols)}><ShortcutIcon shortcut={shortcut} /></button>}
      <NameInput label={t("Name des Knopfs")} value={shortcut.label} maxLength={60} placeholder={one.name} onWrite={(label) => { if (label.trim()) set({ label: label.trim() }); }} />
    </header>
    {newer ? <div className="we-body"><p className="we-hint">{t("Du kannst den Knopf umbenennen, verschieben, kopieren und löschen.")}</p><ChosenCard icon={CircleHelp} name={t(needsNewer)} action={t("Etwas anderes tun")} what="step-0" onChange={() => onSwap(0)} /></div> : <div ref={body} className="we-body">
      {symbols && <div className="we-group"><div className="we-signs" role="radiogroup" aria-label={t("Symbol")}>{Object.entries(signs).map(([name, Icon]) => <button key={name} type="button" role="radio" aria-checked={!shortcut.icon && name === shortcut.sign} aria-label={t(signNames[name]!)} title={t(signNames[name]!)}
        onClick={() => { set({ sign: name, icon: undefined }); showSymbols(false); }}><Icon size={24} aria-hidden="true" /></button>)}</div>
        <div className="we-starts"><button type="button" className="we-quiet" onClick={() => { showSymbols(false); onPicture(); }}><ImagePlus size={18} aria-hidden="true" />{t("Eigenes Bild")}</button>
          <button type="button" className="we-quiet" onClick={() => { showSymbols(false); onUsual(); }}><RotateCcw size={18} aria-hidden="true" />{t("Wie am Anfang")}</button></div></div>}

      <h3>{many ? t("Das passiert der Reihe nach") : t("Das passiert beim Tippen")}</h3>
      {many ? <Steps steps={steps} known={known} trial={trial.states} open={open} onOpen={setOpen} onSteps={onSteps} onSwap={onSwap} onAgain={(from) => trial.start(from)} />
        : <><ChosenCard icon={one.icon} picture={pictureOf(only, one.icon, known)} name={one.name} line={one.line} action={t("Etwas anderes tun")} what="step-0" onChange={() => onSwap(0)} />
          <StepValue step={only} known={known} onChange={(next) => onSteps(() => [next])} /></>}
      {steps.length < maxSteps ? <button type="button" className="we-quiet we-next" onClick={onNext}><Plus size={18} aria-hidden="true" />{many ? t("Noch ein Schritt") : t("Danach noch etwas tun")}</button>
        : <p className="we-hint">{t("Mehr als {n} Schritte gehen nicht.", { n: maxSteps })}</p>}
      {inSight && asks}
      {others > 0 && <p className="we-hint">{others === 1 ? t("Diesen Knopf gibt es noch an einer anderen Stelle. Er ändert sich dort mit.") : t("Diesen Knopf gibt es noch an {n} anderen Stellen. Er ändert sich dort mit.", { n: others })}</p>}

      <Fold title={t("Mehr einstellen")}>
        {!inSight && asks}
        {program && <><Field label={t("Startargumente")}><TypedInput value={only.arguments ?? ""} maxLength={2000} onWrite={(text) => onSteps(([s]) => [withField(s!, "arguments", text)])} /></Field>
          <Folder value={only.workingDirectory} onChange={(path) => onSteps(([s]) => [withField(s!, "workingDirectory", path)])} /></>}
        <Field label={t("Gruppe")}><TypedInput value={shortcut.group ?? ""} maxLength={60} placeholder={t("Zum Beispiel Spiele")} list="we-groups" onWrite={(text) => set({ group: text.trim() || undefined })} /><datalist id="we-groups">{groups.map((group) => <option key={group} value={group} />)}</datalist></Field>
        <div className="we-group"><h4>{t("Platz auf der Karte")}</h4><div className="we-starts">
          <button type="button" className="we-quiet" disabled={at <= 0} onClick={() => onMove(-1)}><ArrowUp size={18} aria-hidden="true" />{t("Weiter nach vorn")}</button>
          <button type="button" className="we-quiet" disabled={at >= count - 1} onClick={() => onMove(1)}><ArrowDown size={18} aria-hidden="true" />{t("Weiter nach hinten")}</button></div></div>
      </Fold>
    </div>}
    {(failed || (!tries && !newer) || (outcome?.state === "partial")) && <p className={failed ? "we-wrong we-said" : "we-hint we-said"} role={failed ? "alert" : undefined}>{failed ? outcome.error || t("Das hat gerade nicht geklappt.") : !tries ? t("„{name}“ lässt sich hier nicht ausprobieren: Dein PC würde es wirklich tun.", { name: one.name }) : t("Hat zum Teil geklappt.")}</p>}
    <footer>
      {!newer && <button type="button" className="we-try" disabled={!tries} data-running={trial.running || undefined} onClick={() => (trial.running ? trial.stop() : trial.start())}>
        {trial.running ? <Square size={18} fill="currentColor" aria-hidden="true" /> : outcome?.state === "done" ? <Check size={20} aria-hidden="true" /> : <Play size={18} fill="currentColor" aria-hidden="true" />}
        <span>{trial.running ? t("Stopp") : t("Ausprobieren")}</span></button>}
      <span />
      <button type="button" className="we-icon" aria-label={t("Knopf kopieren")} title={t("Knopf kopieren")} disabled={full} onClick={onCopy}><Copy size={20} aria-hidden="true" /></button>
      <button type="button" className="we-icon" aria-label={t("Knopf löschen")} title={t("Knopf löschen")} onClick={onRemove}><Trash2 size={20} aria-hidden="true" /></button>
    </footer>
    <p className="sr-only" role="status">{trial.running ? t("Läuft …") : !many && outcome?.state === "done" ? t("Hat geklappt.") : ""}</p>
  </div>;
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

function Steps({ steps, known, trial, open, onOpen, onSteps, onSwap, onAgain }: { steps: readonly StepFields[]; known: Known; trial: ReadonlyMap<number, Outcome>; open: number | null; onOpen: (step: number | null) => void; onSteps: ButtonDetailProps["onSteps"]; onSwap: (step: number) => void; onAgain: (from: number) => void }) {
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
  useEffect(() => { if (failing !== undefined) list.current?.querySelector(`[data-step="${failing}"]`)?.scrollIntoView?.({ block: "nearest" }); }, [failing]);
  return <ol ref={list} className="we-chain" data-sorting={held ? "" : undefined}>{steps.map((step, i) => {
    const { name, line, icon: Icon, gone } = say(step, known), result = trial.get(i), shown = open === i && !held, fixed = onlyLast(step), id = `we-step-${i}`;
    return <li key={i} data-step={i} data-state={result?.state} data-held={held?.from === i || undefined} style={styleOf(i)}>
      <div className="we-step">
        <button type="button" className="we-grip" aria-label={t("Schritt {n} verschieben: {name}", { n: i + 1, name })} title={fixed ? t("Bleibt der letzte Schritt") : t("Ziehen zum Sortieren")} aria-disabled={fixed || undefined}
          onPointerDown={(event) => { if (!fixed) lift(event.nativeEvent, i); }} onKeyDown={(event) => { const by = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0; if (!by) return; event.preventDefault(); if (may(i, i + by)) { const grip = event.currentTarget; move(i, i + by); window.setTimeout(() => grip.closest("ol")?.querySelectorAll<HTMLElement>(".we-grip")[i + by]?.focus()); } }}>
          <GripVertical size={18} aria-hidden="true" /></button>
        <button type="button" className="we-step-main" aria-expanded={shown} aria-controls={shown ? id : undefined} aria-label={`${t("Schritt {n}", { n: i + 1 })}: ${[name, line].filter(Boolean).join(", ")}`} data-swap={`step-${i}`} onClick={() => onOpen(shown ? null : i)}>
          {pictureOf(step, Icon, known) ?? <Icon size={24} aria-hidden="true" />}<span><strong>{name}</strong>{result?.state === "failed" ? <small className="we-wrong" role="alert">{result.error || t("Das hat gerade nicht geklappt.")}</small> : result?.state === "partial" ? <small>{t("Hat zum Teil geklappt.")}</small> : line && <small data-gone={gone || undefined}>{line}</small>}</span>
          {result?.state === "running" ? <LoaderCircle className="we-turns" size={20} aria-label={t("Läuft …")} /> : result?.state === "done" ? <Check className="we-good" size={20} aria-label={t("Hat geklappt.")} /> : result?.state === "failed" ? <CircleAlert className="we-bad" size={20} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}</button>
        <button type="button" className="we-icon" aria-label={t("{name} entfernen", { name })} title={t("{name} entfernen", { name })} onClick={() => { onOpen(null); onSteps((all) => all.filter((_, at) => at !== i)); }}><X size={18} aria-hidden="true" /></button>
      </div>
      {result?.state === "failed" && <button type="button" className="we-quiet we-again" onClick={() => onAgain(i)}><RotateCcw size={18} aria-hidden="true" />{t("Ab hier noch mal")}</button>}
      {shown && <div id={id} className="we-step-more">
        {hasValue(step) && <StepValue step={step} known={known} pauses={steps.reduce((sum, one, at) => sum + (at !== i && one.type === "wait" ? Number(one.value) : 0), 0)} onChange={(next) => onSteps((all) => all.map((one, at) => (at === i ? next : one)))} />}
        <div className="we-step-moves"><button type="button" className="we-quiet" disabled={!may(i, i - 1)} onClick={() => move(i, i - 1)}><ArrowUp size={18} aria-hidden="true" />{t("Früher")}</button>
          <button type="button" className="we-quiet" disabled={!may(i, i + 1)} onClick={() => move(i, i + 1)}><ArrowDown size={18} aria-hidden="true" />{t("Später")}</button>
          <button type="button" className="we-quiet" onClick={() => onSwap(i)}>{t("Etwas anderes tun")}</button></div>
      </div>}
    </li>; })}</ol>;
}
