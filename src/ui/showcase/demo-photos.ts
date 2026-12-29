// Three photos "from the phone" for the public pictures: the sea in the evening, a lake between mountains, a forest in the morning.
// Drawn here from noise, light and haze, so they look taken and not drawn at the size of the card; nobody's photo, no real place.
const W = 900, H = 1200;
const svg = (body: string) => "data:image/svg+xml;base64," + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`).toString("base64");
/** Numbers that look like chance and are the same in every run. */
const chance = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
/** The line of a ridge: ever smaller steps on larger ones. */
function ridge(y: number, height: number, seed: number, rough = .52): string {
  const next = chance(seed), n = 128, line = new Array<number>(n + 1).fill(0);
  line[0] = next() - .5; line[n] = next() - .5;
  for (let step = n, amp = 1; step > 1; step /= 2, amp *= rough) for (let i = step / 2; i < n; i += step) line[i] = (line[i - step / 2] + line[i + step / 2]) / 2 + (next() - .5) * amp;
  return line.map((v, i) => `${i ? "L" : "M"}${(i / n * W).toFixed(1)} ${(y - v * height).toFixed(1)}`).join("");
}
const land = (y: number, height: number, seed: number, fill: string, to = H, rough?: number) => `<path d="${ridge(y, height, seed, rough)}L${W} ${to}L0 ${to}Z" fill="${fill}"/>`;
const grain = `<filter id="grain" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .5 -.12"/></filter>`;
const film = `<rect width="${W}" height="${H}" filter="url(#grain)" opacity=".28" style="mix-blend-mode:overlay"/><rect width="${W}" height="${H}" fill="url(#edge)"/>`;
const edge = `<radialGradient id="edge" cx=".5" cy=".48" r=".8"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></radialGradient>`;

const sea = () => svg(`<defs>${edge}${grain}
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3c5a86"/><stop offset=".45" stop-color="#a98a9b"/><stop offset=".8" stop-color="#f0a36b"/><stop offset="1" stop-color="#ffd08a"/></linearGradient>
  <linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9945f"/><stop offset=".25" stop-color="#7f6a7c"/><stop offset="1" stop-color="#20344e"/></linearGradient>
  <linearGradient id="sand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a4148"/><stop offset="1" stop-color="#1c191f"/></linearGradient>
  <radialGradient id="glow"><stop offset="0" stop-color="#fff3cf"/><stop offset=".18" stop-color="#ffe0a0" stop-opacity=".9"/><stop offset="1" stop-color="#ff9a55" stop-opacity="0"/></radialGradient>
  <filter id="clouds" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".0022 .0095" numOctaves="5" seed="11"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 .78  0 0 0 0 .66  1.9 0 0 0 -.86"/></filter>
  <filter id="shade" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".0026 .011" numOctaves="5" seed="29"/><feColorMatrix values="0 0 0 0 .24  0 0 0 0 .25  0 0 0 0 .38  2.2 0 0 0 -1.08"/></filter>
  <filter id="waves" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".006 .075" numOctaves="4" seed="7"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 .8  0 0 0 0 .6  3.2 0 0 0 -1.62"/></filter>
  <filter id="dark" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".008 .06" numOctaves="4" seed="17"/><feColorMatrix values="0 0 0 0 .07  0 0 0 0 .12  0 0 0 0 .2  3 0 0 0 -1.45"/></filter>
  <linearGradient id="path"><stop offset="0" stop-color="#ffd694" stop-opacity="0"/><stop offset=".5" stop-color="#ffe3b0"/><stop offset="1" stop-color="#ffd694" stop-opacity="0"/></linearGradient>
  <mask id="glitter"><rect y="640" width="${W}" height="400" fill="#000"/><rect y="640" width="${W}" height="400" filter="url(#waves)"/></mask>
  <filter id="soft"><feGaussianBlur stdDeviation="5"/></filter></defs>
  <rect width="${W}" height="660" fill="url(#sky)"/><rect width="${W}" height="640" filter="url(#shade)" opacity=".75"/><rect width="${W}" height="640" filter="url(#clouds)" opacity=".8"/>
  <circle cx="560" cy="585" r="330" fill="url(#glow)" opacity=".85"/><circle cx="560" cy="592" r="38" fill="#fff6dc"/>
  <rect y="640" width="${W}" height="420" fill="url(#water)"/><rect y="640" width="${W}" height="420" filter="url(#dark)" opacity=".85"/><rect y="640" width="${W}" height="420" filter="url(#waves)" opacity=".34"/>
  <rect x="410" y="642" width="300" height="400" fill="url(#path)" mask="url(#glitter)"/><rect x="470" y="640" width="180" height="70" fill="url(#path)" opacity=".55" filter="url(#soft)"/>
  <path d="M0 1010C180 985 330 1030 520 1004S800 990 ${W} 1012V${H}H0Z" fill="url(#sand)"/><path d="M0 1008C180 983 330 1028 520 1002S800 988 ${W} 1010" fill="none" stroke="#e9c3a2" stroke-width="7" opacity=".5" filter="url(#soft)"/>${film}`);

const lake = () => { const mountains = `${land(520, 210, 41, "url(#m1)", 760)}${land(590, 190, 97, "url(#m2)", 760)}<rect y="560" width="${W}" height="200" fill="url(#mist)"/>${land(680, 120, 23, "url(#m3)", 760)}`;
  const next = chance(77), trees = Array.from({ length: 74 }, (_, i) => { const x = i / 73 * W + (next() - .5) * 16, h = 34 + next() * 58, b = 742 + (next() - .5) * 8; return `<path d="M${x.toFixed(0)} ${(b - h).toFixed(0)}l${(h * .16).toFixed(1)} ${(h * .45).toFixed(1)}l${(-h * .05).toFixed(1)} 0l${(h * .11).toFixed(1)} ${(h * .55).toFixed(1)}h${(-h * .44).toFixed(1)}l${(h * .11).toFixed(1)} ${(-h * .55).toFixed(1)}l${(-h * .05).toFixed(1)} 0Z"/>`; }).join("");
  const shore = `<g fill="#14231f">${trees}<rect y="736" width="${W}" height="24"/></g>`;
  return svg(`<defs>${edge}${grain}
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5d86ac"/><stop offset=".6" stop-color="#b9cbd6"/><stop offset="1" stop-color="#eadfcf"/></linearGradient>
  <linearGradient id="m1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7f93a6"/><stop offset="1" stop-color="#b3c2cb"/></linearGradient>
  <linearGradient id="m2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f6675"/><stop offset="1" stop-color="#8fa3ab"/></linearGradient>
  <linearGradient id="m3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#24383a"/><stop offset="1" stop-color="#3f5654"/></linearGradient>
  <linearGradient id="mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dfe6e8" stop-opacity="0"/><stop offset="1" stop-color="#e6eaea" stop-opacity=".75"/></linearGradient>
  <linearGradient id="deep" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e1f26" stop-opacity=".12"/><stop offset="1" stop-color="#0b1a22" stop-opacity=".86"/></linearGradient>
  <filter id="clouds" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".0035 .009" numOctaves="5" seed="5"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 .98  0 0 0 0 .95  2.4 0 0 0 -1.12"/></filter>
  <filter id="rock" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".014 .03" numOctaves="5" seed="13"/><feColorMatrix values="0 0 0 0 .1  0 0 0 0 .16  0 0 0 0 .2  2.6 0 0 0 -1.3"/></filter>
  <filter id="ripple" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".004 .06" numOctaves="3" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="26" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="1.6 .6"/></filter>
  <clipPath id="rocks"><path d="${ridge(590, 190, 97)}L${W} 740L0 740Z"/></clipPath></defs>
  <g id="above"><rect width="${W}" height="760" fill="url(#sky)"/><rect width="${W}" height="520" filter="url(#clouds)" opacity=".85"/>${mountains}<rect y="400" width="${W}" height="340" filter="url(#rock)" clip-path="url(#rocks)" opacity=".4"/>${shore}</g>
  <g filter="url(#ripple)"><use href="#above" transform="translate(-27 1516) scale(1.06 -1)"/></g><rect y="757" width="${W}" height="443" fill="url(#deep)"/><rect y="752" width="${W}" height="9" fill="#dfe8e6" opacity=".28"/>
  <path d="M0 1130C120 1096 240 1128 360 1150S560 ${H} 600 ${H}H0Z" fill="#141c1c"/>${film}`); };

const forest = () => { const layers = 6;
  const rows = Array.from({ length: layers }, (_, k) => { const next = chance(311 + k * 57), near = k / (layers - 1), base = 560 + near * near * 560, high = 90 + near * 330, step = 16 + near * 52, slope = (next() - .5) * 90;
    let trees = "";
    for (let x = -60; x < W + 60; x += step * (.55 + next() * .75)) { const h = high * (.62 + next() * .5), w = h * (.17 + next() * .05), b = base + slope * (x / W - .5) + (next() - .5) * 14; let left = "", right = "";
      // Branches: ever wider steps down the trunk, never the same twice.
      for (let i = 1; i <= 9; i++) { const y = b - h + h * i / 9, reach = w * Math.pow(i / 9, .9) * (.8 + next() * .4); right += `L${(x + reach).toFixed(1)} ${y.toFixed(1)}L${(x + reach * .5).toFixed(1)} ${(y - h * .012).toFixed(1)}`; left = `L${(x - reach * .5).toFixed(1)} ${(y - h * .012).toFixed(1)}L${(x - reach * (.85 + next() * .3)).toFixed(1)} ${y.toFixed(1)}` + left; }
      trees += `<path d="M${x.toFixed(1)} ${(b - h).toFixed(1)}${right}L${(x + 2).toFixed(1)} ${(b + 60).toFixed(1)}L${(x - 2).toFixed(1)} ${(b + 60).toFixed(1)}${left}Z"/>`; }
    return `<g fill="url(#t${k})">${trees}<rect y="${(k < layers - 1 ? base + 20 : base - high * .2).toFixed(0)}" width="${W}" height="${H}"/></g>${k < layers - 1 ? `<rect y="${(base - high * .5).toFixed(0)}" width="${W}" height="${(high * .5 + 260).toFixed(0)}" fill="url(#fog)" opacity="${(.92 - near * .3).toFixed(2)}"/><rect y="${(base - high * .6).toFixed(0)}" width="${W}" height="${(high * .6 + 170).toFixed(0)}" filter="url(#wisps)" opacity="${(.6 - near * .25).toFixed(2)}"/>` : ""}`; }).join("");
  const tone = [["#c9b98c", "#d8c793"], ["#a3a173", "#c3b683"], ["#74835a", "#a19f70"], ["#48603f", "#7c8657"], ["#29402c", "#4b6140"], ["#0f1c14", "#16261a"]];
  return svg(`<defs>${edge}${grain}
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fb0a4"/><stop offset=".5" stop-color="#e6d3a0"/><stop offset="1" stop-color="#f5dfa6"/></linearGradient>
  <radialGradient id="sun"><stop offset="0" stop-color="#fffbe6"/><stop offset=".25" stop-color="#fff0b8" stop-opacity=".85"/><stop offset="1" stop-color="#ffe08a" stop-opacity="0"/></radialGradient>
  <linearGradient id="fog" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0dfae" stop-opacity="0"/><stop offset=".55" stop-color="#eedcab" stop-opacity=".78"/><stop offset="1" stop-color="#e6d3a2" stop-opacity="0"/></linearGradient>
  ${tone.map(([top, low], k) => `<linearGradient id="t${k}" gradientUnits="userSpaceOnUse" x1="0" y1="${440 + k * 60}" x2="0" y2="${700 + k * 100}"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${low}"/></linearGradient>`).join("")}
  <filter id="wisps" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".003 .013" numOctaves="4" seed="43"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 .94  0 0 0 0 .76  2.6 0 0 0 -1.25"/></filter>
  <linearGradient id="ray" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c0" stop-opacity=".5"/><stop offset="1" stop-color="#fff3c0" stop-opacity="0"/></linearGradient><filter id="soft"><feGaussianBlur stdDeviation="14"/></filter></defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/><circle cx="300" cy="330" r="430" fill="url(#sun)"/>${rows}
  <g filter="url(#soft)" style="mix-blend-mode:screen">${[[0, 90], [150, 70], [290, 110], [450, 60]].map(([x, w]) => `<path d="M${270 + x * .12} 300L${290 + x * .12} 300L${250 + x * 1.5 + w} 1050L${250 + x * 1.5 - w} 1050Z" fill="url(#ray)" opacity=".5"/>`).join("")}</g><circle cx="300" cy="330" r="300" fill="url(#sun)" opacity=".5" style="mix-blend-mode:screen"/>${film}`); };
/** By the id the phone's list gives them (demo-data.ts demoPhone). */
export const demoPhotos: Record<string, string> = { "photo-sea": sea(), "photo-lake": lake(), "photo-forest": forest() };
