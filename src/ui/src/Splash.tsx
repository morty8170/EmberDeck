// Startup animation ("Mix 2 + 5"): nine unlit keys appear, the lit tiles of the EmberDeck mark drop
// onto them along the E and light up as they land, the name rises, then the splash dissolves into
// the dashboard. About 2 s; it waits for the data if the host is slower, a tap skips it, and with
// reduced motion only the finished logo is shown briefly. Shown once per app start (not on reloads).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "./i18n";

const SESSION_KEY = "emberdeck-splash-shown", PREF_KEY = "emberdeck-splash", MOTION_KEY = "emberdeck-reduced-motion";
const safe = <T,>(fn: () => T, fallback: T) => { try { return fn(); } catch { return fallback; } };

/** True once per app start, unless the person turned the startup animation off. Decided on the first call and kept for
 * this page load, so asking twice (StrictMode calls state initialisers twice) gives the same answer. */
let decided: boolean | undefined;
export function shouldShowSplash() {
  return decided ??= safe(() => {
    if (sessionStorage.getItem(SESSION_KEY)) return false;
    sessionStorage.setItem(SESSION_KEY, "1");
    return localStorage.getItem(PREF_KEY) !== "off";
  }, true);
}
/** The profile is only known after start, so the next start reads these two choices from local storage. */
export function rememberSplashChoices(enabled: boolean, reducedMotion: boolean) {
  safe(() => { localStorage.setItem(PREF_KEY, enabled ? "on" : "off"); localStorage.setItem(MOTION_KEY, reducedMotion ? "1" : "0"); }, undefined);
}
/** Only the finished logo: Windows' "Animation effects" are off, or the last start had "Bewegung reduzieren" on. With
 * nothing remembered (a new installation) the profile default counts, which is reduced motion. */
export function splashReduced() {
  return safe(() => matchMedia("(prefers-reduced-motion: reduce)").matches, false) || safe(() => localStorage.getItem(MOTION_KEY) !== "0", true);
}

/* The brand mark: 3 x 3 rounded tiles, the middle-right one dark; colours run from ember orange to magenta. */
export const brandCells = Array.from({ length: 9 }, (_, i) => {
  const c = i % 3, r = Math.floor(i / 3), dim = c === 2 && r === 1;
  return { c, r, dim, color: dim ? "#3a2f40" : mix("#ff7a59", "#d63d8f", (c + r) / 4) };
});
function mix(a: string, b: string, k: number) {
  return "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");
}
/** The static mark, for icons and the boot screen. */
export function BrandMark({ size = 24, className = "" }: { size?: number; className?: string }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
    {brandCells.map(({ c, r, color }) => <rect key={`${c}${r}`} x={7.5 + c * 37.5} y={7.5 + r * 37.5} width="30" height="30" rx="8.75" fill={color} />)}
  </svg>;
}

// Order in which the lit tiles land: along the stroke of the E.
const eOrder: [number, number][] = [[2, 0], [1, 0], [0, 0], [0, 1], [1, 1], [0, 2], [1, 2], [2, 2]];
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const prog = (t: number, a: number, d: number) => clamp((t - a) / d);
const outCubic = (x: number) => 1 - (1 - x) ** 3;
const inCubic = (x: number) => x ** 3;
const outBack = (x: number, s = 1.2) => 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2;
const REVEAL = 1.95, EXIT = .45, SKIP_EXIT = .25;
const name = "EmberDeck";

export function Splash({ ready, enabled, onDone }: { ready: boolean; enabled: boolean; onDone: () => void }) {
  const keys = useRef<(HTMLSpanElement | null)[]>([]), tiles = useRef<(HTMLSpanElement | null)[]>([]), letters = useRef<(HTMLSpanElement | null)[]>([]);
  const root = useRef<HTMLDivElement>(null), mark = useRef<HTMLDivElement>(null), wait = useRef<HTMLParagraphElement>(null);
  const state = useRef({ start: 0, exitAt: Infinity, exitLength: EXIT, ready, enabled, skipped: false });
  state.current.ready = ready; state.current.enabled = enabled;
  const [reduced] = useState(splashReduced);
  const done = useRef(onDone); done.current = onDone;
  const resume = useRef<() => void>(() => undefined);

  // Draws the frame at time t (seconds). Pure function of t, so every frame is reproducible.
  const draw = (t: number) => {
    const keysIn = outCubic(prog(t, 0, .22));
    keys.current.forEach((el) => { if (el) el.style.opacity = String(keysIn); });
    brandCells.forEach((cell, i) => {
      const el = tiles.current[i]; if (!el) return;
      if (cell.dim) { el.style.opacity = String(outCubic(prog(t, .75, .25))); return; }
      const order = eOrder.findIndex(([c, r]) => c === cell.c && r === cell.r), a = .18 + order * .065, k = prog(t, a, .42);
      const glow = Math.sin(Math.PI * prog(t, a + .3, .34)), lift = 1 - outCubic(k);
      el.style.opacity = String(outCubic(clamp(k * 2.5)));
      el.style.transform = `scale(${1 + .45 * (1 - outBack(k))})`;
      const shadows = [];
      if (glow > 0) shadows.push(`0 0 ${(18 * glow).toFixed(1)}px ${(4 * glow).toFixed(1)}px ${cell.color}88`);
      if (lift > 0) shadows.push(`0 ${(2 + 14 * lift).toFixed(1)}px ${(4 + 22 * lift).toFixed(1)}px rgb(0 0 0 / ${(.45 * (1 - lift * .6)).toFixed(2)})`);
      el.style.boxShadow = shadows.join(",") || "none";
    });
    letters.current.forEach((el, i) => { if (!el) return; const k = outCubic(prog(t, .95 + i * .035, .35)); el.style.opacity = String(k); el.style.transform = `translateY(${((1 - k) * 10).toFixed(2)}px)`; });
  };

  useLayoutEffect(() => {
    const fit = () => root.current?.style.setProperty("--splash-k", Math.min(innerHeight * .4 / 120, innerWidth * .25 / 120).toFixed(3));
    fit(); addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    const s = state.current; s.start = performance.now();
    if (reduced) draw(REVEAL);
    let frame = 0;
    const tick = (now: number) => {
      const t = reduced || s.skipped ? REVEAL : (now - s.start) / 1000;
      if (!reduced) draw(Math.min(t, REVEAL));
      // Leave once the reveal has played and the dashboard is there (or right away if switched off).
      if (s.exitAt === Infinity && s.ready && (t >= REVEAL || !s.enabled)) { s.exitAt = now; if (reduced || !s.enabled) s.exitLength = .2; }
      if (wait.current) wait.current.style.opacity = String(s.ready ? 0 : prog(t, 3, .5));
      if (s.exitAt !== Infinity) {
        const k = inCubic(clamp((now - s.exitAt) / 1000 / s.exitLength));
        if (root.current) root.current.style.opacity = String(1 - k);
        if (mark.current && !reduced) mark.current.style.transform = `scale(${1 + .05 * k})`;
        if (k >= 1) { done.current(); return; }
      }
      // Revealed and the waiting hint shown, but the dashboard is not there yet: nothing changes until it is, so no
      // frames are drawn meanwhile (until 0.25 the same styles were set on every frame); "ready" resumes the loop.
      if (s.exitAt === Infinity && !s.ready && (reduced || s.skipped || t >= 3.5)) { frame = 0; return; }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    resume.current = () => { if (!frame) frame = requestAnimationFrame(tick); };
    return () => { resume.current = () => undefined; cancelAnimationFrame(frame); };
    // Runs once; later props are read through the ref.
  }, []);
  useEffect(() => { if (ready) resume.current(); }, [ready]);

  const skip = () => {
    const s = state.current;
    if (s.skipped) return;
    s.skipped = true; draw(REVEAL);
    if (s.ready) { s.exitAt = performance.now(); s.exitLength = SKIP_EXIT; }
  };

  return <div ref={root} className="splash" onPointerDown={skip} role="status" aria-label={t("EmberDeck startet")}>
    <div className="splash-lockup">
      <div ref={mark} className="splash-mark">
        {brandCells.map((cell, i) => <span key={`k${i}`} ref={(el) => { keys.current[i] = el; }} className="splash-key" style={{ gridColumn: cell.c + 1, gridRow: cell.r + 1 }} />)}
        {brandCells.map((cell, i) => <span key={`t${i}`} ref={(el) => { tiles.current[i] = el; }} className="splash-tile"
          style={{ gridColumn: cell.c + 1, gridRow: cell.r + 1, background: cell.color, opacity: 0 }} />)}
      </div>
      <div className="splash-name" aria-hidden="true">{[...name].map((ch, i) => <span key={i} ref={(el) => { letters.current[i] = el; }} style={{ opacity: 0 }}>{ch}</span>)}</div>
      <p ref={wait} className="splash-wait">{t("Dein Dashboard wird vorbereitet …")}</p>
    </div>
  </div>;
}
