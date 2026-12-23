// The drawings of the theme "Weihnachtsabend" (Christmas Eve): a room with a decorated tree, presents, red curtains and a
// candle arch in front of a snowed-in village; the light version is the morning after. Loaded the first time the theme
// shows (Scenes.tsx, ThemeArt.tsx), so a start without it costs nothing (bundleBudget.ts). Drawn like the other scenes:
// 1600 x 1000, cropped like a photo, motion through the classes of Backgrounds.tsx. The lights blink in a few groups
// instead of one by one: far fewer moving parts than the liveliest of the other scenes.
import type { ReactNode } from "react";
import { glow, m, pine, random, Sky } from "./Scenes";
import type { Scheme } from "./types";
import "./xmasArt.css";

const night = {
  wall: "#0f2c26", wall2: "#143a30", stripe: "#ffffff07", star: "#f0cf86", panel: "#0d2822", line: "#1f4b3e", rail: "#1c4438",
  floor1: "#2c1b13", floor2: "#170d09", plank: "#00000047", patch: "#6f93cf", rug: "#7a1a29", rugEdge: "#dfb56a", rugIn: "#5f1320",
  frame: "#a98656", frameHi: "#c9a670", frameLo: "#6f5434", sky1: "#0a1530", sky2: "#2b4b7c", moon: "#f1dca4", hill1: "#435c88", hill2: "#617da8", hill3: "#7b96bd", house: ["#4a2f2b", "#3a3346", "#57382c", "#33424f"], roof: "#c6d6ea", drift: "#9fb4d2", lit: "#ffcf73", fir: "#122a42", firSnow: "#bccfe6",
  cloth: "#8d1c2e", clothLo: "#5f0f1e", clothHi: "#b8324a", wood: "#c08a4c", woodLo: "#8a5c2a", candle: "#f6e7cc",
  gold: "#e0ac4e", goldHi: "#ffe3a1", goldLo: "#94641f", red: "#c5283b", redHi: "#ff7d86", redLo: "#7c0f20", cream: "#f3e4c8", creamHi: "#fffaf0", creamLo: "#b99d74", green: "#1f6a45", greenLo: "#113f2a",
  bough1: "#0b2f20", bough2: "#2d7a4a", needle: "#7fcf9b", fir1: "#0d3222", fir2: "#1f5f3c", fir3: "#3f8f5d", bulb: "#ffd98a", trunk: "#3b2416", shade: .42, warm: .5,
};
const morning: typeof night = {
  wall: "#f8f1e4", wall2: "#f0e4cf", stripe: "#a7343f0a", star: "#b5303d", panel: "#fffaf1", line: "#e3d5bd", rail: "#fffdf8",
  floor1: "#dcb98c", floor2: "#c59c6c", plank: "#7a4f2626", patch: "#fff6dc", rug: "#b9333f", rugEdge: "#fff1d6", rugIn: "#a32733",
  frame: "#ffffff", frameHi: "#ffffff", frameLo: "#d9c9ae", sky1: "#a4d0ee", sky2: "#ffe9d3", moon: "#fff3c9", hill1: "#cfe0ee", hill2: "#e4eef6", hill3: "#ffffff", house: ["#c98a6c", "#b7a2b4", "#d8a878", "#9fb3bd"], roof: "#ffffff", drift: "#ffffff", lit: "#ffe3a0", fir: "#5f8f86", firSnow: "#ffffff",
  cloth: "#c23a48", clothLo: "#94222f", clothHi: "#de6570", wood: "#c98f50", woodLo: "#9a6a34", candle: "#fff6e4",
  gold: "#dba23a", goldHi: "#ffdc84", goldLo: "#a8701f", red: "#cf3242", redHi: "#ff9aa0", redLo: "#98182a", cream: "#fff3dd", creamHi: "#ffffff", creamLo: "#d8bf96", green: "#2f8055", greenLo: "#1d5c3b",
  bough1: "#1a5e3b", bough2: "#4a9e68", needle: "#c6ecd0", fir1: "#1c5c3a", fir2: "#2f7d50", fir3: "#5aa877", bulb: "#ffe09a", trunk: "#7a5233", shade: 0, warm: .3,
};

const round = (n: number) => Math.round(n * 10) / 10;
/** A place on a hanging line from `a` to `b`, `sag` deep in the middle. */
const hang = (a: number, b: number, sag: number, t: number) => [round(a + (b - a) * t), round(9 + sag * 4 * t * (1 - t))] as const;

const bow = (x: number, y: number, s: number, fill: string, dark: string, key?: number) => <g key={key} transform={`translate(${round(x)} ${round(y)}) scale(${s})`}>
  <path d="M-4 4L-22 46l11-4 5 10L4 8ZM4 4l18 42-11-4-5 10L-4 8Z" fill={dark} />
  <path d="M0 0C-14-26-44-24-42-2S-14 20 0 4C14 20 40 20 42-2S14-26 0 0Z" fill={fill} />
  <path d="M-4 0C-16-10-30-12-34-4s14 12 30 6ZM4 0C16-10 30-12 34-4S20 8 4 2Z" fill={dark} opacity=".55" />
  <rect x="-8" y="-8" width="16" height="18" rx="6" fill={fill} />
</g>;
/** A present standing on `y`: box, lid, ribbon and bow. */
const gift = (x: number, y: number, w: number, h: number, [box, dark]: string[], [band, bandLo]: string[], shade: string, key: number) => <g key={key} transform={`translate(${x} ${y})`}>
  <ellipse cx={w / 2} cy="0" rx={w * .6} ry="9" fill="#00000047" />
  <path d={`M0 0V${-h}h${w}V0Z`} fill={box} /><path d={`M${w * .41} 0V${-h}h${w * .18}V0Z`} fill={band} />
  <path d={`M0 0V${-h}h${w}V0Z`} fill={shade} />
  <path d={`M-5 ${-h + 10}v-22h${w + 10}v22Z`} fill={box} /><path d={`M${w * .41 - 1} ${-h + 10}v-22h${w * .18 + 2}v22Z`} fill={band} /><path d={`M0 ${-h + 10}h${w}v6H0Z`} fill={dark} opacity=".6" />
  {bow(w / 2, -h - 16, .5 + w / 260, band, bandLo)}
</g>;
const cane = (x: number, y: number, turn: number, red: string, key: number) => <g key={key} transform={`translate(${round(x)} ${round(y)}) rotate(${turn})`} fill="none" strokeLinecap="round" strokeWidth="7">
  <path d="M0 26V0a9 9 0 0 1 18 0v4" stroke="#fff" /><path d="M0 24V0a9 9 0 0 1 18 0v4" stroke={red} strokeDasharray="5 8" strokeLinecap="butt" />
</g>;

export function XmasScene({ k, scheme }: { k: string; scheme: Scheme }) {
  const dark = scheme === "dark", c = dark ? night : morning;
  const r = random(24), id = (name: string) => `${k}-${name}`, url = (name: string) => `url(#${k}-${name})`;
  const fade = (name: string, stops: [string, number][], turn = false) => <linearGradient id={id(name)} x1="0" y1="0" x2={turn ? 1 : 0} y2={turn ? 0 : 1}>{stops.map(([color, at]) => <stop key={at} offset={at} stopColor={color} />)}</linearGradient>;
  const ball = (name: string, hi: string, mid: string, lo: string) => <radialGradient id={id(name)} cx=".36" cy=".3" r=".78"><stop stopColor={hi} /><stop offset=".45" stopColor={mid} /><stop offset="1" stopColor={lo} /></radialGradient>;
  const balls = [url("red"), url("gold"), url("cream")];
  const spot = (x: number, y: number, size: number, key: string | number) => <circle key={key} cx={x} cy={y} r={size} fill={url("bulb")} />;

  /* The tree: tiers of boughs from the top down, each lit at its lower edge and shaded under the next one. */
  const X = 1190;
  const lights: [number, number][][] = [[], [], [], []], hung: { x: number; y: number; s: number; fill: string; inner: boolean }[] = [];
  const boughs = Array.from({ length: 9 }, (_, i) => {
    const t = (i + 1) / 9, half = 22 + 272 * t ** 1.12, top = i < 2 ? 178 : 184 + 62 * (i - 1.1), bottom = 226 + 540 * t, sag = 8 + 28 * t, tips = 4 + i * 2, deep = bottom - top;
    const edge = (u: number) => [X + half * u, bottom + sag * (1 - u * u)] as const;
    let d = `M${X} ${round(top)}C${round(X + half * .3)} ${round(top + deep * .5)} ${round(X + half * .72)} ${round(bottom - deep * .22)} ${round(X + half)} ${round(bottom)}`, needles = "";
    for (let n = 0; n < tips; n++) {
      const [x1] = edge(1 - 2 * n / tips), [xm, ym] = edge(1 - (2 * n + 1) / tips), [x2, y2] = edge(1 - (2 * n + 2) / tips), lean = (xm - X) * .05, low = ym + 9 + r() * 8;
      d += `Q${round(n ? x1 + lean * .4 : xm + 14)} ${round(n ? ym - 12 : ym - 6)} ${round(xm + lean)} ${round(low)}Q${round((xm + x2) / 2 - 2)} ${round(y2 - 10)} ${round(x2)} ${round(y2 - 9)}`;
      for (let b = 0; b < 3; b++) { const u = .95 * (1 - 2 * (n + b / 3 + r() * .2) / tips), [ex, ey] = edge(u), s = (i ? .5 : .24) + r() * .22; needles += `M${round(X + half * u * s)} ${round(top + (ey - top) * s)}Q${round(X + half * u * .84)} ${round(top + (ey - top) * (s + .3))} ${round(ex)} ${round(ey - 5)}`; }
      // An ornament on every third tip or so, never on the outermost ones of the lowest tier.
      if (i > 1 && (n * 2 + i) % 5 < 2 && (i < 8 || (n > 1 && n < tips - 2))) hung.push({ x: xm + lean, y: ym - 6 + (i < 8 ? r() * 12 : -18), s: 9 + i * 1.1 + r() * 4, fill: balls[(n + i * 2) % 3], inner: n > 0 && n < tips - 1 });
    }
    const count = Math.max(1, Math.round(half / 25));
    for (let n = 0; n <= count; n++) { const u = -.88 + 1.76 * n / count, [x, y] = edge(u); lights[(n + i * 2) % 4].push([round(x), round(y - 24 - (1 - u * u) * 8)]); }
    return { needles, wire: `M${round(X - half * .9)} ${round(bottom - 22)}Q${X} ${round(bottom + sag * 2 - 32)} ${round(X + half * .9)} ${round(bottom - 22)}`,
      d: d + `C${round(X - half * .72)} ${round(bottom - deep * .22)} ${round(X - half * .3)} ${round(top + deep * .5)} ${X} ${round(top)}Z` };
  }).reverse();
  const points = Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? 21 : 50; return `${round(Math.cos(a) * q)} ${round(Math.sin(a) * q)}`; });

  /* The garland along the top: needles on both sides of a hanging line, so high and flat that it shows in the narrow strip above
     the cards. */
  // The star stands between two bows; in an upright window, where the tree steps 390 to the left, below one.
  const swags = Array.from({ length: 8 }, (_, i) => [i * 260 - 240, i * 260 + 20]), sag = 32, fir = ["", "", ""];
  for (const [a, b] of swags) for (let n = 0; n <= 94; n++) {
    const t = n / 94, [x, y] = hang(a, b, sag, t), along = Math.atan2(4 * sag * (1 - 2 * t), b - a);
    const turn = along + (n % 2 ? 1 : -1) * (.6 + r() * .75), long = 20 + r() * 13;
    if (x > -30 && x < 1630) fir[n % 3] += `M${x} ${y}l${round(Math.cos(turn) * long)} ${round(Math.sin(turn) * long)}`;
  }
  const candles = Array.from({ length: 7 }, (_, i) => { const a = Math.PI * (i + .75) / 7.5; return [round(420 - Math.cos(a) * 103), round(616 - Math.sin(a) * 109)]; });

  return <>
    <Sky id={id("wall")} top={c.wall} bottom={c.wall2} />
    <defs>
      <pattern id={id("paper")} width="128" height="176" patternUnits="userSpaceOnUse">
        <rect width="64" height="176" fill={c.stripe} />
        <path d="M32 40l3 9 9 3-9 3-3 9-3-9-9-3 9-3ZM96 128l3 9 9 3-9 3-3 9-3-9-9-3 9-3Z" fill={c.star} opacity=".13" />
      </pattern>
      {fade("floor", [[c.floor1, 0], [c.floor2, 1]])}{fade("sky", [[c.sky1, 0], [c.sky2, 1]])}{fade("bough", [[c.bough1, .5], [c.bough2, 1]])}{fade("patch", [[c.patch, 0], [`${c.patch}00`, .9]])}
      {fade("cloth", [[c.clothLo, 0], [c.cloth, .22], [c.clothLo, .4], [c.clothHi, .62], [c.cloth, .8], [c.clothLo, 1]], true)}
      {fade("side", [["#ffffff1f", 0], ["#ffffff00", .35], ["#00000000", .6], ["#00000040", 1]], true)}
      {ball("red", c.redHi, c.red, c.redLo)}{ball("gold", c.goldHi, c.gold, c.goldLo)}{ball("cream", c.creamHi, c.cream, c.creamLo)}
      <radialGradient id={id("bulb")}><stop stopColor="#fffaf0" /><stop offset=".17" stopColor={c.bulb} /><stop offset=".3" stopColor={c.bulb} stopOpacity=".5" /><stop offset="1" stopColor={c.bulb} stopOpacity="0" /></radialGradient>
      {glow(id("warm"), "#ffc46b", c.warm)}{glow(id("moon"), c.moon, dark ? .4 : .55)}
      <radialGradient id={id("dim")} cx=".5" cy=".46" r=".78"><stop offset=".45" stopColor="#040a08" stopOpacity="0" /><stop offset="1" stopColor="#040a08" stopOpacity={c.shade} /></radialGradient>
      <clipPath id={id("pane")}><rect x="172" y="162" width="496" height="446" /></clipPath>
      {[170, 230].map((w, i) => <pattern key={w} id={id(`snow${i}`)} width={w} height={w} patternUnits="userSpaceOnUse">
        {/* one flake in each of the fields, so none lie side by side */}
        {Array.from({ length: 16 }, (_, n) => <circle key={n} cx={round((n % 4 + .2 + r() * .6) * w / 4)} cy={round((Math.floor(n / 4) + .2 + r() * .6) * w / 4)} r={round(1.1 + i * .9 + r() * 1.3)} fill="#fff" opacity={i ? .95 : .7} />)}
      </pattern>)}
    </defs>
    <rect width="1600" height="700" fill={url("paper")} />
    {/* wainscot and floor, with the light that falls in */}
    <rect y="640" width="1600" height="180" fill={c.panel} />
    <path d={Array.from({ length: 7 }, (_, i) => `M${22 + i * 232} 678h188v100h-188Z`).join("")} fill="none" stroke={c.line} strokeWidth="4" />
    <path d="M0 634h1600v16H0ZM0 800h1600v20H0Z" fill={c.rail} />
    <rect y="820" width="1600" height="180" fill={url("floor")} />
    <path d={"M0 858h1600M0 912h1600" + Array.from({ length: 15 }, (_, i) => `M${(i + 6.25 - 7) * 128} 820L${800 + (i - 7) * 176} 1000`).join("")} stroke={c.plank} strokeWidth="3" fill="none" />
    <path d="M250 832h104l-26 168H164ZM368 832h104l28 168H340ZM486 832h104l88 168H514Z" fill={url("patch")} opacity={dark ? .16 : .5} />

    {/* the window: night (or morning), hills, the village, falling snow */}
    <g clipPath={url("pane")}>
      <rect x="172" y="162" width="496" height="446" fill={url("sky")} />
      {dark && <path d={Array.from({ length: 30 }, () => `M${round(180 + r() * 480)} ${round(170 + r() * 190)}h.1`).join("")} stroke="#fff" strokeWidth="2.6" strokeLinecap="round" opacity=".75" />}
      <circle cx="462" cy="226" r="96" fill={url("moon")} />{dark ? <path d="M470 198a28 28 0 1 0 19 45 24 24 0 0 1-19-45Z" fill={c.moon} /> : <circle cx="462" cy="226" r="25" fill={c.moon} />}
      <path d="M160 430C240 380 300 400 360 384S480 340 560 372 640 390 690 376V620H160Z" fill={c.hill1} />
      {[[196, 424, 74], [232, 420, 92], [270, 410, 70], [590, 388, 64], [622, 396, 84], [652, 400, 100]].map(([x, y, h], i) => pine(x, y, h, c.fir, c.firSnow, i))}
      <path d="M160 474C230 452 300 470 380 452S560 440 690 462V620H160Z" fill={c.hill2} />
      {[[214, 500, 78, 58, 0], [318, 484, 66, 50, 1], [510, 480, 70, 54, 3], [398, 498, 90, 66, 2], [590, 502, 82, 60, 0]].map(([x, y, w, h, n]) => <g key={x} transform={`translate(${x} ${y}) scale(${w / 100} ${h / 100})`}>
        <path d="M68-162h16v60H68Z" fill={c.house[(n + 1) % 4]} /><path d="M65-172h22v14H65Z" fill={c.roof} />
        <path d="M0 0V-100L50-162 100-100V0Z" fill={c.house[n]} /><path d="M-11-90L50-178 111-90 102-78 50-150-2-78Z" fill={c.roof} />
        <path d="M16-74h22v30H16ZM60-74h22v30H60ZM43-118h14v20H43Z" fill={c.lit} />
      </g>)}
      <path d="M160 522C240 498 300 520 400 508S580 494 690 516V620H160Z" fill={c.hill3} />
      <rect x="160" y="-30" width="520" height="650" fill={url("snow0")} {...m("loop", 18, { "--ly": "170px" })} />
      <rect x="160" y="-90" width="520" height="710" fill={url("snow1")} {...m("loop", 15, { "--ly": "230px" })} />
    </g>
    <path d="M150 140h540v490H150ZM172 162v446h496V162Z" fill={c.frame} fillRule="evenodd" />
    <path d="M331 162v446M509 162v446M172 296h496" stroke={c.frame} strokeWidth="11" />
    <path d="M172 164h496M338 302v306M516 302v306M178 303h148M342 303h162M520 303h148" stroke={c.frameLo} strokeWidth="3" opacity=".6" />
    <path d="M172 608v-18c34-16 66 2 96-4s44-10 58 0v22ZM337 608v-20c30-12 52 6 86-2s52-8 80 2v20ZM515 608v-22c24-10 56 6 82 0s50-14 71-2v24ZM178 291c30-12 52-2 76-6s50-6 71 6ZM342 291c22-10 60 2 86-4s50-4 74 4ZM520 291c30-10 48 0 74-4s44-6 68 4Z" fill={c.drift} />
    {/* the sill with the candle arch */}
    <rect x="126" y="626" width="588" height="24" rx="6" fill={c.frameHi} /><rect x="126" y="641" width="588" height="9" rx="4" fill={c.frameLo} />
    <circle cx="420" cy="560" r="190" fill={url("warm")} {...m("flicker", 6)} />
    <path d="M294 627v-11h16C310 546 358 502 420 502s110 44 110 114h16v11ZM324 616h192c0-62-42-100-96-100s-96 38-96 100Z" fill={c.wood} fillRule="evenodd" />
    <path d="M360 617l16-34-8 2 14-28 14 28-8-2 16 34ZM440 617l14-30-7 2 13-26 13 26-7-2 14 30ZM404 617v-24l16-14 16 14v24Z" fill={c.woodLo} />
    <path d={candles.map(([x, y]) => `M${x - 4} ${y}v-20h8v20Z`).join("")} fill={c.candle} />
    <g {...m("flicker", 4)}>{candles.map(([x, y], i) => spot(x, y - 29, 22, i))}<path d={candles.map(([x, y]) => `M${x} ${y - 41}c6 8 6 18 0 21-6-3-6-13 0-21Z`).join("")} fill="#ffcf73" /></g>
    {/* curtains */}
    {["", "translate(840 0) scale(-1 1)"].map((transform) => <g key={transform} transform={transform || undefined}>
      <path d="M84 118H268C262 250 236 392 168 476 194 570 206 700 202 812H78C88 700 88 570 96 476 86 392 84 250 84 118Z" fill={url("cloth")} />
      <path d="M128 118C130 260 126 380 116 474M172 118C172 260 156 390 134 474M220 118C214 260 184 400 150 474M116 492C112 600 112 700 108 812M140 492C152 600 156 700 154 812" stroke={c.clothLo} strokeWidth="5" fill="none" opacity=".6" />
      <path d="M90 466q42 24 84 2l2 18q-44 22-88-2Z" fill={c.gold} /><circle cx="172" cy="478" r="8" fill={c.goldHi} />
    </g>)}
    <path d="M62 116h716" stroke={c.gold} strokeWidth="10" strokeLinecap="round" /><path d="M56 103a13 13 0 1 1-.1 0ZM784 103a13 13 0 1 1-.1 0Z" fill={c.gold} />

    {/* the tree with its lights, presents around it */}
    <g className="xmas-tree">
      <ellipse cx={X} cy="906" rx="410" ry="62" fill={c.rug} /><ellipse cx={X} cy="906" rx="386" ry="54" fill={c.rugIn} stroke={c.rugEdge} strokeWidth="5" /><ellipse cx={X} cy="906" rx="350" ry="45" fill={c.rug} />
      <circle cx={X} cy="500" r="560" fill={url("warm")} {...m("breathe", 16, { "--o1": .85, "--o2": 1 })} />
      <circle cx={X} cy="180" r="150" fill={url("warm")} {...m("breathe", 9, { "--o1": .7, "--o2": 1 })} />
      <path d={`M${X - 22} 760h44v120h-44Z`} fill={c.trunk} />
      {gift(919, 884, 100, 56, [c.cream, c.creamLo], [c.red, c.redLo], url("side"), 1)}{gift(1365, 882, 104, 62, [c.red, c.redLo], [c.gold, c.goldLo], url("side"), 2)}
      {boughs.map(({ d, needles, wire }, i) => <g key={i}>
        <path d={d} fill={url("bough")} /><path d={needles} stroke={c.needle} strokeWidth="2" fill="none" opacity=".24" strokeLinecap="round" />
        <path d={wire} stroke={c.bough1} strokeWidth="2.5" fill="none" />
      </g>)}
      {hung.map(({ x, y, s, fill, inner }, i) => inner && i % 9 === 4 ? cane(x - 8, y - 14, i % 2 ? 12 : -10, c.red, i) : inner && i % 9 === 7 ? bow(x, y - 4, .42, c.red, c.redLo, i)
        : <g key={i}><path d={`M${round(x - s * .24)} ${round(y - s * 1.28)}h${round(s * .48)}v${round(s * .4)}h${round(-s * .48)}Z`} fill={c.goldLo} /><circle cx={round(x)} cy={round(y)} r={round(s)} fill={fill} /></g>)}
      {lights.map((group, i) => <g key={i} {...m("twinkle", 5 + i, { "--o1": .5, "--o2": 1, animationDelay: `${-i * 1.6}s` })}>{group.map(([x, y], n) => spot(x, y, 17, n))}</g>)}
      <g transform={`translate(${X} 180)`}><path d={`M${points.join("L")}Z`} fill={c.gold} /><path d={points.map((p, i) => i % 2 ? "" : `M0 0L${p}L${points[i + 1]}Z`).join("")} fill={c.goldHi} opacity=".85" /></g>
      {gift(1035, 906, 92, 58, [c.green, c.greenLo], [c.cream, c.creamLo], url("side"), 3)}{gift(1149, 916, 126, 74, [c.gold, c.goldLo], [c.red, c.redLo], url("side"), 4)}{gift(1297, 914, 76, 48, [c.cream, c.creamLo], [c.green, c.greenLo], url("side"), 5)}
    </g>

    {/* the fir garland along the top */}
    <g className="xmas-garland">
      {fir.map((d, i) => <path key={i} d={d} stroke={[c.fir1, c.fir2, c.fir3][i]} strokeWidth={5 - i} strokeLinecap="round" fill="none" />)}
      {swags.flatMap(([a, b], s) => [.32, .7].map((t, i) => { const [x, y] = hang(a, b, sag, t); return <circle key={`${s}-${i}`} cx={x} cy={y + 20} r="13" fill={balls[(i + s) % 3]} />; }))}
      {[0, 1].map((g) => <g key={g} {...m("twinkle", 6 + g, { "--o1": .5, "--o2": 1, animationDelay: `${-g * 3}s` })}>
        {swags.flatMap(([a, b], s) => [.16, .42, .58, .85].map((t, i) => { const [x, y] = hang(a, b, sag, t); return (i + s) % 2 === g ? spot(x, y + 4, 26, `${s}-${i}`) : null; }))}
      </g>)}
      {swags.slice(2, 7).map(([a]) => bow(a, 23, 1.1, c.red, c.redLo, a))}
    </g>
    <rect width="1600" height="1000" fill={url("dim")} />
  </>;
}

/** Beside the menu bar: a reindeer with a red nose and lights on its antlers, a present with a candle. */
export const xmasMascots: [ReactNode, ReactNode] = [
  <svg viewBox="0 0 120 100"><g className="m-breathe">
    <ellipse cx="60" cy="86" rx="24" ry="16" fill="#84553a" /><ellipse cx="60" cy="90" rx="14" ry="11" fill="#e6caa8" /><ellipse cx="44" cy="96" rx="9" ry="5" fill="#573522" /><ellipse cx="76" cy="96" rx="9" ry="5" fill="#573522" />
    <path d="M47 28C40 23 35 15 37 3M38 15c-6-1-10-5-11-11M44 25c-8 2-14 0-18-5M73 28c7-5 12-13 10-25M82 15c6-1 10-5 11-11M76 25c8 2 14 0 18-5" stroke="#c39a68" strokeWidth="4.6" fill="none" strokeLinecap="round" />
    <path className="m-ear" d="M44 39C36 28 24 28 19 34c3 8 14 13 24 11Z" fill="#84553a" /><path d="M76 39c8-11 20-11 25-5-3 8-14 13-24 11Z" fill="#84553a" /><path d="M41 40c-6-6-12-7-17-5 4 5 10 7 17 7ZM79 40c6-6 12-7 17-5-4 5-10 7-17 7Z" fill="#eab8a4" />
    <path d="M60 22c15 0 22 9 22 22 0 9-4 15-7 20-3 6-8 9-15 9s-12-3-15-9c-3-5-7-11-7-20 0-13 7-22 22-22Z" fill="#9c6a47" /><ellipse cx="60" cy="59" rx="16" ry="12" fill="#efd7b8" />
    <g className="m-blink"><circle cx="50" cy="42" r="3.8" fill="#2a180e" /><circle cx="70" cy="42" r="3.8" fill="#2a180e" /><circle cx="51.3" cy="40.6" r="1.2" fill="#fff" /><circle cx="71.3" cy="40.6" r="1.2" fill="#fff" /></g>
    <g className="m-flicker" fill="#ff5a5a"><circle cx="60" cy="54" r="14" opacity=".12" /><circle cx="60" cy="54" r="10.5" opacity=".22" /></g><circle cx="60" cy="54" r="6.8" fill="#e2323f" /><circle cx="57.8" cy="51.6" r="2" fill="#fff" opacity=".85" />
    <path d="M53 64q7 5 14 0" stroke="#7a4d31" strokeWidth="2" fill="none" strokeLinecap="round" />
    <path className="m-scarf" d="M69 76l9 18-6 1-4-3-4 3-2-17Z" fill="#a31c2f" /><path d="M41 69c12 8 26 8 38 0l3 8c-13 8-31 8-44 0Z" fill="#c92c3f" /><path d="M50 73l-2 8M60 75v8M70 73l2 8" stroke="#ffe9c7" strokeWidth="2.6" />
    <g className="m-flicker"><circle cx="37" cy="3" r="3.2" fill="#ffd36e" /><circle cx="27" cy="4" r="2.8" fill="#ff6b74" /><circle cx="26" cy="20" r="2.8" fill="#8fd9ae" /><circle cx="83" cy="3" r="3.2" fill="#ffd36e" /><circle cx="93" cy="4" r="2.8" fill="#8fd9ae" /><circle cx="94" cy="20" r="2.8" fill="#ff6b74" /></g>
  </g></svg>,
  <svg viewBox="0 0 120 100"><g className="m-flicker" fill="#ffc163"><circle cx="86" cy="28" r="30" opacity=".08" /><circle cx="86" cy="28" r="22" opacity=".12" /><circle cx="86" cy="28" r="14" opacity=".2" /></g>
    <path d="M86 42c-7-9-4-20 0-28 4 8 8 19 0 28Z" fill="#ffb347" className="m-flame" /><path d="M86 41c-3-5-2-10 0-14 2 4 3 9 0 14Z" fill="#fff3c9" />
    <path d="M76 46h20v46H76Z" fill="#ead4b0" /><path d="M76 44h20v12c-2 4-5 3-5 0-2-3-5-2-5 3 0 5-5 5-5 0 0-4-4-4-5-1Z" fill="#fff6e2" />
    <path d="M66 95c10-6 32-6 42 0M70 95l-6-7M77 92l-4-8M97 92l4-8M104 95l6-7M87 91l3-7" stroke="#3a8f5c" strokeWidth="4" fill="none" strokeLinecap="round" />
    <path d="M22 56h48v36a3 3 0 0 1-3 3H25a3 3 0 0 1-3-3Z" fill="#b92539" /><path d="M58 56h12v36a3 3 0 0 1-3 3h-9Z" fill="#8f1629" /><rect x="18" y="45" width="56" height="14" rx="3" fill="#d43b4d" /><path d="M41 45h11v50H41Z" fill="#f2c469" />
    <path d="M46 45C39 28 21 28 22 39c1 7 16 9 24 6ZM46 45c7-17 25-17 24-6-1 7-16 9-24 6Z" fill="#f2c469" /><path d="M44 43c-6-9-15-11-17-6 2 4 10 7 17 6ZM48 43c6-9 15-11 17-6-2 4-10 7-17 6Z" fill="#b57d26" /><circle cx="46" cy="44" r="5" fill="#ffdd8f" />
    <circle cx="83" cy="93" r="3.6" fill="#d43b4d" /><circle cx="90" cy="95" r="3.6" fill="#d43b4d" /></svg>,
];