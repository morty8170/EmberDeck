// "Etwas anderes" in place of what a part shows or does. What came by itself (name, symbol, unit, warning) comes anew with the
// choice; what the person set by hand stays. Pure.
import { everyTime, withEveryTime } from "../../actions/asking";
import { fromAction } from "../../actions/fromAction";
import type { Action, Block, CustomWidget, DataSource } from "../../custom";
import type { Does } from "./ownEntry";
import { lookOf, sameParts, warningOf, withLook } from "./customDoc";

type Made = Omit<Block, "id">;
/** What is replaced: the value, what a tap or a long press does, one step of that, or one value of a sum. */
export type SwapWhat = "source" | Does | `var:${string}` | /** One step of several, or one more after them. */ `${Does}:${number | "next"}`;

/** Another action in place of one. "Jedes Mal fragen" belongs to the button and stays; that it came from a file goes with the old one. */
export function instead(old: Action | undefined, next: Action): Action {
  const was = old && fromAction(old);
  return was && everyTime(was) && fromAction(next) ? withEveryTime(next, true) : next;
}
/** `was`: what the shelf would make of what the part has now (then its name and symbol are the ones that came by themselves). */
export function swapped(block: Block, was: Made | undefined, made: Made, what: SwapWhat): Block {
  const next = structuredClone(block), { source, action: chosen } = structuredClone(made), action = chosen && instead(what === "longAction" ? block.longAction : block.action, chosen), named = !!was && block.label === was.label;
  if (what.startsWith("var:")) {
    if (next.source?.kind === "formula" && source) next.source.vars[what.slice(4)] = source;
    return next;
  }
  if (what === "longAction") return action ? { ...next, longAction: action } : next;
  if (what === "source") {
    next.source = source;
    // A state is a word wherever it stands, on a button and inside a text as well; a switch shows it without one.
    delete next.word;
    if (made.word && block.type !== "toggle") next.word = true;
    if (!lookOf(block)) return next;
    for (const key of ["unit", "decimals", "min", "max"] as const) { delete next[key]; if (made[key] !== undefined) Object.assign(next, { [key]: made[key] }); }
    if (warningOf(block) !== "own") { delete next.rules; if (made.rules) next.rules = structuredClone(made.rules); }
    if (named) next.label = made.label;
    return withLook(next, lookOf(block)!);
  }
  if (!action) return next;
  // A switch stays one: what it shows is a choice of its own. Only one ready-made switch in place of another brings its state.
  if (block.type === "toggle" && (made.type !== "toggle" || JSON.stringify(block.source) !== JSON.stringify(was?.source))) return { ...next, action };
  if (block.type !== "button" && block.type !== "toggle") return { ...next, action };
  next.action = action;
  if (named || !block.label) next.label = made.label;
  if (made.type === "toggle") { delete next.sign; next.type = "toggle"; next.source = source; return next; }
  if (!block.sign || block.sign === was?.sign) { delete next.sign; if (made.sign) next.sign = made.sign; }
  return next;
}
/** A switch as a button that does the same. */
export function asButton(block: Block, sign: string | undefined): Block {
  const { source: _state, word: _word, ...next } = structuredClone(block);
  return { ...next, type: "button", ...(sign ? { sign } : {}) };
}
/** A button as a switch that does the same. `state`: what the shelf's switch for this action shows; else what stood on the
 * button, or nothing until the person chooses it. */
export function asSwitch(block: Block, state: DataSource | undefined): Block {
  const { sign: _sign, word: _word, ...next } = structuredClone(block), source = state ?? next.source;
  return { ...next, type: "toggle", ...(source ? { source: structuredClone(source) } : {}) };
}

/** Nothing in it was made by hand: it is empty, or just as one of the ready-made ones. */
export const untouched = (custom: CustomWidget, known: readonly CustomWidget[]) => !custom.blocks.length || known.some((one) => sameParts(one, custom));
