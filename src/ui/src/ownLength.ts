// An own length for the kitchen timer and the music sleep timer ("Eigene Zeit"): hours, minutes and seconds typed or
// stepped, checked against 1 second … 24 hours (the kitchen timer; the host checks it again, TimerService.SetSeconds) or
// 12 hours in whole minutes (the sleep timer); for clips 5 seconds … 5 minutes (capture/ClipLengths.tsx). Pure functions; the dialog
// is OwnDuration.tsx.
import { t } from "./i18n";

/** The longest own length of the kitchen timer: a day (TimerService.MaxSeconds). */
export const OWN_MAX_SECONDS = 24 * 60 * 60;
/** The longest own length of the music sleep timer: 12 hours (its stepper always had 720 minutes). */
export const OWN_MAX_SLEEP_SECONDS = 12 * 60 * 60;

export type OwnField = "h" | "m" | "s";
/** What stands in the three fields, as typed (digits only; empty counts as 0). */
export type OwnText = Record<OwnField, string>;
/** The seconds one step of a field adds: 1 hour, 1 minute, 5 seconds. */
export const OWN_STEP: Record<OwnField, number> = { h: 3600, m: 60, s: 5 };
/** The longest text a field takes (hours: 2 digits, "24"; minutes and seconds: 3, so "90" and "120" can be typed). */
export const OWN_FIELD_LENGTH: Record<OwnField, number> = { h: 2, m: 3, s: 3 };

/** The digits of what was typed into a field (a pasted "1:30" or a letter never gets in), at most `OWN_FIELD_LENGTH`. */
export const digitsOf = (text: string, field: OwnField) => text.replace(/\D/g, "").slice(0, OWN_FIELD_LENGTH[field]);

/** The seconds the three fields stand for (an empty field is 0, hours and minutes may exceed their usual range: "90" minutes). */
export const secondsOf = (text: OwnText): number =>
  (Number(text.h) || 0) * 3600 + (Number(text.m) || 0) * 60 + (Number(text.s) || 0);

/** The fields for `seconds`, carried into hours, minutes and seconds. */
export function textOf(seconds: number): OwnText {
  const total = Math.max(0, Math.round(seconds));
  return { h: String(Math.floor(total / 3600)), m: String(Math.floor((total % 3600) / 60)), s: String(total % 60) };
}

export type OwnProblem = "zero" | "toolong" | null;
/** Why `seconds` cannot be taken: nothing set (or less than `min`), or more than `max`. */
export const ownProblem = (seconds: number, max: number, min = 1): OwnProblem => seconds < min ? "zero" : seconds > max ? "toolong" : null;

/** `seconds` after one step of `field` up or down, kept between 0 and `max` (a step carries: 55 s + 5 s = 1 min). */
export const stepped = (seconds: number, field: OwnField, direction: 1 | -1, max: number): number =>
  Math.min(max, Math.max(0, seconds + direction * OWN_STEP[field]));

/** "1 Std 5 Min 30 s": the length in words, as the buttons of the history and the preview say it (German source). */
export function ownWords(seconds: number): string {
  const { h, m, s } = textOf(seconds);
  const parts: string[] = [];
  if (Number(h)) parts.push(t("{n} Std", { n: h }));
  if (Number(m)) parts.push(t("{n} Min", { n: m }));
  if (Number(s) || !parts.length) parts.push(t("{n} s", { n: s }));
  return parts.join(" ");
}

/** Whether a chip's secondary words fit next to its clock in full (never a cut-off fragment): all widths in px; the room is
 *  the chip's inner width, the parts are the icon, the clock and the words with the gaps between them. */
export function wordsFit(room: number, parts: readonly number[], gap: number): boolean {
  const used = parts.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, parts.length - 1);
  return used <= room + 0.5;
}

/** "1:30", "1:02:03": the length as a clock. */
export function ownClock(seconds: number): string {
  const { h, m, s } = textOf(seconds);
  const two = (v: string) => v.padStart(2, "0");
  return Number(h) ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
