// Automatic glass quality: the refraction (an SVG displacement filter behind every card) is the most expensive layer
// of the interface. A PC whose frame rate stays low with it gets simple glass (soft blur, no refraction), decided from
// two short frame measurements after the start and kept on this PC until the person chooses full glass again
// (Einstellungen → Themes). Strong PCs never notice. The device center's preview (it shares the panel's storage) keeps
// the panel's choice: it neither measures nor stores one.
import { localWritesAllowed } from "./localWrites";

export type GlassQuality = "full" | "simple";
const GLASS_KEY = "emberdeck-glass";
type GlassChoice = "auto-simple" | "full-forced" | null;
function storedChoice(): GlassChoice {
  try { const value = localStorage.getItem(GLASS_KEY); return value === "auto-simple" || value === "full-forced" ? value : null; } catch { return null; }
}
let choice: GlassChoice = typeof localStorage === "undefined" ? null : storedChoice();
const listeners = new Set<() => void>();
export const glassQuality = (): GlassQuality => choice === "auto-simple" ? "simple" : "full";
/** True when simple glass was chosen automatically (shown in the theme settings with a way back). */
export const glassAutoSimple = () => choice === "auto-simple";
export function subscribeGlassQuality(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function setChoice(next: GlassChoice) {
  if (choice === next) return;
  choice = next;
  if (localWritesAllowed()) try { if (next) localStorage.setItem(GLASS_KEY, next); else localStorage.removeItem(GLASS_KEY); } catch { /* storage unavailable */ }
  for (const listener of [...listeners]) listener();
}
/** The person wants the full glass on this PC; the automatic measurement no longer lowers it. */
export const chooseFullGlass = () => setChoice("full-forced");

/** Decision from frame intervals (ms): simple glass when the frame rate is low most of the time (median under 25
 * frames per second, or more than 30 % of the frames longer than 50 ms). Too few samples decide nothing. */
export function glassQualityFor(intervals: number[]): GlassQuality | null {
  if (intervals.length < 30) return null;
  const sorted = [...intervals].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const slow = intervals.filter((i) => i > 50).length / intervals.length;
  return median > 40 || slow > 0.3 ? "simple" : "full";
}

/** Frame intervals of the visible page for `ms` milliseconds (null when the page was hidden meanwhile). */
function sampleFrames(ms: number): Promise<number[] | null> {
  return new Promise((resolve) => {
    if (document.hidden) return resolve(null);
    const intervals: number[] = [];
    let last = 0, end = 0;
    const frame = (now: number) => {
      if (document.hidden) return resolve(null);
      if (last) intervals.push(now - last);
      else end = now + ms;
      last = now;
      if (now < end || !end) requestAnimationFrame(frame); else resolve(intervals);
    };
    requestAnimationFrame(frame);
  });
}
let measuring = false;
/** Two measurements some seconds apart; only when both are slow does the glass become simple (no flicker from one
 * busy moment, e.g. while the start loads). Runs once per session and never after the person chose full glass. */
export async function measureGlassQuality(pause = (ms: number) => new Promise((r) => setTimeout(r, ms))) {
  if (measuring || choice !== null || !localWritesAllowed()) return;
  measuring = true;
  const first = glassQualityFor((await sampleFrames(3000)) ?? []);
  if (first !== "simple") return;
  await pause(15_000);
  if (choice !== null) return;
  if (glassQualityFor((await sampleFrames(3000)) ?? []) === "simple") setChoice("auto-simple");
}

/* ---------- where refraction can show at all ---------- */
/** Windows settings under which the stylesheet takes the glass away (solid surfaces, no backdrop filter): a lens texture
 * and its filter would be work nobody sees. */
const solidQueries = ["(prefers-reduced-transparency: reduce)", "(prefers-contrast: more)", "(forced-colors: active)"];
let lists: MediaQueryList[] | undefined;
const solidLists = () => lists ??= typeof matchMedia === "function" ? solidQueries.map((query) => matchMedia(query)) : [];
export const systemWantsSolid = () => solidLists().some((list) => list.matches);
export function subscribeSystemSolid(listener: () => void) {
  for (const list of solidLists()) list.addEventListener("change", listener);
  return () => { for (const list of solidLists()) list.removeEventListener("change", listener); };
}

/** The look of the view shown (style, card style, corner radius) as one key, published by shell/useThemeVars.ts: a view
 * can have its own theme, and a surface that stays mounted across views (the menu bar) must follow it. */
let look = "";
const lookListeners = new Set<() => void>();
export const glassLook = () => look;
export function subscribeGlassLook(listener: () => void) { lookListeners.add(listener); return () => { lookListeners.delete(listener); }; }
export function publishGlassLook(next: string) {
  if (look === next) return;
  look = next;
  for (const listener of [...lookListeners]) listener();
}

export { edgeMap as glassDisplacement, edgeMask as glassMask } from "./design/edgeMap";
