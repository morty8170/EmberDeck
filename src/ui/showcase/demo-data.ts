// Demonstration data for the public screenshots and clips (scripts/showcase/Update-Showcase.ps1).
// Everything here is invented: no real person, device, network, home, account or copyrighted artwork. Covers and game
// art are generated SVG. Sensor groups carry no hardware brand. The real host never sees these values; the bridge
// shim (shim.ts) shows them instead of the host's own data and answers every action with an outside effect locally.
import type { CaptureItem, CaptureSettings, CaptureState } from "../src/capture/captureTypes";
import type { AgentSpan, AgentState, DiscordRoom, Notification, OpenPlayer, Snapshot, Weather } from "../src/types";
import { demoPhotos } from "./demo-photos";

const svg = (body: string, w = 512, h = 512) =>
  "data:image/svg+xml;base64," + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`).toString("base64");

/** Album cover: an ember sun over dark dunes (own artwork). */
export const albumCover = svg(`
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1530"/><stop offset=".55" stop-color="#7a2f4a"/><stop offset="1" stop-color="#ff8a4c"/></linearGradient>
    <radialGradient id="sun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffe2a8"/><stop offset=".6" stop-color="#ffb05c"/><stop offset="1" stop-color="#ff7a59" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="512" height="512" fill="url(#sky)"/>
  <circle cx="256" cy="300" r="150" fill="url(#sun)"/>
  <path d="M0 360 C120 320 200 380 300 350 S460 320 512 340 V512 H0Z" fill="#3a1a2e"/>
  <path d="M0 420 C140 380 260 440 380 410 S480 400 512 410 V512 H0Z" fill="#1c0f1c"/>
  <g fill="#ffd9a0" opacity=".85"><circle cx="90" cy="90" r="2"/><circle cx="410" cy="70" r="1.6"/><circle cx="330" cy="130" r="1.3"/><circle cx="160" cy="150" r="1.2"/></g>`);

type Motif = "sun" | "ring" | "moon" | "grid" | "trees" | "towers";
/** Game art: a sky gradient, one motif and layered ridges; own artwork, one palette per invented title. */
export function gameArt(a: string, b: string, c: string, motif: Motif, w: number, h: number, seed: number) {
  const ridge = (y: number, amp: number, fill: string, k: number) => {
    let d = `M0 ${y}`;
    for (let x = 0; x <= w; x += 40) d += ` L${x} ${(y + Math.sin((x / w) * Math.PI * (2 + k) + seed) * amp + Math.cos((x / 90) + seed * k) * amp * .35).toFixed(1)}`;
    return `<path d="${d} L${w} ${h} L0 ${h}Z" fill="${fill}"/>`;
  };
  const cx = w * (w > h ? .7 : .5), cy = h * (w > h ? .34 : .3), r = Math.min(w, h) * .17;
  const stars = Array.from({ length: 28 }, (_, i) => `<circle cx="${((i * 97 + seed * 31) % 100) / 100 * w}" cy="${((i * 53 + seed * 17) % 60) / 100 * h}" r="${1 + (i % 3) * .6}" fill="#fff" opacity="${.25 + (i % 4) * .15}"/>`).join("");
  const art: Record<Motif, string> = {
    sun: `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}"/><g stroke="${a}" stroke-width="${r * .09}" opacity=".55">${[0.2, .45, .7].map((k) => `<line x1="${cx - r}" x2="${cx + r}" y1="${cy + r * k}" y2="${cy + r * k}"/>`).join("")}</g>`,
    ring: `${stars}<circle cx="${cx}" cy="${cy}" r="${r * .8}" fill="${c}"/><ellipse cx="${cx}" cy="${cy}" rx="${r * 1.6}" ry="${r * .38}" fill="none" stroke="${c}" stroke-width="${r * .12}" opacity=".8" transform="rotate(-14 ${cx} ${cy})"/>`,
    moon: `${stars}<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}"/><circle cx="${cx + r * .45}" cy="${cy - r * .3}" r="${r * .9}" fill="${a}"/>`,
    grid: `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}" opacity=".85"/><g stroke="${c}" stroke-width="2" opacity=".35">${Array.from({ length: 12 }, (_, i) => `<line x1="${(i / 11) * w}" y1="${h}" x2="${w / 2}" y2="${h * .55}"/>`).join("")}${Array.from({ length: 6 }, (_, i) => `<line x1="0" x2="${w}" y1="${h * (.6 + i * i * .012)}" y2="${h * (.6 + i * i * .012)}"/>`).join("")}</g>`,
    trees: `<circle cx="${cx}" cy="${cy}" r="${r * .7}" fill="${c}" opacity=".9"/>${Array.from({ length: 9 }, (_, i) => { const x = (i + .5) / 9 * w, s = h * (.18 + ((i * 37 + seed) % 5) * .03); return `<path d="M${x} ${h * .78 - s} L${x - s * .35} ${h * .8} L${x + s * .35} ${h * .8}Z" fill="#00000066"/>`; }).join("")}`,
    towers: `<circle cx="${cx}" cy="${cy}" r="${r * .75}" fill="${c}"/>${Array.from({ length: 7 }, (_, i) => { const bw = w / 9, x = i * w / 7 + bw * .2, th = h * (.2 + ((i * 29 + seed) % 6) * .05); return `<rect x="${x}" y="${h * .82 - th}" width="${bw}" height="${th}" fill="#00000055"/>`; }).join("")}`,
  };
  return svg(`
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#g)"/>${art[motif]}
    ${ridge(h * .64, h * .07, "#00000030", 1)}${ridge(h * .74, h * .06, "#00000055", 2)}${ridge(h * .86, h * .045, "#00000088", 3)}`, w, h);
}
export const games = ([
  { id: "demo-skyline", title: "Skyline Drift", colors: ["#1b1f4a", "#ff7a59", "#ffd28a"], motif: "sun" },
  { id: "demo-lantern", title: "Lantern Woods", colors: ["#0f2a24", "#3c8a5c", "#f5e08a"], motif: "trees" },
  { id: "demo-tide", title: "Tidewater", colors: ["#0b2440", "#2f8fbf", "#bfe9ff"], motif: "moon" },
  { id: "demo-orchard", title: "Orchard Valley", colors: ["#3a2a10", "#d98a2b", "#ffe7b0"], motif: "grid" },
  { id: "demo-rally", title: "Star Rally", colors: ["#1a0f2e", "#d63d8f", "#ffb0d8"], motif: "ring" },
  { id: "demo-tower", title: "Tower Builder", colors: ["#262626", "#8a8f98", "#ffcf6b"], motif: "towers" },
] as const).map((g, i) => ({ ...g, hero: gameArt(g.colors[0], g.colors[1], g.colors[2], g.motif, 1600, 700, i + 1), cover: gameArt(g.colors[0], g.colors[1], g.colors[2], g.motif, 600, 900, i + 1) }));

const now = () => Date.now();
/** Icons of invented programs (own drawings): a rounded tile with one plain sign. */
const appIcon = (color: string, sign: string) => svg(`<rect width="64" height="64" rx="16" fill="${color}"/><g fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${sign}</g>`, 64, 64);
export const appIcons = {
  game: gameArt("#1b1f4a", "#ff7a59", "#ffd28a", "sun", 512, 512, 1),
  chat: appIcon("#5b6ee8", '<path d="M16 20h32v20H32l-9 8v-8h-7z"/>'),
  player: appIcon("#1f9d6b", '<path d="M26 44V20l20-4v24"/><circle cx="21" cy="44" r="5"/><circle cx="41" cy="40" r="5"/>'),
  browser: appIcon("#2f7fd1", '<circle cx="32" cy="32" r="16"/><path d="M16 32h32M32 16c9 10 9 22 0 32c-9-10-9-22 0-32"/>'),
  launcher: appIcon("#4a5568", '<path d="M20 44c0-12 6-22 14-26c6 6 8 16 4 24l-8 2z"/><circle cx="33" cy="30" r="3"/>'),
};
/** The programs of the demo PC, for the shelf of the shortcut editor: invented names and drawings. `open`: a window is open now. */
export const demoPrograms = [
  { id: "browser", de: "Browser", en: "Browser", icon: appIcons.browser, open: true }, { id: "player", de: "Musik", en: "Music", icon: appIcons.player, open: true }, { id: "chat", de: "Chat", en: "Chat", icon: appIcons.chat, open: true },
  { id: "mail", de: "Mail", en: "Mail", icon: appIcon("#c2562f", '<path d="M14 20h36v24H14z"/><path d="M14 21l18 14l18-14"/>') }, { id: "photos", de: "Fotos", en: "Photos", icon: appIcon("#7a4fc4", '<rect x="15" y="16" width="34" height="32" rx="4"/><path d="M15 42l11-12l9 9l5-5l9 9"/><circle cx="39" cy="26" r="2"/>') },
  { id: "calendar", de: "Kalender", en: "Calendar", icon: appIcon("#c43d52", '<rect x="15" y="18" width="34" height="30" rx="4"/><path d="M15 28h34M24 13v9M40 13v9"/>') }, { id: "notes", de: "Notizen", en: "Notes", icon: appIcon("#b58a1f", '<path d="M18 14h20l10 10v26H18z"/><path d="M26 30h14M26 39h14"/>') },
  { id: "editor", de: "Editor", en: "Editor", icon: appIcon("#2b6cb0", '<path d="M24 22L14 32l10 10M40 22l10 10l-10 10"/>') }, { id: "sketch", de: "Zeichnen", en: "Sketch", icon: appIcon("#0f8a8a", '<path d="M16 48l4-13l21-21l9 9l-21 21z"/>') },
  { id: "sheets", de: "Tabellen", en: "Sheets", icon: appIcon("#2f8a4e", '<rect x="15" y="16" width="34" height="32" rx="3"/><path d="M15 27h34M15 37h34M27 16v32"/>') }, { id: "video", de: "Videoschnitt", en: "Video Editor", icon: appIcon("#8a3fa0", '<rect x="14" y="19" width="26" height="26" rx="4"/><path d="M40 29l11-6v18l-11-6"/>') },
  { id: "recorder", de: "Aufnahmestudio", en: "Recording Studio", icon: appIcon("#a83232", '<rect x="26" y="13" width="12" height="22" rx="6"/><path d="M19 30c0 17 26 17 26 0M32 43v8"/>') }, { id: "library", de: "Spielesammlung", en: "Game Library", icon: appIcons.launcher },
] as { id: string; de: string; en: string; icon: string; open?: boolean }[];
/** Faces of the demo's people in Discord (own drawings, 48 × 48); who has none here shows a letter, as in Discord. */
const face = (drawing: string) => svg(drawing, 48, 48);
export const demoFaces: Record<string, string> = {
  Demo: face('<rect width="48" height="48" fill="#5b2f4f"/><circle cx="31" cy="21" r="8.5" fill="#ffc27a"/><path d="M0 31c10-7 18-5 26-1s14 4 22-1v19H0z" fill="#94454a"/><path d="M0 39c12-5 24-3 48 1v8H0z" fill="#3b2037"/>'),
  Alex: face('<rect width="48" height="48" fill="#2f6a70"/><path d="M10 11l9.5 7h9L38 11l1 17c0 7-8 13-15 14-7-1-15-7-15-14z" fill="#ea8440"/><path d="M9.2 27C15 27 20 31 24 42 28 31 33 27 38.8 27c.6 8-7.8 14-14.8 15-7-1-15.4-7-14.8-15z" fill="#fff3e4"/><circle cx="17.5" cy="26" r="1.9" fill="#2a1c1c"/><circle cx="30.5" cy="26" r="1.9" fill="#2a1c1c"/><circle cx="24" cy="39.5" r="2.4" fill="#2a1c1c"/>'),
  Robin: face('<rect width="48" height="48" fill="#bfd6c6"/><path d="M10 31c0-10 7-17 15-17 7 0 11 4.5 11 9l6 2.5-6 2.5c0 9-6 14-14 14-7 0-12-4-12-11z" fill="#6d5b4d"/><path d="M26 19.5c6 0 10 2 10 7C36 35 30 41 22.5 41c5.5-5 3-13 3.5-21.5z" fill="#dc5c30"/><circle cx="29.5" cy="20.5" r="1.9" fill="#1d1613"/><path d="M4 27l9 3-2 6z" fill="#574739"/>'),
  Kim: face('<rect width="48" height="48" fill="#202c5a"/><path d="M30 9a15.5 15.5 0 1 0 9.5 23A13.5 13.5 0 0 1 30 9z" fill="#ffe2a0"/><circle cx="37" cy="14" r="1.6" fill="#fff"/><circle cx="41" cy="24" r="1.2" fill="#fff"/>'),
  Noa: face('<rect width="48" height="48" fill="#f3b9a3"/><path d="M20 37V16a4.5 4.5 0 0 1 9 0v21z" fill="#3e7f59"/><path d="M20 30h-3a5 5 0 0 1-5-5v-3a2 2 0 0 1 4 0v3a1.5 1.5 0 0 0 1.5 1.5H20zM29 27h2.5A1.5 1.5 0 0 0 33 25.5V21a2 2 0 0 1 4 0v5a5 5 0 0 1-5 5h-3z" fill="#3e7f59"/><path d="M15 35h19l-2.5 11h-14z" fill="#b1523c"/>'),
  Jules: face('<rect width="48" height="48" fill="#84cad0"/><path d="M2 36l15-22 9 13 5-7 15 16z" fill="#2f6170"/><rect y="35" width="48" height="13" fill="#3f8a94"/><path d="M8 40h12M24 43h14" stroke="#a7dde1" stroke-width="1.6"/>'),
  Bea: face('<rect width="48" height="48" fill="#7fb3d9"/><ellipse cx="19" cy="17" rx="7" ry="9" fill="#eef6fb" transform="rotate(-24 19 17)"/><ellipse cx="30" cy="17" rx="7" ry="9" fill="#eef6fb" transform="rotate(24 30 17)"/><ellipse cx="24" cy="30" rx="14" ry="10.5" fill="#f7c843"/><path d="M19 20.5c-2 6-2 13 0 19h4.5V19.6zM28.5 20v20.3c2-.4 3.6-1 5-1.9 1.3-5 1.3-11 0-16.2z" fill="#2c2420"/>'),
};
/** The server of the demo's call, with a logo drawn here. */
export const demoServer = { id: "3001", name: "Skyline Crew", icon: face('<rect width="48" height="48" fill="#3a2a5e"/><circle cx="33" cy="17" r="7" fill="#ffb87f"/><path d="M4 48V27h8v-7h8v13h6V22h9v11h9v15z" fill="#171226"/><path d="M8 31h2M15 25h2M15 30h2M29 27h2M29 32h2M38 37h2" stroke="#ffd59a" stroke-width="2"/>') };
type DemoSession = NonNullable<Snapshot["audio"]>["sessions"][number];
/** A PC with a headset program: outputs of its own for games, calls and music, every program with sessions on several of them.
 * `playing`: a game, a call and music; else the same programs, silent. The mixer shows three of them, or none. */
export function headsetSound(playing: boolean, de: boolean): NonNullable<Snapshot["audio"]> {
  const own = "Demo Virtual Audio", name = (part: string) => `Demo Headset - ${part} (${own})`;
  const out = (id: string, part: string, volume: number, more: object = {}) => ({ id, name: name(part), flow: "Render" as const, volume, mute: false, active: false, ...more });
  const heard = playing ? { playing: true, heard: "now" as const, lead: true } : {};
  let pid = 200;
  const on = (devices: string[], app: Pick<DemoSession, "name" | "title" | "icon" | "volume">, main?: string, more: object = {}): DemoSession[] =>
    devices.map((deviceId) => ({ id: `${app.name}-${deviceId}`, deviceId, pid: pid++, mute: false, playing: false, ...app, ...(deviceId === main ? { ...heard, ...more } : {}) }));
  return { levels: true,
    devices: [out("hs-game", "Gaming", .7, { active: true }), out("hs-chat", "Chat", .55, { communications: true }), out("hs-media", de ? "Medien" : "Media", .4),
      { id: "hs-real", name: de ? "Kopfhörer (Demo Funk-Headset)" : "Headphones (Demo Wireless Headset)", flow: "Render", volume: 1, mute: false, active: false },
      { id: "hs-mic", name: name(de ? "Mikrofon" : "Microphone"), flow: "Capture", volume: .8, mute: false, active: true }],
    sessions: [...on(playing ? ["hs-game"] : [], { name: "skyline-drift", title: "Skyline Drift", icon: appIcons.game, volume: .65 }, "hs-game", { game: true }),
      ...on(["hs-game", "hs-media", "hs-real"], { name: "demo-launcher", title: "Demo Launcher", icon: appIcons.launcher, volume: 1 }),
      ...on(["hs-game", "hs-chat", "hs-real"], { name: "demo-chat", title: "Demo Chat", icon: appIcons.chat, volume: .8 }, "hs-chat", { mic: true }),
      ...on(["hs-game", "hs-media"], { name: "demo-browser", title: "Demo Browser", icon: appIcons.browser, volume: .6 }),
      ...on(["hs-game", "hs-media"], { name: "demo-player", title: "Demo Player", icon: appIcons.player, volume: .5 }, "hs-media"),
      ...["hs-game", "hs-chat", "hs-media", "hs-real"].map((deviceId): DemoSession => ({ id: `system-${deviceId}`, deviceId, name: "Systemklänge", pid: 0, volume: 1, mute: false, playing: false, system: true }))] };
}
/** The sound of a game evening, for the public pictures: the game, a call and music, each once, with names every mixer has room for. */
export const eveningSound = (de = false): NonNullable<Snapshot["audio"]> => {
  const app = (id: string, title: string, icon: string, volume: number, more: Partial<DemoSession> = {}): DemoSession =>
    ({ id: `evening-${id}`, deviceId: "demo-speakers", name: id, title, icon, pid: 300 + id.length, volume, mute: false, playing: true, heard: "now", ...more });
  return { levels: true,
    devices: [{ id: "demo-speakers", name: de ? "Lautsprecher" : "Speakers", flow: "Render", volume: .62, mute: false, active: true },
      { id: "demo-headset", name: "Headset", flow: "Render", volume: .48, mute: false, active: false }, { id: "demo-mic", name: de ? "Mikrofon" : "Microphone", flow: "Capture", volume: .8, mute: false, active: true }],
    sessions: [app("skyline-drift", "Skyline Drift", appIcons.game, .65, { game: true }), app("demo-chat", "Chat", appIcons.chat, .8, { mic: true }), app("demo-player", de ? "Musik" : "Music", appIcons.player, .45)] };
};
const agent = (name: string, plan: string, sessions: AgentState["sessions"], used: [number, number]): AgentState => ({
  status: name === "Codex" ? "Verbunden" : "Lokale Hooks eingerichtet",
  connection: { setup: "ready", version: name === "Codex" ? "0.177.4" : "2.1.38", canInstall: true, problem: null, login: null },
  installed: true,
  observationEnabled: true,
  statusLineEnabled: true,
  auth: { loggedIn: true, authMethod: "subscription" },
  account: { type: name === "Codex" ? "chatgpt" : "subscription", planType: plan },
  limits: { rateLimits: {
    primary: { usedPercent: used[0], windowDurationMins: 300, resetsAt: Math.floor(now() / 1000) + 2 * 3600 + 14 * 60 },
    secondary: { usedPercent: used[1], windowDurationMins: 10080, resetsAt: Math.floor(now() / 1000) + 3 * 86400 },
  } },
  limitsAt: new Date().toISOString(),
  sessions,
});

/** The demo agents' last two hours ("agents.activity"), in minutes ago: from, to (null: still running), how it ended. The last
 *  Codex task and the Claude session are those of the lists above. */
export const demoActivity: { agent: "codex" | "claude"; state: AgentSpan["state"]; from: number; to: number | null; end?: AgentSpan["end"]; session: string }[] = [
  { agent: "codex", state: "working", from: 112, to: 96, end: "done", session: "demo-codex-0" },
  { agent: "claude", state: "working", from: 104, to: 91, session: "demo-claude-0" },
  { agent: "claude", state: "waiting", from: 91, to: 84, session: "demo-claude-0" },
  { agent: "claude", state: "working", from: 84, to: 70, end: "failed", session: "demo-claude-0" },
  { agent: "codex", state: "working", from: 63, to: 55, end: "stopped", session: "demo-codex-0" },
  { agent: "claude", state: "working", from: 42, to: 27, session: "demo-claude-1" },
  { agent: "claude", state: "waiting", from: 27, to: 24, session: "demo-claude-1" },
  { agent: "claude", state: "working", from: 24, to: 6, end: "done", session: "demo-claude-1" },
  { agent: "codex", state: "working", from: 9, to: null, session: "demo-codex-1" },
];

/** Base values; the shim adds a small, smooth variation so graphs and numbers move like on a real PC. */
export const sensorBase = [
  { id: "windows/cpu/load", name: "CPU gesamt", group: "CPU", kind: "Load", unit: "%", value: 23, wobble: 9 },
  { id: "/gpu-demo/0/load/0", name: "GPU Core", group: "NVIDIA GeForce RTX 4070", kind: "Load", unit: "%", value: 38, wobble: 12 },
  { id: "/gpu-demo/0/load/3", name: "GPU Memory", group: "NVIDIA GeForce RTX 4070", kind: "Load", unit: "%", value: 46, wobble: 2 },
  // Temperatures carry the host's lowest and highest value since start ("Min/Max-Temperatur zeigen").
  { id: "/gpu-demo/0/temperature/0", name: "GPU Core", group: "NVIDIA GeForce RTX 4070", kind: "Temperature", unit: "°C", value: 54, wobble: 3, min: 41, max: 72 },
  { id: "windows/ram/load", name: "RAM belegt", group: "RAM", kind: "Load", unit: "%", value: 47, wobble: 2 },
  { id: "windows/ram/used", name: "RAM belegt", group: "RAM", kind: "Data", unit: "GB", value: 15.1, wobble: .3 },
  { id: "windows/ram/total", name: "RAM gesamt", group: "RAM", kind: "Data", unit: "GB", value: 32, wobble: 0 },
  { id: "/intelcpu/0/temperature/16", name: "CPU Package", group: "Intel Core i7-14700K", kind: "Temperature", unit: "°C", value: 51, wobble: 4, min: 34, max: 83 },
  // The hardware detail views (0.34): per-core load and clock and the package power; the graphics card's memory, clocks,
  // power, fan and hot spot; a drive's temperature.
  // Named like the sensor service on this processor: 8 performance cores with two threads ("CPU Core #1 Thread #1"), 12
  // efficient cores with one ("CPU Core #9"), so 20 cores and 28 threads.
  ...[31, 12, 18, 7, 44, 21, 12, 4, 27, 10, 9, 3, 36, 14, 15, 6].map((value, i) => ({ id: `/intelcpu/0/load/${i + 2}`, name: `CPU Core #${Math.floor(i / 2) + 1} Thread #${(i % 2) + 1}`, group: "Intel Core i7-14700K", kind: "Load", unit: "%", value, wobble: 10 })),
  ...[22, 9, 17, 5, 26, 11, 8, 14, 19, 6, 12, 24].map((value, i) => ({ id: `/intelcpu/0/load/${i + 18}`, name: `CPU Core #${i + 9}`, group: "Intel Core i7-14700K", kind: "Load", unit: "%", value, wobble: 8 })),
  ...[5400, 4300, 5300, 4200, 5200, 4100, 5500, 4200, 4100, 4000, 4200, 3900, 4100, 4000, 4200, 3900, 4100, 4000, 4200, 3900]
    .map((value, i) => ({ id: `/intelcpu/0/clock/${i + 1}`, name: `Core #${i + 1}`, group: "Intel Core i7-14700K", kind: "Clock", unit: "MHz", value, wobble: 120 })),
  { id: "/intelcpu/0/power/0", name: "CPU Package", group: "Intel Core i7-14700K", kind: "Power", unit: "W", value: 64, wobble: 14 },
  { id: "/gpu-demo/0/smalldata/1", name: "GPU Memory Used", group: "NVIDIA GeForce RTX 4070", kind: "SmallData", unit: "MB", value: 5120, wobble: 60 },
  { id: "/gpu-demo/0/smalldata/2", name: "GPU Memory Total", group: "NVIDIA GeForce RTX 4070", kind: "SmallData", unit: "MB", value: 12282, wobble: 0 },
  { id: "/gpu-demo/0/load/vram", name: "VRAM belegt", group: "NVIDIA GeForce RTX 4070", kind: "Load", unit: "%", value: 42, wobble: 1 },
  { id: "/gpu-demo/0/vram/used", name: "VRAM belegt", group: "NVIDIA GeForce RTX 4070", kind: "Data", unit: "GB", value: 5, wobble: .1 },
  { id: "/gpu-demo/0/vram/total", name: "VRAM gesamt", group: "NVIDIA GeForce RTX 4070", kind: "Data", unit: "GB", value: 12, wobble: 0 },
  { id: "/gpu-demo/0/clock/0", name: "GPU Core", group: "NVIDIA GeForce RTX 4070", kind: "Clock", unit: "MHz", value: 2475, wobble: 60 },
  { id: "/gpu-demo/0/clock/1", name: "GPU Memory", group: "NVIDIA GeForce RTX 4070", kind: "Clock", unit: "MHz", value: 10501, wobble: 0 },
  { id: "/gpu-demo/0/power/0", name: "GPU Package", group: "NVIDIA GeForce RTX 4070", kind: "Power", unit: "W", value: 118, wobble: 25 },
  { id: "/gpu-demo/0/fan/1", name: "GPU Fan 1", group: "NVIDIA GeForce RTX 4070", kind: "Fan", unit: "RPM", value: 1180, wobble: 60 },
  { id: "/gpu-demo/0/temperature/2", name: "GPU Hot Spot", group: "NVIDIA GeForce RTX 4070", kind: "Temperature", unit: "°C", value: 66, wobble: 3, min: 49, max: 84 },
  { id: "/nvme/0/temperature/0", name: "Composite Temperature", group: "NVMe SSD 2 TB", kind: "Temperature", unit: "°C", value: 43, wobble: 1, min: 36, max: 52 },
];
/** Values while the demo game runs (Gaming view). */
export const sensorGaming: Record<string, number> = {
  "windows/cpu/load": 41, "/intelcpu/0/load/2": 72, "/gpu-demo/0/load/0": 97, "/gpu-demo/0/load/3": 71, "/gpu-demo/0/smalldata/1": 8700, "/gpu-demo/0/load/vram": 71, "/gpu-demo/0/vram/used": 8.5, "/gpu-demo/0/temperature/0": 68,
  "windows/ram/load": 58, "windows/ram/used": 18.6, "/intelcpu/0/temperature/16": 64,
};

/** What came from the demo's phone: two notifications and three photos (drawn, demo-photos.ts). The shim hands a picture to the
 * page by its id, in place of the host. */
export const demoPhone = (de = false): Required<Pick<Snapshot, "phone" | "files">> => {
  const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  return {
    phone: { way: "ready", locked: false, count: 2, items: [
      { id: "phone:1", app: "Chat", kind: "message", title: de ? "Familie" : "Family", text: de ? "Essen um sieben?" : "Dinner at seven?", at: at(0), read: false, alert: 0 },
      { id: "phone:2", app: de ? "Paketdienst" : "Parcel service", kind: "other", title: de ? "Paketdienst" : "Parcel service", text: de ? "Dein Paket kommt heute" : "Your parcel arrives today", at: at(12), read: false, alert: 0 },
    ] },
    files: { way: "ready", folder: "fine", running: [], count: 3, photos: 3, videos: 0, more: false,
      list: ["photo-sea", "photo-lake", "photo-forest"].map((id, i) => ({ id, name: `IMG_20${41 - i}.jpg`, kind: "photo" as const, size: 2_400_000, at: at(i + 3), picture: true })) },
  };
};
/** HDR of the demo's screens: two that can, one of them on, and EmberDeck's own, which cannot (nothing is ever switched). */
export const demoHdr = (): NonNullable<Snapshot["hdr"]> => [
  { id: "demo-1", state: "on", place: "left", number: 1, main: true }, { id: "demo-2", state: "unsupported", place: "middle", number: 2, deck: true }, { id: "demo-3", state: "off", place: "right", number: 3 },
];

export function demoSnapshot(gaming = false): Snapshot {
  const game = games[0];
  return {
    time: new Date().toISOString(),
    sensors: sensorBase.map(({ wobble: _w, ...s }) => ({ ...s, value: gaming && sensorGaming[s.id] != null ? sensorGaming[s.id] : s.value })),
    cpuTemperatureIssue: null,
    // Invented but plausible PC: the hardware widget shows model names (hardwareNames.ts).
    hardwareNames: { cpu: "Intel(R) Core(TM) i7-14700K", memory: "DDR5-6000" },
    game: gaming ? { id: game.id, title: game.title, source: "Demo", process: "skyline-drift", artwork: game.hero } : undefined,
    fps: gaming ? { value: 144, low1: 118, low01: 97, frameTime: 6.9, frames: Array.from({ length: 60 }, (_, i) => 6.9 + Math.sin(i / 3) * .6 + (i % 17 === 0 ? 2.4 : 0)), status: null, source: "service", needsPermission: false } : undefined,
    audio: {
      levels: true,
      devices: [
        { id: "demo-speakers", name: "Speakers", flow: "Render", volume: .62, mute: false, active: true },
        { id: "demo-headset", name: "Headset", flow: "Render", volume: .48, mute: false, active: false },
        { id: "demo-mic", name: "Microphone", flow: "Capture", volume: .8, mute: false, active: true },
      ],
      sessions: [
        { id: "demo-s1", deviceId: "demo-speakers", name: "Demo-Player", title: "Demo-Player", icon: appIcons.player, pid: 101, volume: .8, mute: false, playing: true, heard: "now" },
        { id: "demo-s2", deviceId: "demo-speakers", name: "skyline-drift", title: "Skyline Drift", icon: appIcons.game, pid: 102, volume: .65, mute: false, playing: true, heard: "now", game: gaming },
        { id: "demo-s3", deviceId: "demo-speakers", name: "demo-browser", title: "Browser", icon: appIcons.browser, pid: 103, volume: .4, mute: true, playing: true, heard: "recent" },
        { id: "demo-s4", deviceId: "demo-speakers", name: "Systemklänge", pid: 0, volume: .3, mute: false, system: true },
      ],
    },
    media: {
      available: true, source: "Demo-Player", title: "Slow Ember", artist: "Demo Ensemble", album: "Afterglow Sessions",
      cover: albumCover, playing: true, position: 96, positionAt: now(), duration: 238,
      controls: { play: true, next: true, previous: true, seek: true, shuffle: true, repeat: true }, shuffle: false, repeat: "None", mixer: "demo-player",
    },
    mediaLast: { title: "Slow Ember", artist: "Demo Ensemble", album: "Afterglow Sessions", cover: albumCover, source: "Demo-Player", app: null, appName: "Demo-Player" },
    discord: {
      ready: true,
      user: { id: "1001", username: "demo", global_name: "Demo", avatarData: demoFaces.Demo },
      voice: { id: "2001", name: "Game night", guild_id: "3001", guild: demoServer, since: new Date(Date.now() - 2_538_000).toISOString(), voice_states: ["Demo", "Alex", "Robin", "Sam"].map((n, i) => ({ nick: n, user: { id: String(1001 + i), username: n.toLowerCase(), global_name: n, avatarData: demoFaces[n] }, voice_state: { self_mute: i === 3, self_deaf: false } })) },
      audio: { mute: false, deaf: false, input: { volume: 80 }, output: { volume: 100 } },
    },
    discordSpeaking: ["1002"],
    oledActive: false,
    monitors: [
      { id: "\\\\.\\DISPLAY1", deviceName: "\\\\.\\DISPLAY1", number: 1, primary: true, x: 0, y: 0, width: 2560, height: 1440, scale: 1.25 },
      { id: "\\\\.\\DISPLAY2", deviceName: "\\\\.\\DISPLAY2", number: 2, primary: false, x: 2560, y: 0, width: 1280, height: 720, scale: 1 },
    ],
    dashboardDeviceName: "\\\\.\\DISPLAY2", deckMonitor: "\\\\.\\DISPLAY2",
    ...demoPhone(),
    hdr: demoHdr(),
    haStatus: "Verbunden",
    haControls: [
      // Dimmable (65 %): on a phone its tile is dragged up and down for the brightness (widgets/HomeDirect.tsx).
      { id: "light.desk", domain: "light", state: "on", name: "Floor lamp", attributes: { brightness: 166, supported_color_modes: ["brightness"] } },
      { id: "light.ceiling", domain: "light", state: "off", name: "Ceiling light" },
      { id: "switch.fan", domain: "switch", state: "on", name: "Fan" },
      { id: "scene.evening", domain: "scene", state: "2026-12-08T18:00:00Z", name: "Evening" },
      { id: "calendar.demo", domain: "calendar", state: "off", name: "Demo calendar" },
    ],
    network: { connected: true, name: "Ethernet", wireless: false, linkMbps: 1000, downBytes: 3_150_000, upBytes: 240_000, pingRouter: 1, pingInternet: 14, lossPercent: 0 },
    codex: agent("Codex", "plus", [
      { id: "demo-codex-1", owned: true, status: "running", title: "Draft the release notes", cwd: "C:\\Projects\\demo-app", model: "demo-model", step: "fileChange", startedAt: new Date(now() - 9 * 60_000).toISOString(), updatedAt: new Date().toISOString(),
        output: "I am summing up the changes since the last version.\n\nNext I will check the links in the changelog.", plan: [{ step: "Collect changes", status: "completed" }, { step: "Write notes", status: "inProgress" }, { step: "Check links", status: "pending" }] },
    ], [34, 12]),
    claude: agent("Claude Code", "pro", [
      { id: "demo-claude-1", owned: false, status: "completed", title: "Add tests for the parser", cwd: "C:\\Projects\\demo-app", startedAt: new Date(now() - 42 * 60_000).toISOString(), updatedAt: new Date(now() - 6 * 60_000).toISOString(),
        output: "Twelve new tests, all passing.", context: { usedPercent: 38, size: 200000, updatedAt: new Date().toISOString() } },
    ], [21, 8]),
    agentActivity: 1,
    activity: { foreground: "explorer", idleSeconds: 4, processes: [] },
    resources: { workingSetMB: 186, cpuSeconds: 14 },
  };
}

export const demoNotifications = (): Notification[] => [
  { id: "demo-n1", source: "Claude Code", title: "Claude-Antwort beendet", message: "Add tests for the parser", priority: "normal", time: new Date(now() - 6 * 60_000).toISOString(), read: false },
  { id: "demo-n2", source: "Home Assistant", title: "Washing machine done", message: "Programme finished", priority: "normal", time: new Date(now() - 24 * 60_000).toISOString(), read: false },
  { id: "demo-n3", source: "Hardware", title: "GPU temperature back to normal", message: "Below 80 °C", priority: "normal", time: new Date(now() - 63 * 60_000).toISOString(), read: true },
];

/** Five days, as the host asks for them (WeatherService.cs). */
export function demoWeather(): Weather {
  const start = new Date(); start.setMinutes(0, 0, 0);
  const hours = Array.from({ length: 96 }, (_, i) => new Date(start.getTime() + i * 3600_000));
  const days = Array.from({ length: 5 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d.toISOString().slice(0, 10); });
  const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  return {
    provider: "Open-Meteo", attribution: "Demo data", updatedAt: new Date().toISOString(),
    data: {
      current: { time: local(start), temperature_2m: 6.4, weather_code: 2, is_day: 1, apparent_temperature: 3.1 },
      hourly: { time: hours.map(local), temperature_2m: hours.map((_, i) => +(6 + Math.sin((i - 6) / 24 * Math.PI * 2) * 3.5).toFixed(1)), weather_code: hours.map((_, i) => [2, 2, 3, 3, 61, 3, 2, 1][i % 8]),
        precipitation_probability: hours.map((_, i) => [0, 5, 15, 35, 70, 25, 5, 0][i % 8]) },
      daily: { time: days, weather_code: [2, 3, 61, 1, 0], temperature_2m_max: [9, 8, 7, 10, 11], temperature_2m_min: [3, 2, 4, 1, 0], precipitation_probability_max: [70, 40, 85, 5, 0],
        // The clock's day arc (0.34): invented winter times at the demo place, a day of about eight hours.
        sunrise: days.map((d) => `${d}T08:12`), sunset: days.map((d) => `${d}T16:04`), daylight_duration: days.map(() => 28_320) },
      current_units: { temperature_2m: "°C" },
      utc_offset_seconds: -new Date().getTimezoneOffset() * 60,
    },
  };
}

export const demoLibrary = () => games.map((g, i) => ({ id: g.id, title: g.title, source: "Demo", lastPlayed: Math.floor(now() / 1000) - i * 86400 * (i + 1) }));
export const demoCalendar = () => {
  const at = (days: number, h: number, m = 0) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const soon = new Date(Math.ceil((now() + 40 * 60_000) / 900_000) * 900_000); // next quarter hour, 40+ minutes away
  return [
    { calendar: "Demo calendar", title: "Team call", start: soon.toISOString(), end: new Date(soon.getTime() + 30 * 60_000).toISOString(), allDay: false },
    { calendar: "Demo calendar", title: "Workout", start: at(1, 19), end: at(1, 20, 30), allDay: false },
    { calendar: "Demo calendar", title: "Pick up parcel", start: at(2, 0), end: at(3, 0), allDay: true },
  ];
};
export const demoWindows = () => [
  { id: "w1", title: "Project plan – Editor", process: "editor", minimized: false, icon: null },
  { id: "w2", title: "Dokumentation – Browser", process: "browser", minimized: false, icon: null },
  { id: "w3", title: "Explorer", process: "explorer", minimized: true, icon: null },
];

/** Security & compatibility as on a PC with Smart App Control on: the CPU sensor service is proven blocked (the service
 *  manager logged it), everything else may start. Times are set by the shim relative to the start of the capture. */
export const demoSecurity = () => ({
  checkedAt: "",
  windows: { build: 26100, revision: 8200, version: "24H2" },
  smartAppControl: { state: "on", source: "defender", reenable: "direct" },
  smartScreen: "on",
  signature: { state: "notSigned", publisher: null },
  components: [
    { id: "restart", state: "ok", evidence: "probe", cause: null, lastBlocked: null, detail: null },
    { id: "cpuSensor", state: "blocked", evidence: "service", cause: "smartAppControl", lastBlocked: "", detail: null },
    { id: "uninstaller", state: "ok", evidence: "probe", cause: null, lastBlocked: null, detail: null },
  ],
  summary: "blocked",
  reenableHint: false,
});

/** Newer widgets: drives, batteries, power plans, pictures, news, prices, a repository and friends (all invented). */
export function demoFeatures() {
  const t = now();
  const avatar = (letter: string, a: string, b: string) => svg(`<defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="96" height="96" fill="url(#a)"/><text x="48" y="62" font-family="Segoe UI, sans-serif" font-size="42" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text>`, 96, 96);
  const series = (start: number, drift: number, n = 60, seed = 1) => Array.from({ length: n }, (_, i) => Math.round((start * (1 + drift * i / n + Math.sin(i / 4 + seed) * .012 + Math.sin(i / 11 + seed * 2) * .02)) * 100) / 100);
  const pictures = games.map((g, i) => ({ url: g.hero, name: ["Harbour at dusk", "Forest path", "Night lake", "Autumn field", "Evening sky", "Old town"][i], date: t - i * 86_400_000 * 9 }));
  return {
    storage: { at: t, error: null, drives: [
      { letter: "C:", label: "System", format: "NTFS", total: 1_000_204_886_016, free: 318_000_000_000, media: "nvme", model: "Demo NVMe 1TB", bus: "nvme", health: "healthy", temperature: 41, life: 97, read: 14_200_000, write: 2_900_000, ready: true },
      { letter: "D:", label: "Games", format: "NTFS", total: 2_000_398_934_016, free: 164_000_000_000, media: "ssd", model: "Demo SSD 2TB", bus: "sata", health: "healthy", temperature: 36, life: 91, read: 0, write: 120_000, ready: true },
      { letter: "E:", label: "Archive", format: "NTFS", total: 4_000_787_030_016, free: 2_610_000_000_000, media: "hdd", model: "Demo HDD 4TB", bus: "sata", health: "healthy", temperature: 33, life: null, read: 0, write: 0, ready: true },
    ] },
    batteries: { at: t, error: null, unsupported: [{ name: "Demo 2.4 GHz receiver", reason: "Herstellereigenes Protokoll, Akkustand nicht lesbar." }], devices: [
      { id: "demo-mouse", name: "Demo Wireless Mouse", type: "mouse", connection: "receiver", level: 78, charging: false, connected: true, source: "Logitech HID++" },
      { id: "demo-keyboard", name: "Demo Keyboard", type: "keyboard", connection: "bluetooth", level: 54, charging: null, connected: true, source: "Bluetooth" },
      { id: "demo-headset", name: "Demo Headset", type: "headset", connection: "bluetooth", level: 17, charging: null, connected: true, source: "Bluetooth" },
      { id: "demo-pad", name: "Demo Controller", type: "controller", connection: "wireless", level: 92, charging: true, connected: true, source: "Windows.Gaming.Input" },
    ] },
    powerPlan: { active: "381b4222-f694-41f0-9685-ff5bb260df2e", error: null, plans: [
      { id: "381b4222-f694-41f0-9685-ff5bb260df2e", name: "Balanced", builtIn: true },
      { id: "a1841308-3541-4fab-bc81-f71556f20b4a", name: "Power saver", builtIn: true },
      { id: "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c", name: "High performance", builtIn: true },
      { id: "0d3c1a2b-1111-4a2b-9c3d-123456789abc", name: "Quiet evening", builtIn: false },
    ] },
    photos: { found: true, missing: 0, items: pictures },
    feeds: {
      feeds: [{ id: "feed-city", title: "Sampletown Daily", ok: true, error: null, fetchedAt: t }, { id: "feed-tech", title: "Demo Tech Notes", ok: true, error: null, fetchedAt: t }],
      items: [
        ["feed-tech", "New open-source tool makes home dashboards easier to share", "A short look at how small screens next to the PC turn into useful control panels.", 0],
        ["feed-city", "Weekend market returns to the old town square", "Local makers, music and food from Saturday morning until late evening.", 2],
        ["feed-tech", "Five tips for a quieter, cooler gaming PC", "Fan curves, dust filters and power plans explained step by step.", 4],
        ["feed-city", "Cycle path along the river opens next month", "The new route connects the station with the harbour district.", 6],
        ["feed-tech", "Why small touch panels are having a moment", "From stream decks to info screens: what people put on a second display.", 9],
        ["feed-city", "Library extends opening hours for the winter", "Reading rooms stay open until 10 pm on weekdays.", 14],
      ].map(([feedId, title, summary, hours], i) => ({ id: `${feedId}:${i}`, feedId, title, link: "https://example.com/news/" + i, summary, image: i % 2 === 0 ? games[i % games.length].cover : null, published: t - (hours as number) * 3_600_000 - 600_000 })),
    },
    quotes: { at: t, errors: [], quotes: [
      { kind: "crypto", symbol: "ember-coin", name: "Ember Coin", ticker: "EMB", price: 4212.38, currency: "EUR", changePercent: 3.42, chart: series(4070, .035, 60, 1), updated: t - 120_000, source: "CoinGecko", delayed: false, marketOpen: null },
      { kind: "crypto", symbol: "spark-token", name: "Spark Token", ticker: "SPK", price: 1.0842, currency: "EUR", changePercent: -2.18, chart: series(1.11, -.024, 60, 3), updated: t - 120_000, source: "CoinGecko", delayed: false, marketOpen: null },
      { kind: "stock", symbol: "SMPL", name: "Sample Corp", ticker: "SMPL", price: 187.26, currency: "USD", changePercent: 1.07, chart: series(185, .011, 40, 5), updated: t - 900_000, source: "Twelve Data", delayed: true, marketOpen: false, exchange: "Demo Exchange" },
      { kind: "stock", symbol: "DMX", name: "Demo World Index", ticker: "DMX", price: 98.54, currency: "USD", changePercent: .38, chart: series(98, .004, 40, 7), updated: t - 900_000, source: "Twelve Data", delayed: true, marketOpen: false, exchange: "Demo Exchange" },
    ] },
    github: { at: t, rate: { authenticated: false, login: null, limit: 60, remaining: 52, reset: Math.floor(t / 1000) + 1800 }, repos: [{
      repo: "demo-org/ember-tools", ok: true, name: "ember-tools", description: "Small tools for a second screen (demo repository).", url: "https://example.com/demo-org/ember-tools",
      avatar: avatar("E", "#ff9a6b", "#d63d8f"), stars: 1284, forks: 86, watchers: 31, openIssues: 14, openPulls: 3, archived: false,
      release: { tag: "v2.4.0", name: "Ember Tools 2.4", date: t - 4 * 86_400_000, url: "https://example.com/r", downloads: 3412, prerelease: false },
      releases: [{ tag: "v2.4.0", date: t - 4 * 86_400_000, downloads: 3412 }, { tag: "v2.3.1", date: t - 30 * 86_400_000, downloads: 5120 }, { tag: "v2.3.0", date: t - 52 * 86_400_000, downloads: 4388 }, { tag: "v2.2.0", date: t - 90 * 86_400_000, downloads: 2970 }],
      downloadsTotal: 15890, actions: { name: "Build", status: "completed", conclusion: "success", branch: "main", at: t - 3_600_000, url: "https://example.com/a" }, runs: { success: 9, failure: 1, running: 0 },
      commits: [{ sha: "a1b2c3d", message: "Faster start on small panels", author: "demo-dev", date: t - 5_400_000, url: "https://example.com/c" }, { sha: "e4f5a6b", message: "Translate the settings", author: "demo-dev", date: t - 86_400_000, url: "https://example.com/c" }],
      history: { since: "2026-09-01", points: Array.from({ length: 40 }, (_, i) => ({ date: new Date(t - (39 - i) * 86_400_000 * 2).toISOString().slice(0, 10), stars: Math.round(900 + i * 9.6 + Math.sin(i / 3) * 6), downloads: Math.round(9000 + i * 172) })) },
    }] },
    friends: { ready: true, error: null, at: t, friends: [
      { id: "76561190000000001", name: "Nova", state: "online", game: "Skyline Drift", gameId: "1", lastOnline: null, visible: true, avatar: avatar("N", "#5b6cff", "#7ad7ff") },
      { id: "76561190000000002", name: "Kestrel", state: "online", game: "Lantern Woods", gameId: "2", lastOnline: null, visible: true, avatar: avatar("K", "#1f9e74", "#9bf59b") },
      { id: "76561190000000003", name: "Pixel Fox", state: "away", game: null, gameId: null, lastOnline: null, visible: true, avatar: avatar("P", "#ff7a59", "#ffcf6b") },
      { id: "76561190000000004", name: "Juniper", state: "online", game: null, gameId: null, lastOnline: null, visible: true, avatar: avatar("J", "#d63d8f", "#ffb0d8") },
      { id: "76561190000000005", name: "Marlow", state: "offline", game: null, gameId: null, lastOnline: t - 7_200_000, visible: true, avatar: avatar("M", "#8a8f98", "#cfd3da") },
    ] },
  };
}

/** What the demo's devices say about their screens, like real ones of their kind: the whole screen and, held either way, the
 *  page with the edges it keeps free. The iPhone and the iPad show EmberDeck from the home screen, the Android phone in the
 *  app. */
type DemoEdges = readonly [top: number, right: number, bottom: number, left: number];
const demoScreen = (platform: "ios" | "android", [w, h]: readonly [number, number], dpr: number, held: "upright" | "turned", upright: DemoEdges, turned: DemoEdges) => {
  const side = (width: number, height: number, [top, right, bottom, left]: DemoEdges) => ({ w: width, h: height, top, right, bottom, left });
  const portrait = side(w, h, upright), landscape = side(h, w, turned), now = held === "upright" ? portrait : landscape;
  return { w: now.w, h: now.h, dpr, platform, screen: { w, h, bars: false, portrait, landscape } };
};
export const demoScreens = {
  iphone: demoScreen("ios", [393, 852], 3, "upright", [59, 0, 34, 0], [0, 59, 21, 59]),
  ipad: demoScreen("ios", [820, 1180], 2, "turned", [24, 0, 20, 0], [24, 0, 20, 0]),
  pixel: demoScreen("android", [412, 915], 2.625, "upright", [32, 0, 0, 0], [0, 0, 0, 32]),
};

/** "Handy & Tablet" as on a PC with three paired devices (neutral demo names, no household behind them). The address is
 *  a documentation address (RFC 5737), the pairing secret and the manual code are invented and open nothing. The shim
 *  answers every remote.* command from this; nothing reaches the host's own server, firewall or device list. Times are
 *  set by the shim relative to the start of the capture. */
const defaultScopes = ["system", "media", "weather", "games", "homeAssistant", "agents"];
/** Every data area (remote/scopes.ts), as "everything allowed" grants them. */
const allScopes = [...defaultScopes, "calendar", "notes", "photos", "notifications", "discordVoice", "friends", "windows"];
/** The rights of their own, all granted (the default for new devices and after the one-time raise of the update). */
const everything = { haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true };
const nothingMore = { haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, files: false };
export const demoRemote = () => ({
  usage: "panel", enabled: true, listening: false, address: "192.0.2.10", port: 47823, interfaceId: null as string | null,
  reason: null as string | null, firewall: "ok", category: "private", isolated: false, startHidden: true,
  pairing: null as null | { url: string; code: string; expires: string; manualExpires: string },
  // What remote.pair.start shows (QR fragment: base64url of "demo-showcase-12", not a real secret).
  demoPairing: { url: "http://192.0.2.10:47823/#pair=ZGVtby1zaG93Y2FzZS0xMg", code: "K7QF-2M9D-X4TB-H8RW" },
  /** "Unterwegs (über Tailscale)" (remote access over a private VPN): off, as in a new installation; the capture's
   *  remote-access scene turns it on with demoVpn below. */
  vpn: { enabled: false, listening: false, address: null as string | null, reason: "off" as string | null, firewall: "missing",
    category: "unknown", adapterFound: false, adapterUp: false, name: null as string | null },
  devices: [
    // Safari's Home Screen app (no client of its own) with everything allowed.
    { id: "demo-device-iphone", name: "Demo-iPhone", form: "phone", tier: "launch", scopes: allScopes, ...everything, layoutId: null as string | null,
      viewport: demoScreens.iphone, connected: true, secure: false, pairedAt: "", lastSeen: "", pairedDaysAgo: 12, seenMinutesAgo: 0, lastClient: null as string | null },
    // Restricted to looking ("Nur ansehen"), with the calendar among its data areas.
    { id: "demo-device-ipad", name: "Demo-iPad", form: "tablet", tier: "view", scopes: [...defaultScopes, "calendar"], ...nothingMore, layoutId: null as string | null,
      viewport: demoScreens.ipad, connected: true, secure: false, pairedAt: "", lastSeen: "", pairedDaysAgo: 9, seenMinutesAgo: 0, lastClient: null as string | null },
    // The EmberDeck app on the USB cable (its own 127.0.0.1 page): connected and secure, "Programme und Shortcuts
    // starten" off.
    { id: "demo-device-pixel", name: "Demo-Pixel", form: "phone", tier: "control", scopes: allScopes, ...everything, layoutId: null as string | null,
      viewport: demoScreens.pixel, connected: true, secure: true, pairedAt: "", lastSeen: "", pairedDaysAgo: 3, seenMinutesAgo: 0, lastClient: "app 1.0.0 · WebView 140" as string | null, phoneNotices: false },
  ],
  /** What remote.defaults answers: new devices may do everything (the installer's and the setup's preselection). */
  deviceDefaults: { tier: "launch", scopes: allScopes, ...everything },
  /** The device centre's card about the one-time raise of the update (null: no card; the capture shows it once). */
  grantsRaised: null as number | null,
  appAutoUpdate: true,
  interfaces: [{ id: "demo-adapter", name: "Wi-Fi", address: "192.0.2.10" }],
  addressChangedAt: null as string | null,
  // "Per USB (Android)" in a calm, finished state: the tool loaded and checked earlier, no download running, one phone
  // on the cable with the forwarding active (an invented serial; the list shows the model name) and the current
  // EmberDeck app on it.
  usb: {
    enabled: true, listening: false, reason: null as string | null, adb: "ok", source: "emberdeck" as string | null,
    devices: [{ serial: "DEMO0PIXEL0001", state: "device", model: "Demo-Pixel", app: { state: "current", installed: 1, shipped: 1, code: null } }] as
      { serial: string; state: string; model?: string | null; reversed?: boolean; app?: { state: string; installed?: number | null; shipped: number; code?: string | null } | null }[],
    reverse: true, download: null as null | { state: string; done: number; total: number; error: string | null },
    opened: null as null | { serial: string; ok: boolean; state?: string; code?: string | null },
  },
  /** Devices left out of the status (a scene that sets one up anew); set by the capture, never sent to the page. */
  hidden: [] as string[],
  /** What comes of "Öffnen und koppeln" (remote.app.open; the capture picks the outcome); null: the phone started the
   * pairing, confirm the code on the PC. */
  demoOpen: null as null | { ok: boolean; state: string; code?: string | null },
  diagnostics: null as null | Record<string, unknown>,
  /** "Es klappt nicht?": an invented run of the PC's checks. Windows treats the network as public and EmberDeck's
   *  firewall rule is missing, so the server waits; the rest is in order or was not run. Codes only, no address. */
  demoDiagnostics: {
    checks: [
      { id: "network-profile", state: "fail", code: "profile-public", params: { category: "public" } },
      { id: "firewall-rule", state: "fail", code: "rule-missing", params: null },
      { id: "firewall-blocking", state: "ok", code: "ok", params: null },
      { id: "adapter-choice", state: "ok", code: "ok", params: null },
      { id: "adapter-virtual", state: "ok", code: "ok", params: null },
      { id: "listener-lan", state: "unknown", code: "not-run", params: null },
      { id: "port-free", state: "ok", code: "ok", params: null },
      { id: "self-reach-lan", state: "unknown", code: "not-run", params: null },
      { id: "usb-adb", state: "ok", code: "ok", params: null },
      { id: "usb-device", state: "ok", code: "ok", params: null },
      { id: "usb-reverse", state: "ok", code: "ok", params: null },
      { id: "phone-reached", state: "unknown", code: "not-run", params: null },
      { id: "phone-boot", state: "unknown", code: "no-report", params: null },
    ],
    refusals: { counts: {}, total: 0, last: null, documentServed: { loopback: null, lan: null } },
    phone: [] as unknown[],
  },
});

/** "Auch unterwegs erreichbar" switched on and ready (the remote-access scene): Tailscale's adapter up with an invented
 *  tailnet address (100.101.102.103, the same artificial sample as the tests; never this PC's), the VPN rule in place,
 *  Windows calling the adapter "Öffentlich" as it usually does, no MagicDNS name, and the self-test passed. */
export const demoVpn = () => {
  const address = "100.101.102.103";
  return {
    vpn: { enabled: true, listening: true, address, reason: null, firewall: "ok", category: "public", adapterFound: true, adapterUp: true, name: null },
    checks: [
      { id: "vpn-adapter", state: "ok", code: "ok", params: null },
      { id: "vpn-profile", state: "ok", code: "ok", params: { category: "public" } },
      { id: "vpn-firewall", state: "ok", code: "ok", params: null },
      { id: "vpn-listener", state: "ok", code: "ok", params: null },
      { id: "vpn-self-reach", state: "ok", code: "ok", params: null },
    ],
  };
};

/** A fuller "Game night" for the phone pictures (shim: __showcaseSetCrowd): more people join the demo call than a phone
 *  card shows ("+N"), Bea is muted for the PC's user only (Discord's local mute, the "für dich stumm" badge) and Jules has
 *  muted their own microphone. Invented first names; some have a drawn face (demoFaces), the others their initials. */
export const demoDiscordCrowd = () => ({
  localMute: ["1010"],
  joined: ["Kim", "Noa", "Jules", "Mika", "Toni", "Bea", "Lou", "Charlie", "Nika", "Remy", "Sascha", "Yuki"].map((n, i) => ({ nick: n, user: { id: String(1005 + i), username: n.toLowerCase(), global_name: n, avatarData: demoFaces[n] }, voice_state: { self_mute: i === 2, self_deaf: false } })),
});

/** Who sits in the demo's other voice channels ("discord.members"; "Game night", 2001, is the call and comes from the state):
 *  invented first names without pictures. A channel that is not named here is one Discord does not tell about. */
export const demoDiscordRooms: Record<string, DiscordRoom> = {
  "2002": { count: 2, people: [{ id: "1021", name: "Mika", mute: false, deaf: false }, { id: "1022", name: "Toni", mute: true, deaf: false }] },
  "2003": { count: 0, people: [] },
  "2004": { count: 1, people: [{ id: "1023", name: "Remy", mute: true, deaf: true }] },
};

/** The demo's other open players ("media.players"), beside the one the state shows. */
export const demoPlayers = (): OpenPlayer[] => [
  { source: "Demo-Browser", name: "", title: "Tidepool Talk, episode 12", artist: "North Harbor", cover: gameArt(games[3].colors[0], games[3].colors[1], games[3].colors[2], games[3].motif, 512, 512, 6), playing: false },
  { source: "Demo-Podcasts", name: "Podcasts", title: null, artist: null, cover: null, playing: false },
];

/** Music apps of the demo PC beside the player that plays ("media.apps"), with drawings of their own. */
export const demoMusicApps = () => [
  { id: "demo-player", name: "Demo-Player", icon: appIcons.player, running: true },
  { id: "sample-radio", name: "Sample Radio", icon: appIcon("#b5473c", '<rect x="14" y="24" width="36" height="23" rx="4"/><path d="M20 24l22-10"/><circle cx="40" cy="35.500" r="5"/><path d="M20 32h9M20 39h9"/>'), running: false },
  { id: "podcast-box", name: "Podcast Box", icon: appIcon("#6b4fc0", '<path d="M16 41v-7a16 16 0 0 1 32 0v7"/><rect x="14" y="36" width="8" height="13" rx="3"/><rect x="42" y="36" width="8" height="13" rx="3"/>'), running: false },
];

/** An invented, connected Spotify account (own artwork; used only when the capture run switches it on, see shim.ts). */
export function demoSpotify() {
  const cover = (i: number) => { const g = games[i % games.length]; return gameArt(g.colors[0], g.colors[1], g.colors[2], g.motif, 512, 512, i + 3); };
  const track = (i: number, name: string, artists: string, album: string, duration: number) =>
    ({ uri: `spotify:track:demo${i}`, name, artists, album, cover: i === 0 ? albumCover : cover(i), duration });
  const current = track(0, "Slow Ember", "Demo Ensemble", "Afterglow Sessions", 238);
  const next = [track(1, "Paper Lanterns", "Demo Ensemble", "Afterglow Sessions", 201), track(2, "Low Tide Radio", "North Harbor", "Salt and Static", 187),
    track(3, "Glass Orchard", "The Sample Keys", "Quiet Machines", 224), track(4, "Night Rally", "North Harbor", "Salt and Static", 249)];
  const liked = [current, ...next, track(5, "Cinder Walk", "Demo Ensemble", "Afterglow Sessions", 213), track(6, "Harbor Lights", "Mira Vale", "Small Hours", 196), track(7, "Static Bloom", "The Sample Keys", "Quiet Machines", 232)];
  return {
    user: "Demo", premium: true, current, liked, next,
    recent: [next[1], next[0], liked[6], liked[5]],
    playlists: [
      { uri: "spotify:playlist:demo1", name: "Evening Focus", owner: "Demo", count: 42, cover: cover(2) },
      { uri: "spotify:playlist:demo2", name: "Road Trip Mix", owner: "Demo", count: 87, cover: cover(4) },
      { uri: "spotify:playlist:demo3", name: "Late Night Coding", owner: "Demo", count: 64, cover: cover(1) },
      { uri: "spotify:playlist:demo4", name: "Morning Coffee", owner: "Demo", count: 31, cover: cover(5) },
    ],
    devices: [{ id: "demo-dev-pc", name: "Demo-PC", type: "Computer", active: true, volume: 62, restricted: false },
      { id: "demo-dev-phone", name: "Demo-Pixel", type: "Smartphone", active: false, volume: 40, restricted: false },
      { id: "demo-dev-speaker", name: "Living room speaker", type: "Speaker", active: false, volume: 35, restricted: false }],
  };
}

/** The hardware detail views (0.34): the shape of each series of the last hour (unit, base value, swing; the shim draws
 *  the hour from it, with a short gap where the demo PC slept), invented top programs, and invented speed test results
 *  (the shim never measures; a started test plays a short demo run). */
export const demoHardware = () => {
  const gb = (n: number) => Math.round(n * 1e9);
  return {
    history: {
      cpu: { "cpu.load": ["%", 38, 26], "cpu.temp": ["°C", 52, 7], "cpu.clock": ["MHz", 4750, 350], "cpu.power": ["W", 66, 22] },
      gpu: { "/gpu-demo/0|load": ["%", 40, 28], "/gpu-demo/0|temp": ["°C", 55, 9], "/gpu-demo/0|vram": ["MB", 5200, 900], "/gpu-demo/0|clock": ["MHz", 2380, 260],
        "/gpu-demo/0|power": ["W", 120, 55], "/gpu-demo/0|fan": ["RPM", 1150, 220] },
      ram: { "ram.load": ["%", 48, 9], "ram.used": ["GB", 15.4, 2.9] },
      net: { "net.down": ["B/s", 3_400_000, 2_600_000], "net.up": ["B/s", 420_000, 300_000], "net.ping": ["ms", 13, 4] },
      fps: { "fps.avg": ["FPS", 143, 4], "fps.low": ["FPS", 136, 5] },
    } as Record<string, Record<string, [string, number, number]>>,
    /** When a game ran in the demo hour (minutes ago, from – to): the frame rate has gaps outside. */
    played: [[57, 39], [27, 0]] as [number, number][],
    /** Short drops (minutes ago, frames): the lowest value shows them, the average hardly. Two of them in the last ten minutes. */
    drops: [[46, 58], [11, 41], [7.7, 119], [3.9, 87]] as [number, number][],
    processes: {
      at: 0, warming: false, gpuError: null, error: null,
      cpu: [
        { name: "skyline-drift", count: 1, cpu: 18.4, memory: gb(3.85), gpu: 71, vram: gb(4.6) },
        { name: "browser", count: 9, cpu: 6.2, memory: gb(1.92), gpu: 4.5, vram: gb(0.42) },
        { name: "photo-studio", count: 1, cpu: 3.1, memory: gb(1.24), gpu: 0.6, vram: gb(0.31) },
        { name: "EmberDeck", count: 1, cpu: 1.4, memory: gb(0.29), gpu: 1.2, vram: gb(0.09) },
        { name: "music-player", count: 2, cpu: 0.8, memory: gb(0.21), gpu: null, vram: null },
      ],
      memory: [
        { name: "skyline-drift", count: 1, cpu: 18.4, memory: gb(3.85), gpu: 71, vram: gb(4.6) },
        { name: "browser", count: 9, cpu: 6.2, memory: gb(1.92), gpu: 4.5, vram: gb(0.42) },
        { name: "photo-studio", count: 1, cpu: 3.1, memory: gb(1.24), gpu: 0.6, vram: gb(0.31) },
        { name: "Memory Compression", count: 1, cpu: 0.1, memory: gb(0.61), gpu: null, vram: null },
        { name: "EmberDeck", count: 1, cpu: 1.4, memory: gb(0.29), gpu: 1.2, vram: gb(0.09) },
      ],
      gpu: [
        { name: "skyline-drift", count: 1, cpu: 18.4, memory: gb(3.85), gpu: 71, vram: gb(4.6) },
        { name: "browser", count: 9, cpu: 6.2, memory: gb(1.92), gpu: 4.5, vram: gb(0.42) },
        { name: "EmberDeck", count: 1, cpu: 1.4, memory: gb(0.29), gpu: 1.2, vram: gb(0.09) },
        { name: "photo-studio", count: 1, cpu: 3.1, memory: gb(1.24), gpu: 0.6, vram: gb(0.31) },
      ],
    },
    speedHistory: [
      { daysAgo: 0.2, download: 412.6, upload: 40.8, ping: 11.2, jitter: 1.4, loadedPing: 23.9, connection: "lan" },
      { daysAgo: 1.1, download: 398.1, upload: 41.5, ping: 10.6, jitter: 1.1, loadedPing: 25.4, connection: "lan" },
      { daysAgo: 1.9, download: 236.4, upload: 38.2, ping: 15.8, jitter: 3.9, loadedPing: 41.0, connection: "wlan" },
      { daysAgo: 2.8, download: 421.9, upload: 42.1, ping: 10.9, jitter: 1.2, loadedPing: 22.7, connection: "lan" },
      { daysAgo: 3.7, download: 389.5, upload: 39.7, ping: 11.8, jitter: 1.6, loadedPing: 27.3, connection: "lan" },
      { daysAgo: 4.9, download: 251.2, upload: 37.4, ping: 16.4, jitter: 4.4, loadedPing: 44.8, connection: "wlan" },
      { daysAgo: 5.8, download: 405.3, upload: 41.0, ping: 11.0, jitter: 1.3, loadedPing: 24.1, connection: "lan" },
      { daysAgo: 6.7, download: 417.8, upload: 40.2, ping: 10.7, jitter: 1.2, loadedPing: 23.5, connection: "lan" },
    ],
    speedResult: { download: 418.6, upload: 41.2, ping: 10.8, jitter: 1.3, loadedPing: 24.5, connection: "lan" },
  };
};

/** Everything the shim needs, as plain JSON (it runs inside the page). */
/** Captures: three screens with EmberDeck's own, four pictures and two clips of invented games, and the last seconds kept ready. Nothing
 * is ever captured; `art` is what the page shows for each id instead of the host's previews. */
export function demoCaptures() {
  const t = now(), id = (n: number) => `${n}`.repeat(32).slice(0, 32);
  const items: CaptureItem[] = games.map((_, i) => ({ id: id(i + 1), kind: "shot", at: t - [4, 19, 33, 58, 95, 140][i] * 60_000, width: 2560, height: 1440, bytes: [3_420_000, 64_200_000, 2_760_000, 4_050_000, 128_000_000, 1_940_000][i], bin: true, ...(i === 1 ? { kind: "clip", seconds: 30 } : i === 4 ? { kind: "clip", seconds: 60 } : {}) }));
  const state: CaptureState = { shots: "ok", clips: "ok", missing: [], game: false, busy: null, result: null, waiting: null, last: items[0], since: t - 8 * 3_600_000, count: items.length,
    screens: [{ monitor: "demo-1", place: "left", number: 1, key: "00000000000000a1", main: true, primary: true }, { monitor: "demo-2", place: "middle", number: 2, key: "00000000000000a2", main: false, deck: true }, { monitor: "demo-3", place: "right", number: 3, key: "00000000000000a3", main: false }],
    replay: { mode: "always", asked: true, state: "running", since: t - 20 * 60_000, holds: 30, place: "left", number: 1, memory: 200 } };
  const settings: CaptureSettings = { mode: "always", clipScreen: "auto", quality: "normal", used: "normal", sound: true, copy: true, seconds: 30, megabytes: { small: 16, normal: 65, full: 110 }, memory: 200,
    shotFolder: { label: "Bilder › EmberDeck", own: false, cloud: false, ok: true }, clipFolder: { label: "Videos › EmberDeck", own: false, cloud: false, ok: true }, hotkeys: { shot: null, clip: null }, hotkeyStatus: {}, clipLength: null };
  return { items, state, settings, art: Object.fromEntries(items.map((item, i) => [item.id, gameArt(games[i].colors[0], games[i].colors[1], games[i].colors[2], games[i].motif, 1600, 900, i + 5)])) };
}

export function demoBundle() {
  const captures = demoCaptures();
  return {
    /** The capture run's switch: the demo shows a connected Spotify account (EMBERDECK_SHOWCASE_SPOTIFY=1). */
    spotifyOn: false,
    spotify: demoSpotify(),
    discordCrowd: demoDiscordCrowd(),
    features: demoFeatures(),
    security: demoSecurity(),
    remote: demoRemote(),
    captures,
    snapshot: { ...demoSnapshot(false), capture: captures.state },
    gamingSnapshot: { ...demoSnapshot(true), capture: { ...captures.state, game: true } },
    wobble: Object.fromEntries(sensorBase.map((s) => [s.id, s.wobble])),
    notifications: demoNotifications(),
    weather: demoWeather(),
    library: demoLibrary(),
    covers: Object.fromEntries(games.map((g) => [g.id, g.cover])),
    heroes: Object.fromEntries(games.map((g) => [g.id, g.hero])),
    /** Photos from the phone by their id. */
    photos: demoPhotos,
    calendar: demoCalendar(),
    windows: demoWindows(),
    programs: demoPrograms,
    hardware: demoHardware(),
    activity: demoActivity,
    /** The builds of the demo repository ("github.details", part "runs"). */
    githubRuns: ([[13, "success"], [43, "failure"]] as [number, string | null][]).map(([ago, conclusion]) => ({ name: "Build", title: "Faster start on small panels", status: "completed", conclusion, branch: "main", evt: "push", number: 41, at: now() - ago * 60_000, url: "https://example.com/a" })),
    discordRooms: demoDiscordRooms,
    players: demoPlayers(),
  };
}
export type DemoBundle = ReturnType<typeof demoBundle>;
