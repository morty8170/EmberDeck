// Theme decoration: logos, the mascots beside the dock, particles and the touch feedback.
// Everything here is decoration: aria-hidden, no pointer events, paused while gaming or in standby,
// off with reduced motion (the touch feedback stays, without movement, when only Windows asks for it). Colours and motion live in themefx.css.
import { useEffect, useMemo, type CSSProperties } from "react";
import { useModule } from "./lazyPart";
import { xmasArt } from "./Scenes";
import { brandCells } from "./Splash";
import type { Glyph } from "./themePacks";
import type { LogoId, ParticleId, Scheme, StyleId } from "./types";
import { labels, msg, t } from "./i18n";

/* ---------------- logos ---------------- */
export const logoNames: Record<LogoId, string> = labels({
  deck: msg("EmberDeck"),
  flame: msg("Flamme"), bear: msg("Bär"), mug: msg("Tasse"), core: msg("Hex-Kern"), cat: msg("Katze"), flake: msg("Schneeflocke"), bauble: msg("Christbaumkugel"), blossom: msg("Blüte"), jelly: msg("Qualle"), planet: msg("Planet"),
});
const logoPaths: Record<LogoId, React.ReactNode> = {
  // The EmberDeck mark: nine keys, the E lit in ember colours (same cells as the startup animation).
  deck: <>{brandCells.map(({ c, r, color }) => <rect key={`${r}`} x={1.5 + c * 7.5} y={1.5 + r * 7.5} width="6" height="6" rx="1.75" fill={color} />)}</>,
  flame: <path d="M12 2c1 3.5 5 5.6 5 10.4A5 5 0 0 1 12 17.6a5 5 0 0 1-5-5.2c0-2.5 1.4-3.9 2.4-5 .3 1.6 1 2.6 2.1 3 0-3 .2-5.6.5-8.4Z M12 22c-2 0-3.4-1.3-3.4-3 0-1.4 1-2.3 1.8-3 .2 1 .8 1.6 1.6 1.8.2-1.4.6-2.6 1.4-3.6.6 1.4 1.9 2.6 1.9 4.8 0 1.7-1.4 3-3.3 3Z" />,
  bear: <><circle cx="6.2" cy="6.4" r="2.8" /><circle cx="17.8" cy="6.4" r="2.8" /><ellipse cx="12" cy="13" rx="8" ry="7.4" /><ellipse className="logo-cut" cx="12" cy="15.4" rx="3.4" ry="2.6" /><circle className="logo-cut logo-blink" cx="9" cy="11.4" r="1.1" /><circle className="logo-cut logo-blink" cx="15" cy="11.4" r="1.1" /></>,
  mug: <><path d="M4 9h12v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Z" /><path d="M16 11h1.6a2.4 2.4 0 0 1 0 4.8H16" fill="none" stroke="currentColor" strokeWidth="1.8" /><path className="logo-steam" d="M8 7c-1-1.2 1-2 0-3.4M12 7c-1-1.2 1-2 0-3.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></>,
  core: <><path d="M12 2 20.7 7v10L12 22 3.3 17V7Z" fill="none" stroke="currentColor" strokeWidth="1.8" /><path className="logo-pulse" d="M12 7.5 16 9.8v4.4L12 16.5 8 14.2V9.8Z" /></>,
  cat: <><path d="M4 4.5 8.6 8.4a9 9 0 0 1 6.8 0L20 4.5v8.2c0 4.6-3.6 7.8-8 7.8s-8-3.2-8-7.8Z" /><ellipse className="logo-cut logo-blink" cx="9" cy="12.6" rx="1.1" ry="1.5" /><ellipse className="logo-cut logo-blink" cx="15" cy="12.6" rx="1.1" ry="1.5" /><path className="logo-cut" d="M11 15.4h2l-1 1.2Z" /></>,
  flake: <g className="logo-spin" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7" /><path d="M9.6 3.6 12 6l2.4-2.4M9.6 20.4 12 18l2.4 2.4M3.6 10.4 6.6 9.6 5.8 6.4M18.2 17.6l-.8-3.2 3-.8M3.6 13.6l3 .8-.8 3.2M18.2 6.4l-.8 3.2 3 .8" /></g>,
  bauble: <><path d="M10 2.4h4v3.2h-4Z" /><circle cx="12" cy="13.4" r="8" /><path className="logo-cut" d="m4.3 11.6 2.6 2.2 2.6-2.2 2.5 2.2 2.6-2.2 2.5 2.2 2.6-2.2.3 3-2.9 2.4-2.5-2.2-2.6 2.2-2.5-2.2-2.6 2.2-2.9-2.4Z" /></>,
  blossom: <g className="logo-spin">{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="12" cy="6.6" rx="3.4" ry="4.4" transform={`rotate(${a} 12 12)`} />)}<circle className="logo-cut" cx="12" cy="12" r="2" /></g>,
  jelly: <><path d="M4 12a8 8 0 0 1 16 0c-1.4 1-2.6.2-4 .2s-2.6.8-4 .8-2.6-.8-4-.8-2.6.8-4-.2Z" /><path className="logo-sway" d="M7 14c-1 2.4 1 4-.4 6.4M10.4 14.6c-.6 2.6.8 4.4 0 6.6M13.6 14.6c.6 2.6-.8 4.4 0 6.6M17 14c1 2.4-1 4 .4 6.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></>,
  planet: <><circle cx="12" cy="12" r="5.6" /><ellipse className="logo-orbit" cx="12" cy="12" rx="10.4" ry="3.6" fill="none" stroke="currentColor" strokeWidth="1.6" transform="rotate(-20 12 12)" /></>,
};
export function ThemeLogo({ id, size = 24, className = "" }: { id: LogoId; size?: number; className?: string }) {
  return <svg className={`theme-logo logo-${id} ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{logoPaths[id]}</svg>;
}

/* ---------------- mascots ---------------- */
// Each style has a figure for the bottom-left corner and a small object for the bottom-right one.
const mascots: Partial<Record<StyleId, [React.ReactNode, React.ReactNode]>> = {
  bear: [
    <svg viewBox="0 0 120 100"><g className="m-breathe">
      <ellipse cx="60" cy="74" rx="30" ry="24" fill="#7a5032" /><ellipse cx="60" cy="78" rx="16" ry="14" fill="#c89b6d" />
      <circle cx="38" cy="22" r="10" fill="#7a5032" className="m-ear" /><circle cx="82" cy="22" r="10" fill="#7a5032" /><circle cx="38" cy="22" r="5" fill="#c89b6d" /><circle cx="82" cy="22" r="5" fill="#c89b6d" />
      <circle cx="60" cy="38" r="24" fill="#8a5c3a" /><ellipse cx="60" cy="46" rx="10" ry="8" fill="#d9b38a" /><ellipse cx="60" cy="42" rx="4" ry="3" fill="#3a2418" />
      <g className="m-blink"><circle cx="51" cy="34" r="3" fill="#2a1a10" /><circle cx="69" cy="34" r="3" fill="#2a1a10" /></g>
      <circle cx="46" cy="44" r="4" fill="#f3a3a3" opacity=".5" /><circle cx="74" cy="44" r="4" fill="#f3a3a3" opacity=".5" />
      <path d="M44 70h32l3 20c0 6-38 6-38 0Z" fill="#f1b84f" /><rect x="42" y="65" width="36" height="8" rx="4" fill="#b97a3e" /><path d="M52 75q2 6 0 10" stroke="#fff3c4" strokeWidth="3" fill="none" strokeLinecap="round" />
      <ellipse cx="38" cy="80" rx="9" ry="8" fill="#7a5032" /><ellipse cx="82" cy="80" rx="9" ry="8" fill="#7a5032" />
    </g></svg>,
    <svg viewBox="0 0 120 100"><path d="M30 60h44l4 32H26Z" fill="#f1b84f" opacity=".95" /><rect x="26" y="52" width="52" height="10" rx="5" fill="#b97a3e" /><text x="52" y="84" textAnchor="middle" fontSize="12" fontWeight="700" fill="#8a5a2a"><HoneyLabel /></text>
      <g className="m-orbit"><g transform="translate(92 30)"><ellipse rx="8" ry="6" fill="#f6c64a" /><path d="M-3-6v12M2-6v12" stroke="#3a2a14" strokeWidth="2.4" /><ellipse cx="-2" cy="-8" rx="5" ry="3.4" fill="#ffffffcc" className="m-wing" /><ellipse cx="4" cy="-8" rx="5" ry="3.4" fill="#ffffffcc" className="m-wing" /></g></g></svg>,
  ],
  cozy: [
    <svg viewBox="0 0 120 100"><g className="m-steam" fill="none" stroke="#f6e2c8" strokeWidth="4" strokeLinecap="round" opacity=".8"><path d="M46 36c-8-8 8-14 0-24" /><path d="M62 36c-8-8 8-14 0-24" /><path d="M78 36c-8-8 8-14 0-24" /></g>
      <path d="M30 42h64v30a20 20 0 0 1-20 20H50a20 20 0 0 1-20-20Z" fill="#c4553d" /><path d="M94 50h6a12 12 0 0 1 0 24h-6" fill="none" stroke="#c4553d" strokeWidth="7" />
      <path d="M62 56c-4-6-14-2-10 6l10 10 10-10c4-8-6-12-10-6Z" fill="#ffe2c6" /><ellipse cx="62" cy="42" rx="32" ry="5" fill="#5a2e1c" /></svg>,
    <svg viewBox="0 0 120 100"><ellipse cx="60" cy="40" rx="26" ry="30" fill="#ffc163" opacity=".22" className="m-flicker" /><rect x="48" y="50" width="24" height="42" rx="4" fill="#f4e7d2" /><path d="M60 50c-7-10-3-22 0-30 3 8 7 20 0 30Z" fill="#ffb347" className="m-flame" /><rect x="40" y="88" width="40" height="6" rx="3" fill="#8a5a3c" /></svg>,
  ],
  cyber: [
    <svg viewBox="0 0 120 100"><g className="m-hover"><path d="M24 30h28M68 30h28" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" className="m-prop" /><path d="M38 30v8M82 30v8" stroke="#8aa0c8" strokeWidth="3" />
      <rect x="30" y="38" width="60" height="26" rx="13" fill="#1d2440" stroke="var(--accent)" strokeWidth="2" /><circle cx="60" cy="51" r="8" fill="#05070f" /><circle cx="60" cy="51" r="4.5" fill="var(--accent)" className="m-eye" />
      <path d="M48 64 60 98 72 64Z" fill="var(--accent)" opacity=".16" className="m-scan" /></g></svg>,
    <svg viewBox="0 0 120 100"><g className="m-rotate" style={{ transformOrigin: "60px 54px" } as CSSProperties}><circle cx="60" cy="54" r="34" fill="none" stroke="var(--accent)" strokeWidth="2" strokeDasharray="10 6" opacity=".7" /></g>
      <g className="m-rotate-r" style={{ transformOrigin: "60px 54px" } as CSSProperties}><circle cx="60" cy="54" r="24" fill="none" stroke="var(--accent)" strokeWidth="3" strokeDasharray="40 14 8 14" /></g>
      <circle cx="60" cy="54" r="5" fill="var(--accent)" className="m-eye" /></svg>,
  ],
  cats: [
    <svg viewBox="0 0 120 100"><path className="m-tail" d="M78 86c18 2 26-10 22-24s4-22 12-20" stroke="#5c4473" strokeWidth="8" fill="none" strokeLinecap="round" />
      <path d="M40 92c-6-28 4-46 20-46s26 18 20 46Z" fill="#5c4473" /><path d="M42 30 38 8l14 12M78 30l4-22-14 12" fill="#5c4473" />
      <circle cx="60" cy="36" r="20" fill="#5c4473" /><path d="M41 30 39 13l10 9M79 30l2-17-10 9" fill="#f2a9c6" />
      <g className="m-blink"><ellipse cx="52" cy="34" rx="3" ry="4" fill="#ffe680" /><ellipse cx="68" cy="34" rx="3" ry="4" fill="#ffe680" /></g>
      <path d="M58 42h4l-2 2.4Z" fill="#f2a9c6" /><path d="M44 42h-10M44 45l-9 3M76 42h10M76 45l9 3" stroke="#e8dcf2" strokeWidth="1.4" /></svg>,
    <svg viewBox="0 0 120 100"><g className="m-roll"><circle cx="60" cy="68" r="24" fill="#e98bb0" /><path d="M40 58q20 12 40 0M38 72q22 12 44 0M48 48q14 22 0 40" stroke="#ffffff70" strokeWidth="3" fill="none" /></g><path d="M84 76c14 4 20 14 30 12" stroke="#e98bb0" strokeWidth="3" fill="none" /></svg>,
  ],
  winter: [
    <svg viewBox="0 0 120 100"><g className="m-breathe"><circle cx="60" cy="76" r="22" fill="#f6fbff" stroke="#b9cde3" strokeWidth="2" /><circle cx="60" cy="42" r="16" fill="#f6fbff" stroke="#b9cde3" strokeWidth="2" />
      <rect x="46" y="16" width="28" height="14" rx="2" fill="#26354a" /><rect x="40" y="28" width="40" height="5" rx="2" fill="#26354a" />
      <g className="m-blink"><circle cx="54" cy="40" r="2.2" fill="#26354a" /><circle cx="66" cy="40" r="2.2" fill="#26354a" /></g><path d="M60 45l12 3-12 2Z" fill="#ff8a3d" />
      <path d="M44 56c10 6 22 6 32 0v7c-10 5-22 5-32 0Z" fill="var(--accent)" /><path className="m-scarf" d="M70 60l6 22-9-2Z" fill="var(--accent)" />
      <circle cx="60" cy="72" r="2.4" fill="#26354a" /><circle cx="60" cy="82" r="2.4" fill="#26354a" /></g></svg>,
    <svg viewBox="0 0 120 100"><path d="M60 14 82 50H70l18 26H32l18-26H38Z" fill="#2f5a4a" /><path d="M60 14 70 30 60 26 50 30Z M44 50h32l-6 6-8-4-8 4-6-4ZM40 76h40l-8 6-8-4-8 4-8-4Z" fill="#ffffff" />
      <rect x="55" y="76" width="10" height="16" fill="#5a3d2c" /><path d="M60 4l2.4 5 5.4.6-4 3.6 1.2 5.3L60 16l-5 2.5 1.2-5.3-4-3.6 5.4-.6Z" fill="#ffd36e" className="m-twinkle" /></svg>,
  ],
  sakura: [
    <svg viewBox="0 0 120 100"><path d="M30 90h60l-6 8H36Z" fill="#8a5a4a" /><path d="M58 90c-4-16 6-20 2-34s10-18 16-22" stroke="#5a3a34" strokeWidth="6" fill="none" strokeLinecap="round" />
      <g className="m-sway">{[[76, 30, 14], [60, 40, 12], [88, 44, 11], [70, 20, 10], [50, 30, 9]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={["#f6b3c7", "#f9cbd7", "#ef90ae"][i % 3]} />)}</g></svg>,
    <svg viewBox="0 0 120 100"><path d="M60 2v14" stroke="#5a3a34" strokeWidth="2" /><g className="m-swing" style={{ transformOrigin: "60px 4px" } as CSSProperties}>
      <ellipse cx="60" cy="50" rx="34" ry="34" fill="#e0483e" opacity=".2" className="m-flicker" /><rect x="44" y="16" width="32" height="6" rx="2" fill="#3a2a28" />
      <ellipse cx="60" cy="48" rx="24" ry="28" fill="#e9573f" /><path d="M42 36h36M38 48h44M42 60h36" stroke="#b83a2a" strokeWidth="2" /><rect x="44" y="74" width="32" height="6" rx="2" fill="#3a2a28" /><path d="M60 80v14" stroke="#e9b44c" strokeWidth="3" /></g></svg>,
  ],
  ocean: [
    <svg viewBox="0 0 120 100"><g className="m-hover"><circle cx="60" cy="36" r="30" fill="#ff9fd6" opacity=".16" /><path d="M36 42c0-18 10-28 24-28s24 10 24 28c-6 3-10-1-16-1s-10 3-16 3-10-3-16-2Z" fill="#ff9fd6" opacity=".85" />
      <g className="m-blink"><circle cx="52" cy="32" r="2.4" fill="#5a2048" /><circle cx="68" cy="32" r="2.4" fill="#5a2048" /></g>
      <path className="m-sway" d="M44 46c-4 14 4 22-2 34M54 48c-2 16 4 22 0 36M66 48c2 16-4 22 0 36M76 46c4 14-4 22 2 34" stroke="#ff9fd6" strokeWidth="3" fill="none" strokeLinecap="round" opacity=".7" /></g></svg>,
    <svg viewBox="0 0 120 100"><g className="m-scuttle"><ellipse cx="60" cy="74" rx="26" ry="16" fill="#ff7a5c" /><path d="M36 70 22 58l-4 8M84 70l14-12 4 8" stroke="#ff7a5c" strokeWidth="5" fill="none" strokeLinecap="round" />
      <circle cx="20" cy="54" r="8" fill="#ff7a5c" /><circle cx="100" cy="54" r="8" fill="#ff7a5c" /><path d="M40 84l-8 8M50 88l-4 8M70 88l4 8M80 84l8 8" stroke="#ff7a5c" strokeWidth="4" strokeLinecap="round" />
      <path d="M52 60v-12M68 60v-12" stroke="#ff7a5c" strokeWidth="3" /><g className="m-blink"><circle cx="52" cy="46" r="4" fill="#fff" /><circle cx="68" cy="46" r="4" fill="#fff" /><circle cx="52" cy="46" r="2" fill="#222" /><circle cx="68" cy="46" r="2" fill="#222" /></g></g></svg>,
  ],
  space: [
    <svg viewBox="0 0 120 100"><g className="m-float"><rect x="44" y="44" width="34" height="36" rx="12" fill="#eef0f8" /><rect x="36" y="48" width="12" height="22" rx="5" fill="#cfd3e6" />
      <circle cx="61" cy="30" r="20" fill="#eef0f8" /><rect x="48" y="22" width="26" height="16" rx="8" fill="#2a2150" /><path d="M54 26q6-3 12 0" stroke="var(--accent)" strokeWidth="2" fill="none" opacity=".8" />
      <path d="M44 56l-12 10M78 56l12-6" stroke="#eef0f8" strokeWidth="9" strokeLinecap="round" /><path d="M54 80v12M68 80v12" stroke="#eef0f8" strokeWidth="9" strokeLinecap="round" />
      <rect x="54" y="54" width="14" height="8" rx="2" fill="var(--accent)" /></g></svg>,
    <svg viewBox="0 0 120 100"><g className="m-hover"><path d="M60 8c14 12 18 30 14 52H46c-4-22 0-40 14-52Z" fill="#eef0f8" /><circle cx="60" cy="32" r="7" fill="var(--accent)" />
      <path d="M46 46 34 62h12ZM74 46l12 16H74Z" fill="#ff7a8a" /><path d="M50 60c2 14 6 22 10 30 4-8 8-16 10-30Z" fill="#ffb347" className="m-flame" /></g></svg>,
  ],
};
// The mascot art is created once at module load; the label reads the language when it renders.
function HoneyLabel() { return <>{t("HONIG")}</>; }
export function Mascots({ style }: { style: StyleId }) {
  // The Christmas figures come with their theme's drawings; their places are there before, so the menu bar keeps its width.
  const late = useModule(style === "xmas" ? xmasArt : null);
  const art = style === "xmas" ? late?.xmasMascots ?? [] : mascots[style];
  if (!art) return null;
  return <>
    <div className="mascot mascot-left" aria-hidden="true">{art[0]}</div>
    <div className="mascot mascot-right" aria-hidden="true">{art[1]}</div>
  </>;
}

/* ---------------- particles ---------------- */
export const particleNames: Record<ParticleId, string> = labels({
  none: msg("Keine"), embers: msg("Glut"), pollen: msg("Pollen & Bienen"), motes: msg("Lichtstaub"), data: msg("Datenströme"), paws: msg("Pfoten & Herzen"), snow: msg("Schnee"), glitter: msg("Schnee & Funken"),
  petals: msg("Blütenblätter"), bubbles: msg("Blasen"), stars: msg("Funkelsterne"), fireflies: msg("Glühwürmchen"), hearts: msg("Herzen"), leaves: msg("Herbstlaub"),
});
const shapes: Partial<Record<ParticleId, (i: number) => React.ReactNode>> = {
  petals: () => <svg viewBox="0 0 20 20"><path d="M10 1C15 5 16 12 10 19 4 12 5 5 10 1Z" /></svg>,
  paws: (i) => i % 3 === 0 ? <svg viewBox="0 0 20 20"><path d="M10 18 3 11a4 4 0 0 1 7-5 4 4 0 0 1 7 5Z" /></svg>
    : <svg viewBox="0 0 20 20"><ellipse cx="10" cy="13" rx="5" ry="4" /><circle cx="4.4" cy="7.6" r="2.2" /><circle cx="8" cy="4.2" r="2.2" /><circle cx="12" cy="4.2" r="2.2" /><circle cx="15.6" cy="7.6" r="2.2" /></svg>,
  hearts: () => <svg viewBox="0 0 20 20"><path d="M10 18 3 11a4 4 0 0 1 7-5 4 4 0 0 1 7 5Z" /></svg>,
  leaves: () => <svg viewBox="0 0 20 20"><path d="M3 17C3 8 9 3 18 2c0 9-5 15-15 15Zm0 0 9-9" /></svg>,
  stars: () => <svg viewBox="0 0 20 20"><path d="M10 0c.8 6 3.2 8.8 10 10-6.8 1.2-9.2 4-10 10-.8-6-3.2-8.8-10-10C6.8 8.8 9.2 6 10 0Z" /></svg>,
  snow: (i) => i % 4 === 0 ? <svg viewBox="0 0 20 20"><path d="M10 1v18M2.2 5.5l15.6 9M2.2 14.5l15.6-9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg> : null,
  glitter: (i) => i % 7 === 0 ? shapes.stars!(i) : shapes.snow!(i),
  pollen: (i) => i % 7 === 0 ? <svg viewBox="0 0 24 20"><ellipse cx="12" cy="12" rx="7" ry="5.4" fill="#f6c64a" /><path d="M9 7v10M14 7v10" stroke="#3a2a14" strokeWidth="2" /><ellipse className="p-wing" cx="10" cy="5" rx="5" ry="3.4" fill="#ffffffcc" /><ellipse className="p-wing" cx="15" cy="5" rx="5" ry="3.4" fill="#ffffffcc" /></svg> : null,
};
const counts = { 1: 12, 2: 22, 3: 38 } as const;
/** Particles over the dashboard. Deterministic positions, CSS motion only (runs on the compositor). */
export function Particles({ type, amount, scheme }: { type: ParticleId; amount: 1 | 2 | 3; scheme: Scheme }) {
  const items = useMemo(() => {
    let seed = type.length * 97 + amount;
    const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    return Array.from({ length: type === "none" ? 0 : counts[amount] }, (_, i) => ({
      i, style: {
        "--x": `${(r() * 100).toFixed(2)}vw`, "--y": `${(r() * 100).toFixed(2)}vh`, "--s": (.6 + r() * .9).toFixed(2),
        "--t": `${(r() * 1).toFixed(3)}`, "--sway": `${(r() * 120 - 60).toFixed(0)}px`, "--spin": `${(r() * 720 - 360).toFixed(0)}deg`,
        animationDelay: `${(-r() * 30).toFixed(2)}s`,
      } as CSSProperties,
    }));
  }, [type, amount]);
  if (!items.length) return null;
  const shape = shapes[type];
  return <div className={`particles p-${type}`} data-scheme={scheme} aria-hidden="true">
    {items.map(({ i, style }) => { const inner = shape?.(i); return <span key={i} className={`p ${inner ? "p-shape" : "p-dot"} ${i % 7 === 0 ? "p-alt" : ""}`} style={style}><i>{inner}</i></span>; })}
    {type === "stars" && <span className="p-shoot" />}
    {type === "data" && <span className="p-scanline" />}
  </div>;
}

/* ---------------- touch feedback ---------------- */
/** What the burst shows per style (for the settings). */
export const glyphNames: Record<Glyph, string> = labels({ spark: msg("Funken"), cane: msg("Zuckerstangen"), honey: msg("Honigwaben"), heart: msg("Herzen"), pixel: msg("Pixeln"), paw: msg("Pfoten"), flake: msg("Schneeflocken"), petal: msg("Blütenblättern"), bubble: msg("Blasen"), star: msg("Sternen") });
const glyphs: Record<Glyph, string> = {
  spark: "<svg viewBox=\"0 0 20 20\"><circle cx=\"10\" cy=\"10\" r=\"4\"/></svg>",
  cane: "<svg viewBox=\"0 0 20 20\"><path d=\"M6 17.5V6.5a4 4 0 0 1 8 0v2\" fill=\"none\" stroke=\"#fff\" stroke-width=\"4.6\" stroke-linecap=\"round\"/><path d=\"M6 17.5V6.5a4 4 0 0 1 8 0v2\" fill=\"none\" stroke=\"#d1394a\" stroke-width=\"4.6\" stroke-dasharray=\"2.4 3\"/></svg>",
  honey: "<svg viewBox=\"0 0 20 20\"><path d=\"M10 1.5 17.4 5.8v8.4L10 18.5 2.6 14.2V5.8Z\"/></svg>",
  heart: "<svg viewBox=\"0 0 20 20\"><path d=\"M10 18 3 11a4 4 0 0 1 7-5 4 4 0 0 1 7 5Z\"/></svg>",
  pixel: "<svg viewBox=\"0 0 20 20\"><rect x=\"5\" y=\"5\" width=\"10\" height=\"10\"/></svg>",
  paw: "<svg viewBox=\"0 0 20 20\"><ellipse cx=\"10\" cy=\"13\" rx=\"5\" ry=\"4\"/><circle cx=\"4.4\" cy=\"7.6\" r=\"2.2\"/><circle cx=\"8\" cy=\"4.2\" r=\"2.2\"/><circle cx=\"12\" cy=\"4.2\" r=\"2.2\"/><circle cx=\"15.6\" cy=\"7.6\" r=\"2.2\"/></svg>",
  flake: "<svg viewBox=\"0 0 20 20\"><path d=\"M10 1v18M2.2 5.5l15.6 9M2.2 14.5l15.6-9\" stroke=\"currentColor\" stroke-width=\"2.4\" stroke-linecap=\"round\" fill=\"none\"/></svg>",
  petal: "<svg viewBox=\"0 0 20 20\"><path d=\"M10 1C15 5 16 12 10 19 4 12 5 5 10 1Z\"/></svg>",
  bubble: "<svg viewBox=\"0 0 20 20\"><circle cx=\"10\" cy=\"10\" r=\"7\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"/><circle cx=\"7.4\" cy=\"7.4\" r=\"1.6\"/></svg>",
  star: "<svg viewBox=\"0 0 20 20\"><path d=\"M10 0c.8 6 3.2 8.8 10 10-6.8 1.2-9.2 4-10 10-.8-6-3.2-8.8-10-10C6.8 8.8 9.2 6 10 0Z\"/></svg>",
};
const pressable = "button, [role=button], [role=tab], [role=switch], a[href], summary, select, input[type=checkbox], input[type=radio], input[type=range], label.toggle-row, .chip";

/**
 * Visible feedback for every tap in the whole program: a ripple in the accent colour and, in theme
 * mode, a small burst of the style's glyph (paws, flakes, petals …). Drawn into one overlay layer, so
 * no control changes its layout. Imperative on purpose: no re-render per tap.
 * With Windows' animation effects off (prefers-reduced-motion) the same picture lights up for a moment and nothing
 * moves (`fx-calm`): the person chose the feedback here, and here motion is on (else `mode` is "off", App.tsx).
 */
export function useTouchFeedback(layer: React.RefObject<HTMLDivElement | null>, mode: "theme" | "ripple" | "off", glyph: Glyph) {
  useEffect(() => {
    const root = layer.current;
    if (!root || mode === "off") return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const listener = (event: PointerEvent) => {
      if (event.button > 0) return;
      const target = event.target instanceof Element ? event.target.closest(pressable) : null;
      if (!target || (target as HTMLButtonElement).disabled || target.closest("[aria-disabled=true]")) return;
      const burst = document.createElement("div");
      burst.className = `fx-burst ${target.matches("input[type=range]") ? "fx-small" : ""} ${reduced.matches ? "fx-calm" : ""}`;
      // Begun on the page: it goes when this tap opens a window over it (design/details.css).
      if (!document.querySelector(".dialog-backdrop")) burst.dataset.page = "";
      burst.style.left = `${event.clientX}px`; burst.style.top = `${event.clientY}px`;
      burst.innerHTML = '<span class="fx-ring"></span>' + (mode === "theme" ? Array.from({ length: 7 }, (_, i) => {
        const angle = (i / 7) * Math.PI * 2 + Math.random() * .6, distance = 48 + Math.random() * 30;
        return `<span class="fx-glyph" style="--dx:${(Math.cos(angle) * distance).toFixed(1)}px;--dy:${(Math.sin(angle) * distance - 8).toFixed(1)}px;--r:${Math.round(Math.random() * 120 - 60)}deg">${glyphs[glyph]}</span>`;
      }).join("") : "");
      root.appendChild(burst);
      window.setTimeout(() => burst.remove(), 900);
    };
    // Capture: the burst also appears when a control stops propagation.
    document.addEventListener("pointerdown", listener, true);
    return () => document.removeEventListener("pointerdown", listener, true);
  }, [layer, mode, glyph]);
}
