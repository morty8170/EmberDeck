// One part of an own widget, opened at the left where the shelf was: its name, how it looks (with its real value), how large,
// when it turns red, or what a tap does. Everything needed seldom stands below "Mehr". A choice counts at once.
import "../../locales/en-editors";
import "../../locales/en-shortcut-editor";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChartSpline, CircleHelp, Copy, ImagePlus, Play, Plus, Square, Trash2, X } from "lucide-react";
import { everyTime, setEveryTime, withEveryTime } from "../../actions/asking";
import { asksOnce } from "../../actions/catalogue";
import { fromAction } from "../../actions/fromAction";
import { useBlockData } from "../../CustomWidget";
import { useProfile } from "../../DeckContext";
import { actionLabel, formatReading, isOnOffSource, newerBlock, readSource, startsPicture, type Action, type Block, type Context, type CustomWidget, type DataSource, type Rule } from "../../custom";
import { RateGraph } from "../../extraWidgets";
import { t } from "../../i18n";
import { needsNewer } from "../../newer";
import type { Shortcut } from "../../types";
import { unitText, withUnit } from "../../numberFormat";
import { Choices, ChosenCard, ColorField, decimalText, Field, Fold, NameInput, StepRow, SwitchRow, TypedInput } from "../controls";
import { Doing, ProgramFields, type DoingProps } from "../shortcuts/Doing";
import { endsSession, stepsOf, type Known } from "../shortcuts/steps";
import { useTrial } from "../shortcuts/useTrial";
import { signNames } from "../signNames";
import { signIcon, signs } from "../signs";
import { isNumber, limitStep, lookOf, warnColor, warningOf, withLimit, withLook, withWarning, type Look } from "./customDoc";
import { ownEntry, type Does } from "./ownEntry";
import { asButton, asSwitch, instead, type SwapWhat } from "./swap";
import { sameAction, siteName, webAddress, type Thing } from "./things";

/** The thing of the shelf that shows the same value or does the same. */
export const thingOfSource = (things: readonly Thing[], source: DataSource | undefined) => source && things.find((thing) => thing.make().type !== "button" && JSON.stringify(thing.make().source) === JSON.stringify(source));
export const thingOfAction = (things: readonly Thing[], action: Action | undefined, type?: Block["type"]) => {
  const same = action ? things.filter((thing) => thing.id !== "url" && sameAction(thing.make().action, action)) : [];
  return same.find((thing) => thing.make().type === type) ?? same[0];
};
/** What a part is called on the bench and in messages. */
export const partName = (block: Block, things: readonly Thing[]): string => (newerBlock(block) ? t(needsNewer) : block.label?.trim() || (block.type === "text" ? block.text?.replaceAll("{wert}", "").trim() : "")
  || thingOfSource(things, block.source)?.name || thingOfAction(things, block.action)?.name || (block.type === "image" ? t("Bild") : block.type === "text" ? t("Eigener Text") : t("Wert")));

function LookPicture({ look, text, unit, fraction, history }: { look: Look; text: string; unit?: string; fraction: number; history: readonly number[] }) {
  const number = <b>{text}{unit && look === "value" && <small data-sign={unit === "%" || undefined}>{unitText(unit)}</small>}</b>, round = 2 * Math.PI * 42;
  if (look === "ring") return <span className="we-mini-ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" /><circle cx="50" cy="50" r="42" strokeDasharray={`${round * fraction} ${round}`} transform="rotate(-90 50 50)" /></svg>{number}</span>;
  if (look === "bar") return <span className="we-mini-bar">{number}<i><i style={{ width: `${fraction * 100}%` }} /></i></span>;
  // Its own last values; until there are some a symbol, never an invented curve.
  if (look === "graph") return <span className="we-mini-graph">{history.length > 2 ? <RateGraph values={[...history]} /> : <ChartSpline size={40} strokeWidth={1.6} />}</span>;
  return number;
}

/** The way to everything a shortcut can do; without it (a phone nobody has paired) a button keeps to the ready-made ones. */
export interface More { known: Known; change: (does: Does, change: (entry: Shortcut) => Shortcut) => void; steps: (does: Does, change: (steps: ReturnType<typeof stepsOf>) => ReturnType<typeof stepsOf>, then?: () => void) => void }

/** What a shortcut of its own does, step by step, and trying it out. */
function OwnDoing({ entry, does, known, first, onSteps, onSwap }: { entry: Shortcut; does: Does; known: Known; first?: number; onSteps: DoingProps["onSteps"]; onSwap: (what: SwapWhat) => void }) {
  const trial = useTrial(entry), steps = stepsOf(entry), many = steps.length > 1, outcome = many ? undefined : trial.states.get(0), nameOf = (step: number | "next"): SwapWhat => (step === "next" || many ? `${does}:${step}` : does);
  return <><Doing steps={steps} known={known} trial={trial.states} first={first} swapName={nameOf} onSteps={onSteps} onSwap={(step) => onSwap(nameOf(step))} onNext={() => onSwap(`${does}:next`)} onAgain={(from) => trial.start(from)} />
    {steps.some((step) => !endsSession(step)) && <button type="button" className="we-quiet" onClick={() => (trial.running ? trial.stop() : trial.start())}>{trial.running ? <Square size={16} fill="currentColor" aria-hidden="true" /> : <Play size={16} fill="currentColor" aria-hidden="true" />}{trial.running ? t("Stopp") : t("Ausprobieren")}</button>}
    {outcome?.state === "failed" && <p className="we-wrong" role="alert">{outcome.error || t("Das hat gerade nicht geklappt.")}</p>}
    <p className="sr-only" role="status">{trial.running ? t("Läuft …") : outcome?.state === "done" ? t("Hat geklappt.") : ""}</p></>;
}

export interface PartDetailProps {
  block: Block;
  custom: CustomWidget;
  things: readonly Thing[];
  /** The sizes that change something for it on its card. */
  sizesOf: (ctx: Context) => NonNullable<Block["size"]>[];
  /** The card has no room for its ring, bar or curve and shows only the number. */
  plain?: boolean;
  change: (change: (block: Block) => Block) => void;
  onBack: () => void;
  onSwap: (what: SwapWhat) => void;
  onPicture: () => void;
  onCopy: () => void;
  onRemove: () => void;
  onMove: (by: number) => void;
  full: boolean;
  /** Its parts stand beside each other: forward is to the left. */
  across: boolean;
  /** The values of its curve on the card so far. */
  curve?: readonly number[];
  /** What was just chosen for it on the shelf: that is in sight again. */
  back?: SwapWhat;
  more?: More;
}
const wrongAddress = (text: string) => (webAddress(text) ? null : t("Das ist keine Webadresse. Sie sieht zum Beispiel so aus: example.com"));
const numberIn = (text: string) => (text.trim() ? Number(text.trim().replace(",", ".")) : NaN), wrongNumber = (text: string) => (Number.isFinite(numberIn(text)) ? null : t("Das ist keine Zahl."));
export function PartDetail({ block, custom, things, sizesOf, plain, change, onBack, onSwap, onPicture, onCopy, onRemove, onMove, full, across, curve, back, more }: PartDetailProps) {
  const profile = useProfile(), look = lookOf(block), newer = newerBlock(block), { type, source } = block;
  const { ctx, history } = useBlockData({ layout: "row", blocks: newer ? [] : [{ ...block, ...(look ? { type: "graph" } : {}) }] });
  const [symbols, showSymbols] = useState(false), body = useRef<HTMLDivElement>(null);
  useEffect(() => { if (back) body.current?.querySelector(`[data-swap="${back}"]`)?.scrollIntoView?.({ block: "nearest" }); }, [back]);
  const at = custom.blocks.findIndex((b) => b.id === block.id), reading = newer ? { value: null, text: null } : readSource(source, ctx), pressed = type === "button" || type === "toggle";
  const set = (patch: Partial<Block>) => change((b) => { const next = { ...b, ...patch }; for (const key of Object.keys(patch) as (keyof Block)[]) if (patch[key] === undefined) delete next[key]; return next; });
  const range = withLook(block, "ring", reading.value), fraction = Math.max(0, Math.min(1, reading.value == null ? 0 : (reading.value - (range.min ?? 0)) / ((range.max ?? 100) - (range.min ?? 0) || 1)));
  const sizes = newer ? [] : sizesOf(ctx);
  // The size it is drawn in now, when several look the same.
  const size = sizes.includes(block.size ?? "m") ? block.size ?? "m" : sizes.includes("m") ? "m" : sizes[0];
  const warning = warningOf(block), limit = warning && warning !== "own" ? warning.limit : null;
  // The switch stands for the one usual rule of a number; everything else shows its rules as they are.
  const counts = !!look && (isNumber(source) ?? reading.value !== null) && !isOnOffSource(source), ownRules = !!block.rules?.length && (warning === "own" || !counts);
  // On and off, or who speaks: a ring or a curve says nothing about it. One that was made so before can be a word again.
  const spoken = isOnOffSource(source) || (source?.kind === "discord" && source.field === "speaking"), word = spoken || reading.textual || (reading.value === null && reading.text !== null);
  const kinds: readonly Look[] = !look ? [] : !word ? ["value", "ring", "bar", "graph"] : look === "value" ? [] : ["value", look];
  const shown = thingOfSource(things, source), does = thingOfAction(things, block.action, type), long = thingOfAction(things, block.longAction);
  const named = (action: Action | undefined) => (action?.kind === "url" ? siteName(action.url) : actionLabel(action, profile.shortcuts, profile.settings.audioProfiles));
  const Sign = (type === "button" && signIcon(block.sign)) || does?.icon || shown?.icon || CircleHelp, picture = startsPicture(block, profile.shortcuts);
  /** What it does as a shortcut of its own, once it does more than the ready-made ones. */
  const entries = { action: more && ownEntry(block.action, profile.shortcuts), longAction: more && ownEntry(block.longAction, profile.shortcuts) }, [backTo, backStep] = (back ?? "").split(":");
  const stepsNow = (key: Does) => { const step = block[key] && fromAction(block[key]); return entries[key] ? stepsOf(entries[key]) : step ? [step] : []; }, inSight = (key: Does) => { const all = stepsNow(key); return all.length > 1 || all.some(endsSession); };
  /** Whether it asks before it starts. The person's own never does unless they want it; a shortcut of a card has this switch itself. */
  const asks = (key: Does) => {
    const entry = entries[key], step = entry ?? (block[key] && fromAction(block[key])), every = !!step && everyTime(step);
    return step && <SwitchRow label={t("Jedes Mal fragen")} checked={every} onChange={(on) => (entry ? more!.change(key, (one) => { setEveryTime(one, on); return one; }) : set({ [key]: withEveryTime(block[key]!, on) }))}
      detail={every ? t("Zeigt vor jedem Start, was gleich passiert.") : asksOnce(step) ? t("Aus einer Datei: fragt nur beim ersten Start.") : t("Startet sofort.")} />;
  };
  const doing = (key: Does, card: React.ReactNode) => (entries[key] ? <><OwnDoing entry={entries[key]} does={key} known={more!.known} first={backTo === key && Number(backStep) >= 0 ? Number(backStep) : undefined} onSteps={(change, then) => more!.steps(key, change, then)} onSwap={onSwap} />{inSight(key) && asks(key)}</>
    : <>{card}{more && stepsNow(key).length > 0 && <button type="button" className="we-quiet we-next" data-swap={`${key}:next`} onClick={() => onSwap(`${key}:next`)}><Plus size={18} aria-hidden="true" />{t("Danach noch etwas tun")}</button>}{inSight(key) && asks(key)}</>);
  const seldom = (key: Does) => <>{!inSight(key) && asks(key)}{entries[key] && <ProgramFields steps={stepsOf(entries[key])} onSteps={(change) => more!.steps(key, change)} />}</>;
  const looks = { value: t("Zahl"), ring: t("Ring"), bar: t("Balken"), graph: t("Verlauf") };
  // What only knows on and off says so in a word, as its tile on the shelf does: a switch "An" or "Aus", a value its own.
  const lineOf = (from: DataSource | undefined) => { const now = readSource(from, ctx); if (now.text === null) return undefined; if (type === "toggle" && now.words && now.value !== null) return now.value === 1 ? t("An") : t("Aus");
    return withUnit(formatReading({ decimals: 0, word: !!now.words }, now), from === source && !now.words ? block.unit : undefined); };
  const sourceCard = (what: SwapWhat, from: DataSource | undefined, action: string) => { const thing = thingOfSource(things, from);
    return <ChosenCard icon={thing?.icon ?? CircleHelp} name={thing?.name ?? (from?.kind === "ha" ? from.entity : from ? t("Gerade nicht da") : t("Nichts"))} line={lineOf(from)} action={action} what={what} onChange={() => onSwap(what)} />; };
  /** One made before says 1 and 0 until the person wants the word. */
  const inWords = spoken && <SwitchRow label={t("In Worten")} detail={formatReading({ word: true }, reading)} checked={!!block.word} onChange={(on) => set({ word: on || undefined })} />;
  return <div className="we-detail">
    <header>
      <button type="button" className="we-icon we-back" aria-label={t("Zurück zur Auswahl")} title={t("Zurück zur Auswahl")} onClick={onBack}><ArrowLeft size={22} aria-hidden="true" /></button>
      {type === "button" && !newer && <button type="button" className="we-icon we-sign" aria-label={t("Symbol ändern")} title={t("Symbol ändern")} aria-expanded={symbols} onClick={() => showSymbols(!symbols)}>{picture ? <img src={picture} alt="" /> : <Sign size={26} aria-hidden="true" />}</button>}
      {newer ? <h2>{t(needsNewer)}</h2> : <NameInput label={t("Name des Teils")} value={block.label ?? ""} maxLength={60} placeholder={pressed ? t("Name") : t("Ohne Namen")} onWrite={(label) => set({ label: label.trim() ? label : undefined })} />}
    </header>
    {newer ? <div className="we-body"><p className="we-hint">{t("Du kannst dieses Teil verschieben, kopieren und löschen.")}</p></div> : <div ref={body} className="we-body">
      {symbols && type === "button" && <div className="we-signs" role="radiogroup" aria-label={t("Symbol")}>{Object.entries(signs).map(([name, Icon]) => <button key={name} type="button" role="radio" aria-checked={name === block.sign} aria-label={t(signNames[name])} title={t(signNames[name])}
        onClick={() => { set({ sign: name }); showSymbols(false); }}><Icon size={24} aria-hidden="true" /></button>)}</div>}

      {look && kinds.length > 0 && <><h3>{t("Aussehen")}</h3>
        <Choices label={t("Aussehen")} value={look} onChange={(next) => change((b) => withLook(b, next, reading.value))} options={kinds.map((id) => ({
          id, label: looks[id], picture: <LookPicture look={id} text={formatReading({ decimals: 0 }, reading)} unit={block.unit} fraction={fraction} history={curve?.length ? curve : history[block.id] ?? []} /> }))} />
        {plain && look !== "value" && <p className="we-hint">{t("Für „{look}“ ist auf dieser Karte kein Platz. Auf einer größeren erscheint er.", { look: looks[look] })}</p>}</>}
      {look === "value" && inWords}

      {type === "text" && <><h3>{t("Text")}</h3>
        <TypedInput className="we-input" aria-label={t("Text")} value={block.text ?? ""} maxLength={200} onWrite={(text) => set({ text })} />
        {source && <>{sourceCard("source", source, t("Anderer Wert"))}{inWords}</>}
        <button type="button" className="we-quiet" onClick={() => { if (!block.text?.includes("{wert}")) set({ text: `${block.text ?? ""} {wert}`.trim().slice(0, 200) }); onSwap("source"); }}><Plus size={18} aria-hidden="true" />{t("Wert einsetzen")}</button>
        {block.text?.includes("{wert}") && <p className="we-hint">{t("An der Stelle von {wert} steht der Wert.", { wert: "{wert}" })}</p>}</>}

      {type === "image" && <><h3>{t("Bild")}</h3>{block.image && <img className="we-image" src={block.image} alt="" />}
        <button type="button" className="we-quiet" onClick={onPicture}><ImagePlus size={18} aria-hidden="true" />{t("Anderes Bild")}</button></>}

      {pressed && <><h3>{stepsNow("action").length > 1 ? t("Das passiert der Reihe nach") : t("Das passiert beim Tippen")}</h3>
        {doing("action", <><ChosenCard icon={does?.icon ?? Sign} name={does?.name ?? (block.action ? named(block.action) : t("Nichts"))} line={block.action?.kind === "url" ? block.action.url.replace(/^https?:\/\//, "") : does?.line ?? (type === "toggle" ? t("Schaltet an und aus") : undefined)} action={t("Etwas anderes tun")} what="action" onChange={() => onSwap("action")} />
        {block.action?.kind === "url" && <Field label={t("Adresse")}><TypedInput aria-label={t("Adresse")} value={block.action.url} maxLength={2000} inputMode="url" check={wrongAddress} onWrite={(typed) => set({ action: instead(block.action, { kind: "url", url: webAddress(typed)! }) })} /></Field>}</>)}</>}

      {type !== "image" && (sizes.length > 0 ? <><h3>{t("Größe")}</h3><Choices label={t("Größe")} value={size} onChange={(next) => set({ size: next === "m" ? undefined : next })} options={sizes.map((id) => ({ id, label: { s: t("Klein"), m: t("Mittel"), l: t("Groß") }[id] }))} /></>
        : custom.blocks.length > 1 && <p className="we-hint">{t("Für andere Größen ist hier kein Platz: Alle Teile sind gleich groß.")}</p>)}

      {counts && !ownRules && <SwitchRow label={t("Rot, wenn es zu viel wird")} detail={limit === null ? undefined : t("Rot über {limit}", { limit: withUnit(formatReading({ decimals: limit % 1 ? 1 : 0 }, { value: limit, text: null }), block.unit) })}
        checked={limit !== null} onChange={(on) => change((b) => withWarning(b, on, b.unit === "°C" ? 85 : b.unit === "%" || !b.unit ? 90 : Math.round((range.max ?? 100) * .8)))}>
        {limit !== null && <StepRow label={t("Rot über")} text={withUnit(formatReading({ decimals: limit % 1 ? 1 : 0 }, { value: limit, text: null }), block.unit)} less={limit > 0} onLess={() => change((b) => withLimit(b, Math.max(0, limit - limitStep(b, limit - 1))))} onMore={() => change((b) => withLimit(b, limit + limitStep(b, limit)))} />}
      </SwitchRow>}
      {ownRules && <Fold title={t("Eigene Regeln ({n})", { n: block.rules!.length })} open><Rules rules={block.rules!} onOff={isOnOffSource(source)} onChange={(rules) => set({ rules: rules.length ? rules : undefined })} /></Fold>}

      {source?.kind === "formula" && <Formula source={source} onExpr={(expr) => set({ source: { ...source, expr } })} onVars={(vars) => set({ source: { ...source, vars } })} card={(name, from) => sourceCard(`var:${name}`, from, t("Anderer Wert für {name}", { name }))} />}

      <Fold title={t("Mehr einstellen")} open={(back && backTo !== "var" && !(backTo === "action" && pressed) && !(back === "source" && type === "text")) || undefined}>
        {look && source?.kind !== "formula" && <div className="we-group"><h4>{t("Welcher Wert")}</h4>{sourceCard("source", source, t("Anderer Wert"))}</div>}
        {pressed && seldom("action")}
        {pressed && <div className="we-group"><h4>{t("Knopf oder Schalter")}</h4><Choices label={t("Knopf oder Schalter")} value={type as "button" | "toggle"} options={[{ id: "button", label: t("Knopf") }, { id: "toggle", label: t("Schalter") }]}
          onChange={(next) => change((b) => (next === "button" ? asButton(b, thingOfAction(things, b.action, "button")?.sign) : asSwitch(b, thingOfAction(things, b.action, "toggle")?.make().source)))} /></div>}
        {type === "toggle" && <div className="we-group"><h4>{t("Zeigt an, ob")}</h4>{sourceCard("source", source, t("Anderer Wert"))}</div>}
        {type === "button" && <div className="we-group"><h4>{t("Wert auf dem Knopf")}</h4>{sourceCard("source", source, t("Anderer Wert"))}{inWords}{source && <button type="button" className="we-quiet" onClick={() => set({ source: undefined })}><X size={18} aria-hidden="true" />{t("Ohne Wert")}</button>}</div>}
        {look && <div className="we-pair">
          <Field label={t("Einheit")}><TypedInput value={block.unit ?? ""} maxLength={12} same={(a, b) => a.trim() === b} onWrite={(unit) => set({ unit: unit.trim() || undefined })} /></Field>
          <div className="we-field" role="group" aria-label={t("Nachkommastellen")}><span>{t("Nachkommastellen")}</span><StepRow label={t("Nachkommastellen")} text={String(block.decimals ?? 0)} less={!!block.decimals} more={(block.decimals ?? 0) < 3} onLess={() => set({ decimals: (block.decimals ?? 0) - 1 || undefined })} onMore={() => set({ decimals: (block.decimals ?? 0) + 1 })} /></div>
        </div>}
        {(look === "ring" || look === "bar") && <div className="we-pair">{(["min", "max"] as const).map((key) => <Field key={key} label={key === "min" ? t("Leer bei") : t("Voll bei")}>
          <TypedInput aria-label={key === "min" ? t("Leer bei") : t("Voll bei")} inputMode="decimal" value={decimalText(block[key] ?? (key === "min" ? 0 : 100))} check={wrongNumber} same={(a, b) => numberIn(a) === numberIn(b)} onWrite={(typed) => set({ [key]: numberIn(typed) })} /></Field>)}</div>}
        {type !== "image" && <div className="we-color"><span>{t("Farbe")}</span>
          <button type="button" aria-pressed={!block.color} onClick={() => set({ color: undefined })}>{t("Akzent")}</button>
          <ColorField label={t("Eigene Farbe")} value={block.color ?? profile.settings.accent} on={!!block.color} onWrite={(color) => set({ color })} /></div>}
        {look && <div className="we-group"><h4>{t("Beim Tippen")}</h4>{doing("action", <ChosenCard icon={does?.icon ?? CircleHelp} name={block.action ? does?.name ?? named(block.action) : t("Nichts")} action={t("Etwas anderes tun")} what="action" onChange={() => onSwap("action")} />)}
          {seldom("action")}
          {block.action && <button type="button" className="we-quiet" onClick={() => set({ action: undefined })}><X size={18} aria-hidden="true" />{t("Nichts tun")}</button>}</div>}
        {(look || pressed) && <div className="we-group"><h4>{t("Lang drücken")}</h4>{doing("longAction", <ChosenCard icon={long?.icon ?? CircleHelp} name={block.longAction ? long?.name ?? named(block.longAction) : t("Nichts")} action={t("Beim langen Drücken etwas anderes tun")} what="longAction" onChange={() => onSwap("longAction")} />)}
          {seldom("longAction")}
          {block.longAction && <button type="button" className="we-quiet" onClick={() => set({ longAction: undefined })}><X size={18} aria-hidden="true" />{t("Nichts tun")}</button>}</div>}
        {type !== "image" && !ownRules && <button type="button" className="we-quiet" onClick={() => set({ rules: [...(block.rules ?? []), isOnOffSource(source) ? { op: "=", value: "1", color: warnColor } : { op: "<", value: "10", color: warnColor }] })}><Plus size={18} aria-hidden="true" />{t("Eigene Regel")}</button>}
      </Fold>
    </div>}
    <footer>
      <button type="button" className="we-icon" aria-label={t("Weiter nach vorn")} title={t("Weiter nach vorn")} disabled={at <= 0} onClick={() => onMove(-1)}>{across ? <ArrowLeft size={20} aria-hidden="true" /> : <ArrowUp size={20} aria-hidden="true" />}</button>
      <button type="button" className="we-icon" aria-label={t("Weiter nach hinten")} title={t("Weiter nach hinten")} disabled={at === custom.blocks.length - 1} onClick={() => onMove(1)}>{across ? <ArrowRight size={20} aria-hidden="true" /> : <ArrowDown size={20} aria-hidden="true" />}</button>
      <span />
      <button type="button" className="we-icon" aria-label={t("Teil kopieren")} title={t("Teil kopieren")} disabled={full} onClick={onCopy}><Copy size={20} aria-hidden="true" /></button>
      <button type="button" className="we-icon" aria-label={t("Teil löschen")} title={t("Teil löschen")} onClick={onRemove}><Trash2 size={20} aria-hidden="true" /></button>
    </footer>
  </div>;
}

/** All rules, for whoever wants more than red above a number: four comparisons, a colour or out of sight. */
function Rules({ rules, onOff, onChange }: { rules: Rule[]; onOff: boolean; onChange: (rules: Rule[]) => void }) {
  const put = (at: number, rule: Rule) => onChange(rules.map((old, i) => (i === at ? rule : old)));
  return <div className="we-rules">{rules.map((rule, i) => <div key={i} className="we-rule">
    <span>{t("Wenn der Wert")}</span>
    <select aria-label={t("Vergleich")} value={rule.op} onChange={(event) => put(i, { ...rule, op: event.target.value as Rule["op"] })}>
      <option value=">">{t("größer ist als")}</option><option value="<">{t("kleiner ist als")}</option><option value="=">{t("gleich ist")}</option><option value="!=">{t("nicht gleich ist")}</option></select>
    {onOff && (rule.value === "1" || rule.value === "0") ? <select aria-label={t("Vergleichswert")} value={rule.value} onChange={(event) => put(i, { ...rule, value: event.target.value })}><option value="1">{t("An")}</option><option value="0">{t("Aus")}</option></select>
      : <TypedInput aria-label={t("Vergleichswert")} value={rule.value} maxLength={60} onWrite={(value) => put(i, { ...rule, value })} />}
    <select aria-label={t("Dann")} value={rule.hide ? "hide" : "color"} onChange={(event) => { const { hide: _hide, color, ...rest } = rule; put(i, event.target.value === "hide" ? { ...rest, hide: true } : { ...rest, color: color ?? warnColor }); }}>
      <option value="color">{t("Farbe zeigen")}</option><option value="hide">{t("ausblenden")}</option></select>
    {!rule.hide && <ColorField className="we-swatch" label={t("Farbe")} value={rule.color ?? warnColor} onWrite={(color) => put(i, { ...rule, color })} />}
    <button type="button" className="we-icon" aria-label={t("Regel entfernen")} title={t("Regel entfernen")} onClick={() => onChange(rules.filter((_, j) => j !== i))}><X size={18} aria-hidden="true" /></button>
  </div>)}
    {rules.length < 6 && <button type="button" className="we-quiet" onClick={() => onChange([...rules, onOff ? { op: "=", value: "1", color: warnColor } : { op: ">", value: "80", color: warnColor }])}><Plus size={18} aria-hidden="true" />{t("Noch eine Regel")}</button>}
  </div>;
}

type FormulaSource = Extract<DataSource, { kind: "formula" }>;
function Formula({ source, onExpr, onVars, card }: { source: FormulaSource; onExpr: (expr: string) => void; onVars: (vars: FormulaSource["vars"]) => void; card: (name: string, from: DataSource) => React.ReactNode }) {
  const names = Object.keys(source.vars), next = ["a", "b", "c"].find((name) => !names.includes(name));
  return <div className="we-group we-formula"><h3>{t("Rechnung")}</h3>
    <TypedInput className="we-input" aria-label={t("Rechnung")} value={source.expr} maxLength={200} placeholder={t("z. B. (a + b) / 2")} onWrite={onExpr} />
    {names.map((name) => <div key={name} className="we-var"><b>{name}</b>{card(name, source.vars[name])}
      {names.length > 1 && <button type="button" className="we-icon" aria-label={t("{name} entfernen", { name })} title={t("{name} entfernen", { name })} onClick={() => { const { [name]: _gone, ...vars } = source.vars; onVars(vars); }}><X size={18} aria-hidden="true" /></button>}</div>)}
    {next && <button type="button" className="we-quiet" onClick={() => onVars({ ...source.vars, [next]: { kind: "sensor", id: "windows/ram/load" } })}><Plus size={18} aria-hidden="true" />{t("Noch ein Wert")}</button>}
    <p className="we-hint">{t("Rechne mit + - * / und Klammern.")}</p>
  </div>;
}
