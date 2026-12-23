// The power plans' card on the PC: a button for every plan, the active one in the accent. Loaded with the first such card
// (SystemWidgets.tsx); a phone or tablet has a card of its own (PowerPlanDevice.tsx).
//
// - A narrow card has the plans below each other, a very wide, flat one side by side: as many as have room whole, the
//   active one always among them; "+n" lists all of them.
// - The usual flat sizes and the smallest cards are one large button with the active plan, which lists all of them.
// - No word breaks inside itself: where a name has no room, the button says a shorter one (powerPlanNames.ts), the list of
//   the usual sizes has fewer columns, and what still has none ends in "…".
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { LoaderCircle, Zap } from "lucide-react";
import { useProfile } from "../DeckContext";
import { Dialog } from "../dialogs";
import type { PowerPlan, PowerPlanState } from "../featureConfig";
import { cardTextScale, useCardSize, useElementSize } from "../featureHooks";
import { t } from "../i18n";
import { PlanList, planIcon } from "../SystemWidgets";
import { emWidth } from "../textWidth";
import { planNames, planOrder } from "./powerPlanNames";
import "./powerPlanPanel.css";

/** In px. `font`: a button's letters, `scale`: the person's text size as far as the card grants it. */
export interface PlanRoom { width: number; height: number; gap: number; font: number; scale: number }
/** `says`: every plan's name on its button, in the order of the plans. */
export interface PlanGrid { columns: number; shown: number; symbols: boolean; says: string[] }
type Em = (text: string) => number;

/** Lines a name takes, broken at its spaces only (`room` in em); none hold a word that is wider. */
export function linesOf(name: string, room: number, em: Em): number {
  let lines = 1, line = "";
  for (const word of name.split(" ")) {
    if (em(word) > room) return Infinity;
    const longer = line ? `${line} ${word}` : word, fits = em(longer) <= room;
    if (!fits) lines++;
    line = fits ? longer : word;
  }
  return lines;
}
/** The longest wording of a name that stands whole on so many lines. */
const wording = (name: string, room: number, em: Em, most = 2) => planNames(name).find((some) => linesOf(some, room, em) <= most);
/** The words on a button are part of its name (WCAG 2.5.3): a shorter wording goes in front. */
const spoken = (name: string, says: string) => name.toLowerCase().includes(says.toLowerCase()) ? name : `${says}, ${name}`;
/** As many columns as the list of the usual sizes has (design/widgetFit.css). */
const columnsOf = (count: number, { width, gap, scale }: PlanRoom) => Math.max(1, Math.min(count, Math.floor((width + gap) / (130 * scale + gap))));
/** The room of a button's words in em: without its edges and, with a symbol, that. */
const wordRoom = (columns: number, symbols: boolean, { width, gap, font }: PlanRoom) => ((width - (columns - 1) * gap) / columns - (symbols ? 47 : 11)) / font;

/** The columns of the list of the usual sizes: its own, or fewer where a word has no room in them. Null where its rows (48 px,
 * design/widgetFit.css) are higher than the card: it would scroll and cut one at the edge. */
export function listColumns(plans: readonly PowerPlan[], room: PlanRoom, em: Em): number | null {
  const own = columnsOf(plans.length, room), rows = (columns: number) => Math.ceil(plans.length / columns);
  const fits = (columns: number) => rows(columns) * (48 + room.gap) - room.gap <= room.height + .5;
  if (!fits(own)) return null;
  for (let columns = own; columns >= own / 2 && fits(columns); columns--) if (plans.every(({ name }) => wording(name, wordRoom(columns, true, room), em, 99))) return columns;
  return own;
}

/** The buttons of a narrow or a very wide, flat card, or of one too low for the list: in the columns (`columns` at most) and
 * on the lines that show most plans, then with the longest names, then with the fewest empty places; without symbols where
 * the words need their room. Null where not even two plans have room. */
export function fitPlans(plans: readonly PowerPlan[], room: PlanRoom, em: Em, columns = columnsOf(plans.length, room)): PlanGrid | null {
  let best: PlanGrid | null = null, rank: number[] = [];
  for (; columns > 0; columns--) for (const symbols of [true, false]) for (const most of [2, 1]) {
    const words = wordRoom(columns, symbols, room), whole = plans.map(({ name }) => wording(name, words, em, most));
    // Cut words only where nothing else is left: without symbols and with the room of two lines, so that a wider card, whose
    // names are whole on two, never shows fewer plans.
    if ((symbols || most < 2) && whole.includes(undefined)) continue;
    const says = whole.map((name, i) => name ?? planNames(plans[i].name).at(-1)!);
    const lines = Math.max(...whole.map((name) => name ? linesOf(name, words, em) : 2)), high = Math.max(44, lines * 1.16 * room.font + 12);
    const cells = columns * Math.floor((room.height + room.gap) / (high + room.gap)), shown = plans.length > cells ? cells - 1 : plans.length;
    const used = Math.min(plans.length, shown + 1), next = [-shown, says.filter((name, i) => name !== plans[i].name).length, columns * Math.ceil(used / columns) - used];
    const other = next.findIndex((value, i) => value !== rank[i]);
    if (shown > 1 && (!best || (other >= 0 && next[other] < rank[other]))) { best = { columns, shown, symbols, says }; rank = next; }
  }
  return best;
}

export function PanelPlans({ state, chosen, busy, onChoose }: { state: PowerPlanState; chosen?: string[]; busy: string; onChoose: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null), { width, height } = useElementSize(box), card = useCardSize(box), { fontScale } = useProfile().settings;
  const [type, setType] = useState({ gap: 8, font: 14, weight: 400, scale: 1 }), [sheet, setSheet] = useState(false);
  // The buttons' letters and gaps follow the card and the text size (design/widgetFit.css).
  useLayoutEffect(() => {
    const style = getComputedStyle(box.current!);
    setType({ gap: parseFloat(style.rowGap) || 8, font: parseFloat(style.fontSize) || 14, weight: Number(style.fontWeight) || 400, scale: cardTextScale(box.current!) });
  }, [card, width, height, fontScale]);
  const plans = state.plans.filter((plan) => !chosen?.length || chosen.includes(plan.id) || plan.id === state.active);
  const room = { width, height, ...type }, em = emWidth(type.weight, type.font);
  const flat = height < 140, tight = width > 0 && (width < 260 || (flat && plans.length > 2)), usual = columnsOf(plans.length, room);
  const list = tight || !width ? usual : listColumns(plans, room, em);
  const fit = plans.length > 1 && (tight ? !flat || width >= 740 : !list) ? fitPlans(plans, room, em, Math.min(plans.length, tight ? usual : usual + 1)) : null;

  const button = (plan: PowerPlan, says: string, words: number, symbol = true) => {
    const Icon = planIcon(plan), on = plan.id === state.active, whole = says === plan.name && linesOf(says, words, em) <= 2;
    return <button key={plan.id} role="radio" aria-checked={on} className={on ? "active" : ""} disabled={!!busy} title={whole ? undefined : plan.name} aria-label={spoken(plan.name, says)} onClick={() => onChoose(plan.id)}>
      {busy === plan.id ? <LoaderCircle className="spin" size={20} /> : symbol && <Icon size={20} strokeWidth={1.8} />}<span>{says}</span>
    </button>;
  };
  const one = () => {
    const active = state.plans.find((plan) => plan.id === state.active), Icon = active ? planIcon(active) : Zap, name = active?.name ?? t("Unbekannt");
    // Its letters and, on a card wide enough, its symbol: design/widgets.css and styles/features.css.
    const font = Math.max(13, Math.min(21, Math.max(14, card.width * .05)) * type.scale), whole = wording(name, (width - (card.width > 180 ? 65 : 11)) / font, emWidth(700, font)), says = whole ?? planNames(name).at(-1)!;
    return <button className="plan-current" onClick={() => setSheet(true)} title={whole === name ? undefined : name} aria-label={t("Energieplan: {name}. Wechseln", { name: spoken(name, says) })}>
      <Icon size={26} strokeWidth={1.7} /><span><small>{t("Energieplan")}</small><strong>{says}</strong></span>
    </button>;
  };
  const some = ({ columns, shown, symbols, says }: PlanGrid) => {
    const order = planOrder(plans, state.active, () => shown).order.slice(0, shown), rest = plans.length - shown;
    return <div className="plan-list" data-whole data-symbols={symbols || undefined} role="radiogroup" aria-label={t("Energiesparplan")} style={{ "--plan-columns": columns } as CSSProperties}>
      {order.map((plan) => button(plan, says[plans.indexOf(plan)], wordRoom(columns, symbols, room), symbols))}
      {rest > 0 && <button type="button" className="plan-more" aria-label={t("+{n} weitere", { n: rest })} onClick={() => setSheet(true)}>+{rest}</button>}
    </div>;
  };
  const words = width ? wordRoom(list ?? usual, true, room) : Infinity, says = (name: string) => wording(name, words, em) ?? wording(name, words, em, 99) ?? name;
  return <div ref={box} className={`powerplan-widget plan-fit${tight && !fit ? " small" : ""}`}>
    {fit ? some(fit) : tight ? one()
      : <div className="plan-list" role="radiogroup" aria-label={t("Energiesparplan")} style={width && list ? { gridTemplateColumns: `repeat(${list},minmax(0,1fr))` } : undefined}>{plans.map((plan) => button(plan, says(plan.name), words))}</div>}
    {sheet && <Dialog title={t("Energiesparplan")} icon={<Zap size={22} />} onClose={() => setSheet(false)}>
      <PlanList plans={state.plans} active={state.active} busy={busy} onChoose={(id) => { onChoose(id); setSheet(false); }} />
    </Dialog>}
  </div>;
}
