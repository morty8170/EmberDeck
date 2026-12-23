// Shapes of a phone's or tablet's pages while they are arranged (devices/layout). A page has two boards: upright 6 × 12
// cells and turned 12 × 6, a fine page (gridUnit.ts) twice as many both ways. Every widget has a place on each: turned in
// x, y, w, h, upright in `portrait` (types.ts Widget). Page.follow says which side arranges itself from the other one.
import { unitOf } from "../../gridUnit";
import type { DeviceLayout, Page } from "../../types";

export type Form = DeviceLayout["form"];
/** One of a page's two boards: upright or turned. */
export type Side = "portrait" | "landscape";
export interface Size { w: number; h: number }
export interface Place extends Size { x: number; y: number }
/** A place with the id of the widget that lies there. */
export interface Box extends Place { id: string }
/** `factor`: cells of this board in one coarse cell, per direction (2 on a fine page). */
export interface Board { cols: number; rows: number; factor: 1 | 2 }
/** The pages of one device while they are arranged. */
export interface PageSet { form: Form; pages: readonly Page[] }

export const sides: readonly Side[] = ["portrait", "landscape"];
export const otherSide = (side: Side): Side => (side === "portrait" ? "landscape" : "portrait");
/** How a device of this form is usually held. */
export const usualSide = (form: Form): Side => (form === "phone" ? "portrait" : "landscape");
export function boardOf(page: { fine?: boolean } | null | undefined, side: Side): Board {
  const unit = unitOf(page);
  return side === "portrait" ? { cols: unit.portraitCols, rows: unit.portraitRows, factor: unit.factor } : { cols: unit.cols, rows: unit.rows, factor: unit.factor };
}
export const areaOf = (size: Size) => size.w * size.h;
export const sameSize = (a: Size | null | undefined, b: Size | null | undefined) => !!a && !!b && a.w === b.w && a.h === b.h;
