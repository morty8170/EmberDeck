// Changes of an own widget as the editor makes them: every one gives a new widget and leaves what it does not name as it is,
// also fields only a later version knows. Pure: no page, no profile.
import type { Block, CustomWidget } from "../../custom";
import { newId } from "../../ids";
import { panelPlan, type PanelRoom, type Part } from "../../widgets/customPanel";

export const maxParts = 12;
/** Red as every warning before (the old builder's own). */
export const warnColor = "#ff9b8f";
type Size = NonNullable<Block["size"]>;
export const looks = ["value", "ring", "bar", "graph"] as const;
export type Look = (typeof looks)[number];

const without = (custom: CustomWidget, id: string) => custom.blocks.filter((b) => b.id !== id);
/** Null when it is full. */
export function addPart(custom: CustomWidget, block: Block, at = custom.blocks.length): CustomWidget | null {
  if (custom.blocks.length >= maxParts) return null;
  const blocks = [...custom.blocks];
  blocks.splice(at, 0, block);
  return { ...custom, blocks };
}
/** `to`: its place among the others. */
export function movePart(custom: CustomWidget, id: string, to: number): CustomWidget {
  const from = custom.blocks.findIndex((b) => b.id === id), rest = without(custom, id), at = Math.max(0, Math.min(rest.length, to));
  if (from < 0 || from === at) return custom;
  rest.splice(at, 0, custom.blocks[from]);
  return { ...custom, blocks: rest };
}
export const removePart = (custom: CustomWidget, id: string): CustomWidget => ({ ...custom, blocks: without(custom, id) });
export function copyPart(custom: CustomWidget, id: string): { doc: CustomWidget; id: string } | null {
  const at = custom.blocks.findIndex((b) => b.id === id), copy = at < 0 ? null : { ...structuredClone(custom.blocks[at]), id: newId() };
  const doc = copy && addPart(custom, copy, at + 1);
  return doc && { doc, id: copy.id };
}
export function changePart(custom: CustomWidget, id: string, change: (block: Block) => void): CustomWidget {
  return { ...custom, blocks: custom.blocks.map((b) => { if (b.id !== id) return b; const next = structuredClone(b); change(next); return next; }) };
}
const plain = (custom: CustomWidget) => JSON.stringify({ ...custom, blocks: custom.blocks.map((b) => ({ ...b, id: "" })) });
/** The same widget, but for the ids of its parts. */
export const sameParts = (a: CustomWidget, b: CustomWidget) => plain(a) === plain(b);

/* ---------- how a value looks ---------- */
export const lookOf = ({ type }: Block): Look | null => looks.find((look) => look === type) ?? null;
/** A round number above what it reaches now. */
const above = (value: number) => { for (let step = 10; ; step *= 10) for (const n of [1, 2, 5]) if (value <= n * step) return n * step; };
/** `now`: the value it shows, for a ring or bar of something without a natural end. */
export function withLook(block: Block, look: Look, now?: number | null): Block {
  const next: Block = { ...block, type: look };
  if ((look === "ring" || look === "bar") && next.max === undefined) {
    next.min ??= 0;
    next.max = !next.unit || next.unit === "%" || next.unit === "°C" || !now || now < 0 ? 100 : above(now * 1.2);
  }
  return next;
}

/* ---------- red above a number ---------- */
export const limitText = (limit: number) => String(Math.round(limit * 1000) / 1000);
/** Null: none; "own": rules of the person's own shape, which the switch must not touch. */
export function warningOf({ rules }: Pick<Block, "rules">): { limit: number } | "own" | null {
  if (!rules?.length) return null;
  const [rule] = rules, limit = Number(rule.value.replace(",", "."));
  return rules.length === 1 && rule.op === ">" && rule.color && !rule.hide && rule.value.trim() && Number.isFinite(limit) ? { limit } : "own";
}
export function withWarning(block: Block, on: boolean, limit: number): Block {
  if (warningOf(block) === "own") return block;
  const { rules: _old, ...rest } = block;
  return on ? { ...rest, rules: [{ op: ">", value: limitText(limit), color: warnColor }] } : rest;
}
export function withLimit(block: Block, limit: number): Block {
  const now = warningOf(block);
  return now && now !== "own" ? { ...block, rules: [{ ...block.rules![0], value: limitText(limit) }] } : block;
}
/** How far one tap on plus or minus goes. */
export function limitStep({ unit }: Pick<Block, "unit">, limit: number): number {
  if (unit === "%" || unit === "°C" || unit === "ms") return 5;
  return limit >= 1000 ? 100 : limit >= 100 ? 10 : limit >= 20 ? 5 : 1;
}

/* ---------- sizes ---------- */
const weights: Record<Size, number> = { s: .6, m: 1, l: 1.8 };
/** Which sizes change something for a part in this card: with many parts it gets rows of equal places, and the size counts no
 * more. Of two that look the same only one is offered; none when all do. */
export function sizesThatCount(parts: readonly Part[], wish: Pick<CustomWidget, "layout" | "columns">, room: PanelRoom, at: number): Size[] {
  if (parts.length < 2) return [];
  const seen = new Set<string>(), offered: Size[] = [];
  for (const size of ["m", "s", "l"] as const) {
    const plan = panelPlan(parts.map((part, i) => (i === at ? { ...part, size } : part)), wish, room);
    const drawn = JSON.stringify([plan.faces[at], plan.tracks, plan.spans[at], plan.tracks ? 0 : weights[size]]);
    if (!seen.has(drawn)) offered.push(size);
    seen.add(drawn);
  }
  return offered.length < 2 ? [] : (["s", "m", "l"] as const).filter((size) => offered.includes(size));
}
