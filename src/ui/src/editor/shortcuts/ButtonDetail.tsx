// One button, opened at the left where the shelf was: its symbol and name, what a tap does (one step, or several as cards one below
// the other), trying it out, and whether it asks. What is needed seldom stands below "Mehr". A choice counts at once.
import "../../locales/en-editors";
import "../../locales/en-settings35";
import "../../locales/en-shortcut-editor";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Check, CircleHelp, Copy, ImagePlus, Play, RotateCcw, Square, Trash2 } from "lucide-react";
import { everyTime, setEveryTime } from "../../actions/asking";
import { asksOnce } from "../../actions/catalogue";
import { t } from "../../i18n";
import { needsNewer, newerShortcut } from "../../newer";
import type { Shortcut } from "../../types";
import { ShortcutIcon } from "../../widgets/Shortcuts";
import { ChosenCard, Field, Fold, NameInput, SwitchRow, TypedInput } from "../controls";
import { SignPicker } from "../SignPicker";
import { focusOn } from "../way";
import { Doing, ProgramFields, type DoingProps } from "./Doing";
import { endsSession, say, stepsOf, type Known } from "./steps";
import { useTrial } from "./useTrial";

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
  onSteps: DoingProps["onSteps"];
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
  const steps = stepsOf(shortcut), many = steps.length > 1, /** Steps of a later version among known ones stand in the list like the others. */ newer = newerShortcut(shortcut) && !shortcut.steps, [symbols, showSymbols] = useState(false), body = useRef<HTMLDivElement>(null);
  const trial = useTrial(shortcut), ends = steps.some(endsSession), tries = steps.some((one) => !endsSession(one)), only = steps[0]!, one = say(only, known);
  useEffect(() => { if (first !== undefined) body.current?.querySelector(`[data-step="${first}"]`)?.scrollIntoView?.({ block: "nearest" }); }, [first]);
  const set = (patch: Partial<Shortcut>) => change((s) => { const next = { ...s, ...patch }; for (const key of Object.keys(patch) as (keyof Shortcut)[]) if (patch[key] === undefined) delete next[key]; return next; });
  const outcome = many ? undefined : trial.states.get(0), failed = outcome?.state === "failed";
  const every = everyTime(shortcut), asks = <SwitchRow label={t("Jedes Mal fragen")} checked={every} onChange={(on) => change((s) => { setEveryTime(s, on); return s; })}
    detail={every ? t("Zeigt vor jedem Start, was gleich passiert.") : asksOnce(shortcut) ? t("Aus einer Datei: fragt nur beim ersten Start.") : t("Startet sofort.")} />;
  const inSight = many || ends, left = many ? steps.find(endsSession) : undefined;
  /** The symbols go once one is chosen; the focus is where they came from. */
  const chosen = () => { showSymbols(false); focusOn(".we-left .we-sign"); };
  return <div className="we-detail">
    <header>
      <button type="button" className="we-icon we-back" aria-label={t("Zurück zur Auswahl")} title={t("Zurück zur Auswahl")} onClick={onBack}><ArrowLeft size={22} aria-hidden="true" /></button>
      {!newer && <button type="button" className="we-icon we-sign" aria-label={t("Symbol ändern")} title={t("Symbol ändern")} aria-expanded={symbols} onClick={() => showSymbols(!symbols)}><ShortcutIcon shortcut={shortcut} /></button>}
      <NameInput label={t("Name des Knopfs")} value={shortcut.label} maxLength={60} placeholder={one.name} onWrite={(label) => { if (label.trim()) set({ label: label.trim() }); }} />
    </header>
    {newer ? <div className="we-body"><p className="we-hint">{t("Du kannst den Knopf umbenennen, verschieben, kopieren und löschen.")}</p><ChosenCard icon={CircleHelp} name={t(needsNewer)} action={t("Etwas anderes tun")} what="step-0" onChange={() => onSwap(0)} /></div> : <div ref={body} className="we-body">
      {symbols && <div className="we-group"><div className="we-starts"><button type="button" className="we-quiet" onClick={() => { chosen(); onPicture(); }}><ImagePlus size={18} aria-hidden="true" />{t("Eigenes Bild")}</button>
        <button type="button" className="we-quiet" onClick={() => { chosen(); onUsual(); }}><RotateCcw size={18} aria-hidden="true" />{t("Wie am Anfang")}</button></div>
        <SignPicker value={shortcut.icon ? undefined : shortcut.sign} onChange={(name) => { set({ sign: name, icon: undefined }); chosen(); }} /></div>}

      <h3>{many ? t("Das passiert der Reihe nach") : t("Das passiert beim Tippen")}</h3>
      <Doing steps={steps} known={known} trial={trial.states} first={first} swapName={(step) => `step-${step}`} onSteps={onSteps} onSwap={onSwap} onNext={onNext} onAgain={(from) => trial.start(from)} />
      {inSight && asks}
      {others > 0 && <p className="we-hint">{others === 1 ? t("Diesen Knopf gibt es noch an einer anderen Stelle. Er ändert sich dort mit.") : t("Diesen Knopf gibt es noch an {n} anderen Stellen. Er ändert sich dort mit.", { n: others })}</p>}

      <Fold title={t("Mehr einstellen")}>
        {!inSight && asks}
        <ProgramFields steps={steps} onSteps={onSteps} />
        <Field label={t("Gruppe")}><TypedInput value={shortcut.group ?? ""} maxLength={60} placeholder={t("Zum Beispiel Spiele")} list="we-groups" onWrite={(text) => set({ group: text.trim() || undefined })} /><datalist id="we-groups">{groups.map((group) => <option key={group} value={group} />)}</datalist></Field>
        <div className="we-group"><h4>{t("Platz auf der Karte")}</h4><div className="we-starts">
          <button type="button" className="we-quiet" disabled={at <= 0} onClick={() => onMove(-1)}><ArrowUp size={18} aria-hidden="true" />{t("Weiter nach vorn")}</button>
          <button type="button" className="we-quiet" disabled={at >= count - 1} onClick={() => onMove(1)}><ArrowDown size={18} aria-hidden="true" />{t("Weiter nach hinten")}</button></div></div>
      </Fold>
    </div>}
    {(failed || (!tries && !newer) || (outcome?.state === "partial")) && <p className={failed ? "we-wrong we-said" : "we-hint we-said"} role={failed ? "alert" : undefined}>{failed ? outcome.error || t("Das hat gerade nicht geklappt.") : !tries ? t("„{name}“ lässt sich hier nicht ausprobieren: Dein PC würde es wirklich tun.", { name: one.name }) : t("Hat zum Teil geklappt.")}</p>}
    {left && <p className="we-hint we-said">{t("Ausprobieren lässt „{name}“ aus.", { name: say(left, known).name })}</p>}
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

