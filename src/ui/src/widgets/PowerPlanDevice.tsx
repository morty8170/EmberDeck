// The power plans' own card on a phone or tablet: every plan is a button of the same size (direct/EvenTiles.tsx), the active
// one in the accent with a check mark, in its corner or in the place of its symbol. Loaded only there (SystemWidgets.tsx), the PC keeps its list.
//
// - Where not even two plans have room, the card is one button with the active plan: a tap goes to the next one (`next`;
//   with „Knöpfe wie am PC“ it opens the list), a long press lists all of them.
// - More plans than places: "+N" lists the rest; the active plan always has a place.
// - While the PC switches, the plan asked for already shows. Nothing is sent without the right (pcDirect.ts), and never from
//   the preview.
import { useRef, useState, type CSSProperties } from "react";
import { Check, LoaderCircle, Zap } from "lucide-react";
import type { PowerPlan, PowerPlanState } from "../featureConfig";
import { FitLabel } from "../FitLabel";
import { t } from "../i18n";
import { PlanList, planIcon } from "../SystemWidgets";
import { EvenTiles, type EvenTile } from "./direct/EvenTiles";
import { evenGrid } from "./direct/evenGrid";
import { ruler, useRoom } from "./direct/room";
import { useDirectGuard } from "./pcDirect";
import { planDetail, planMark, planNames, planOrder } from "./powerPlanNames";
import { WidgetSheet } from "./sheet/WidgetSheet";
import { SoloTile } from "./SoloTile";
import "./powerPlanDevice.css";

function PlanTile({ plan, on, busy, corner, onPick }: { plan: PowerPlan; on: boolean; busy: boolean; corner: boolean; onPick: () => void }) {
  const [shown, setShown] = useState(plan.name);
  const Icon = on && !corner ? Check : planIcon(plan), detail = planDetail(plan);
  // The word on the tile is part of its name (WCAG 2.5.3): a shorter one goes in front.
  const name = plan.name.toLowerCase().includes(shown.toLowerCase()) ? plan.name : `${shown}, ${plan.name}`;
  return <button type="button" role="radio" aria-checked={on} aria-busy={busy || undefined} aria-label={detail ? `${name}. ${detail}` : name} title={plan.name}
    className={`deck-tile plan-tile${on ? " on" : ""}`} onClick={onPick}>
    <span className="deck-tile-inner">
      <span className="deck-tile-icon">{busy ? <LoaderCircle className="spin" strokeWidth={1.8} /> : <Icon strokeWidth={1.8} />}</span>
      <span className="deck-tile-text"><strong><FitLabel options={planNames(plan.name)} onShown={setShown} /></strong><small>{detail ?? "\u00a0"}</small></span>
    </span>
    {on && corner && <Check className="plan-check" strokeWidth={2.8} aria-hidden="true" />}
  </button>;
}

export function PlanCard({ state, chosen, busy, next, onChoose }: { state: PowerPlanState; chosen?: string[]; busy: string; next: boolean; onChoose: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null), opener = useRef<HTMLElement | null>(null);
  const room = useRoom(box), guard = useDirectGuard();
  const [open, setOpen] = useState(false);
  const on = busy || state.active, active = state.plans.find((plan) => plan.id === on);
  const plans = state.plans.filter((plan) => !chosen?.length || chosen.includes(plan.id) || plan.id === state.active);
  const pick = (id: string) => { if (!busy && id !== state.active && guard("power.setPlan", "pcControl")) onChoose(id); };
  const list = (close: () => void) => <PlanList plans={state.plans} active={on} busy={busy} onChoose={(id) => { pick(id); close(); }} />;
  // To the pixel the room the tiles count with (powerPlanDevice.css), else the active plan could end up behind "+N".
  const { gap } = room, inner = { width: room.width - 2 * gap, height: room.height - 2 * gap, gap };
  const grid = (order: readonly PowerPlan[]) => evenGrid(order.map((plan) => ({ names: planNames(plan.name), detail: planDetail(plan) })), { ...inner, scale: room.grown, em: ruler(room.font, 12) });
  const { order, shown } = planOrder(plans, on, (some) => room.width ? grid(some).shown : some.length), icon = <Zap size={20} />;
  if (plans.length > 1 && shown > 1) {
    const look = room.width ? grid(order) : null, mark = look ? planMark(look, inner) : { size: 12, inset: 4 };
    const vars = { "--mark": `${mark?.size ?? 0}px`, "--mark-in": `${mark?.inset ?? 0}px` };
    const tile = (plan: PowerPlan): EvenTile => ({ names: planNames(plan.name), detail: planDetail(plan),
      node: <PlanTile key={plan.id} plan={plan} on={plan.id === on} busy={plan.id === busy} corner={!!mark} onPick={() => pick(plan.id)} /> });
    return <div ref={box} className="plan-card" data-many={plans.length > 4 || undefined} role="radiogroup" aria-label={t("Energiesparplan")} style={vars as CSSProperties}>
      <EvenTiles title={t("Energieplan")} icon={icon} tiles={order.map(tile)} sheet={list} />
    </div>;
  }
  // Only one plan to go to (the card's choice, or Windows has one): the tap opens the list instead of doing nothing.
  const all = () => { opener.current = box.current!.querySelector("button"); setOpen(true); };
  const at = plans.findIndex((plan) => plan.id === on), single = !next || plans.length < 2, name = active?.name ?? t("Unbekannt"), names = planNames(name);
  return <div ref={box} className="plan-card">
    <SoloTile icon={active ? planIcon(active) : Zap} title={names[0]} short={names.slice(1)} state={t("Energieplan")} busy={!!busy}
      label={single ? t("Energieplan: {name}. Alle Energiepläne zeigen", { name }) : t("Energieplan: {name}. Zum nächsten wechseln", { name })}
      onClick={() => { if (single) all(); else pick(plans[(at + 1) % plans.length].id); }} onHold={all} />
    {open && <WidgetSheet title={t("Energiesparplan")} icon={icon} returnFocus={opener} onClose={() => setOpen(false)}>
      {list(() => setOpen(false))}
      <p className="muted">{t("Eigene Pläne aus der Windows-Systemsteuerung erscheinen hier automatisch.")}</p>
    </WidgetSheet>}
  </div>;
}
