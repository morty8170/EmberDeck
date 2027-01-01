// A library as people really have it, for the pictures of the covers (gaming.showcase.ts): upright covers of two shapes, a square one, a wide picture that
// stands in, a program's symbol sharp and tiny, no picture at all, and long names. Everything invented and drawn here.
import { deflateSync } from "node:zlib";
import { gameArt, type DemoBundle } from "./demo-data";

const DAY = 86_400, crcOf = (bytes: Buffer) => { let crc = ~0; for (const byte of bytes) { crc ^= byte; for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); } return ~crc >>> 0; };
const chunk = (type: string, data: Buffer) => { const body = Buffer.concat([Buffer.from(type, "latin1"), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crcOf(body), body.length + 4); return out; };
/** A program's symbol (a rounded tile with a ring) as a real PNG with its ground's colour, as the PC sends it (GameLibrary.cs SymbolArt). */
function symbol(size: number, color: string): string {
  const [r, g, b] = [0, 2, 4].map((at) => parseInt(color.slice(at, at + 2), 16)), rows = Buffer.alloc((size * 4 + 1) * size), middle = (size - 1) / 2, corner = size * .22;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = Math.max(0, Math.abs(x - middle) - middle + corner), dy = Math.max(0, Math.abs(y - middle) - middle + corner), from = Math.hypot(x - middle, y - middle) / size, at = y * (size * 4 + 1) + 1 + x * 4;
    if (Math.hypot(dx, dy) > corner) continue;
    rows.set(from > .2 && from < .31 ? [255, 255, 255, 255] : [Math.min(255, r + 26 - 40 * y / size), Math.min(255, g + 26 - 40 * y / size), Math.min(255, b + 26 - 40 * y / size), 255].map((v) => Math.max(0, Math.round(v))), at);
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(size); head.writeUInt32BE(size, 4); head.set([8, 6, 0, 0, 0], 8);
  return `data:image/png;base64,${Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]).toString("base64")}#?c=${color}`;
}
/** A cover with the game's name on it, as covers have it. */
function cover(title: string, colors: [string, string, string], motif: Parameters<typeof gameArt>[3], width: number, height: number, seed: number): string {
  const address = gameArt(...colors, motif, width, height, seed), cut = address.indexOf(",") + 1, art = address.slice(0, cut).includes("base64") ? Buffer.from(address.slice(cut), "base64").toString("utf8") : decodeURIComponent(address.slice(cut)), words = title.split(" "), lines = words.length > 2 ? [words.slice(0, Math.ceil(words.length / 2)).join(" "), words.slice(Math.ceil(words.length / 2)).join(" ")] : words;
  const type = Math.min(height * .11, width * .82 / Math.max(...lines.map((line) => line.length * .6)));
  return "data:image/svg+xml;base64," + Buffer.from(`${art.slice(0, art.lastIndexOf("</svg>"))}${lines.map((line, i) => `<text x="${width / 2}" y="${height * .1 + type * (i + 1) * 1.02}" text-anchor="middle" font-family="Segoe UI,Arial" font-weight="800" font-size="${type}" fill="#fff">${line.toUpperCase().replace("&", "&amp;")}</text>`).join("")}</svg>`).toString("base64");
}

type Kind = "cover" | "store" | "square" | "wide" | "sharp" | "tiny" | "none";
const list: [title: string, source: string, kind: Kind, colors: [string, string, string], motif: Parameters<typeof gameArt>[3], days: number][] = [
  ["Skyline Drift", "Steam", "cover", ["#1b1f4a", "#ff7a59", "#ffd28a"], "sun", 0], ["Hollow Moths: Of Moss & Magic", "Epic Games", "store", ["#22143f", "#7a4fd0", "#ffe08a"], "moon", 1], ["Lantern Woods", "Steam", "cover", ["#0f2a24", "#3c8a5c", "#f5e08a"], "trees", 2],
  ["Harbor Kit", "Windows", "sharp", ["#a03a28", "", ""], "sun", 3], ["Tidewater", "GOG", "cover", ["#0b2440", "#2f8fbf", "#bfe9ff"], "moon", 6], ["Orchard Valley", "Steam", "square", ["#3a2a10", "#d98a2b", "#ffe7b0"], "grid", 12],
  ["The Unreasonably Long Chronicles of Northwatch", "EA app", "none", ["", "", ""], "sun", 15], ["Star Rally", "Epic Games", "store", ["#1a0f2e", "#d63d8f", "#ffb0d8"], "ring", 21], ["Tower Builder", "Steam", "cover", ["#262626", "#8a8f98", "#ffcf6b"], "towers", 30],
  ["Pocket Rail", "Manuell", "tiny", ["2f7f6a", "", ""], "sun", 41], ["Desert Signal", "Epic Games", "wide", ["#40210f", "#e0a050", "#fff0c0"], "sun", 55], ["Winter Post", "Steam", "cover", ["#142a3d", "#7fb7d9", "#ffffff"], "trees", 70],
  ["Night Circuit", "Steam", "cover", ["#0d0d1f", "#3a53ff", "#9fe7ff"], "ring", 90], ["Copper Isles", "Ubisoft Connect", "cover", ["#2a1414", "#c0603a", "#ffd9a0"], "moon", 120],
];
const size: Record<"cover" | "store" | "square" | "wide", [number, number]> = { cover: [360, 540], store: [360, 480], square: [512, 512], wide: [640, 360] };

/** Puts it in place of the demo's own games. \`bare\`: no game has a cover. */
export function mixedLibrary(bundle: DemoBundle, bare = false): void {
  const now = Math.floor(Date.now() / 1000), games = list.map(([title, source, , , , days], i) => ({ id: `mixed:${i}`, title, source, lastPlayed: now - days * DAY - 3600, manual: false }));
  const covers = Object.fromEntries(list.map(([title, , kind, colors, motif], i) => [`mixed:${i}`, bare ? (i % 3 === 1 ? symbol(256, ["2c5f8a", "7a4a8f", "8a6a2c", "2f7f6a", "a03a28"][i % 5]) : null)
    : kind === "none" ? null : kind === "sharp" ? symbol(256, "a03a28") : kind === "tiny" ? symbol(32, colors[0]) : cover(title, colors, motif, ...size[kind], i + 1)]));
  bundle.library = games as unknown as DemoBundle["library"];
  bundle.covers = covers as unknown as DemoBundle["covers"];
  bundle.heroes = { "mixed:0": Object.values(bundle.heroes)[0] } as unknown as DemoBundle["heroes"];
}
