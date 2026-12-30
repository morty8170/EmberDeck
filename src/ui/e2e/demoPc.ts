// The demo PC of the phone page's tests: it speaks protocol v1 like the host (challenge, pairing by a code with the comparison code,
// sign-in, signed commands, the ready frame's MAC) and answers with the invented demo data of showcase/shim.ts and demo-data.ts.
// Used by webkit-phone.spec.ts (over Playwright's routed socket) and iphone.spec.ts (over demoServer.ts). Nothing here reaches a
// network by itself.
/// <reference path="../src/vite-env.d.ts" />
import { readFileSync } from "node:fs";
import path from "node:path";
import { installShim } from "../showcase/shim";
import { demoBundle } from "../showcase/demo-data";
import { defaultProfile, newWidget, profileSchema, widgetCatalog } from "../src/profile";
import { phoneMinSize } from "../src/deviceLayouts";
import { previewProfile, previewSnapshot, type PreviewScope } from "../src/preview/previewHost";
import { widgetAvailability } from "../src/remote/remoteSupport";
import { PROTOCOL_VERSION, authMac, b64u, commandMac, compareCode, deviceKey, pairProof, readyMac, sessionKey } from "../src/remote/protocol";
import type { DeviceLayout, Page as DeckPage, Profile, Widget, WidgetConfig, WidgetKind } from "../src/types";

export const appVersion = JSON.parse(readFileSync(path.resolve("package.json"), "utf8")).version as string;
/** One phone's socket, as Playwright's WebSocketRoute has it. */
export interface DemoSocket { send(message: string): void; close(options?: { code?: number; reason?: string }): Promise<void>; onMessage(handler: (message: string | Buffer) => unknown): void; onClose(handler: () => unknown): void }

// ---- Demo profile: every widget kind (as the phone fit bench places them, showcase/phonefit.showcase.ts) ----
export const demoConfig: Partial<Record<WidgetKind, WidgetConfig>> = {
  sensors: { display: "graph" },
  homecontrols: { haEntities: ["light.desk", "light.ceiling", "switch.fan", "scene.evening"] },
  notes: { notes: [{ id: "wk-note-1", title: "Einkauf", text: "Milch, Brot, Kaffee und Äpfel" }, { id: "wk-note-2", title: "Ideen", text: "Regal im Flur, Lampe fürs Lesen" }] },
  checklist: { lists: [{ id: "wk-list-1", title: "Heute", items: [{ id: "wk-item-1", text: "Pflanzen gießen", done: true }, { id: "wk-item-2", text: "Paket abholen", done: false },
    { id: "wk-item-3", text: "Zahnarzt anrufen", done: false }] }] },
  photos: { photoSource: { id: "wk-photos", name: "Demo", kind: "folder" } },
  news: { newsFeeds: [{ id: "feed-city", url: "https://example.com/city.xml" }, { id: "feed-tech", url: "https://example.com/tech.xml" }] },
  markets: { marketSymbols: [{ id: "wk-m1", kind: "crypto", symbol: "ember-coin" }, { id: "wk-m2", kind: "stock", symbol: "SMPL" }] },
  github: { githubRepos: ["demo-org/ember-tools"] },
  agents: { agent: "codex" },
};
export interface Entry { label: string; kind: WidgetKind; config: WidgetConfig }
export const entries: Entry[] = [
  ...(Object.keys(widgetCatalog) as WidgetKind[]).map((kind) => ({ label: kind, kind, config: structuredClone(demoConfig[kind] ?? {}) })),
  { label: "timer:sleep", kind: "timer", config: { timerMode: "sleep" } },
];
export type Placement = { x: number; y: number; w: number; h: number };
export function freePlace(taken: Placement[], w: number, h: number, cols: number, rows: number): Placement | null {
  for (let y = 0; y + h <= rows; y++)
    for (let x = 0; x + w <= cols; x++)
      if (!taken.some((o) => x < o.x + o.w && o.x < x + w && y < o.y + o.h && o.y < y + h)) return { x, y, w, h };
  return null;
}
/** Each kind at its own size, never below its smallest on the device, as many per page as fit turned (12 × 6) and
 * upright (6 × 12). */
export function matrixPages(form: "phone" | "tablet"): DeckPage[] {
  const pages: DeckPage[] = [];
  let land: Placement[] = [], port: Placement[] = [], widgets: Widget[] = [];
  const close = () => { if (widgets.length) pages.push({ id: `wk-p${pages.length + 1}`, name: `Matrix ${pages.length + 1}`, widgets }); land = []; port = []; widgets = []; };
  entries.forEach((entry, n) => {
    const spec = widgetCatalog[entry.kind];
    const lmin = phoneMinSize(entry.kind, form, false, false), pmin = phoneMinSize(entry.kind, form, true, false);
    const ls = { w: Math.max(spec.w, lmin.w), h: Math.max(spec.h, lmin.h) };
    const ps = { w: Math.max(spec.w >= 5 || spec.minW > 3 ? 6 : 3, pmin.w), h: Math.max(spec.h, pmin.h) };
    let l = freePlace(land, ls.w, ls.h, 12, 6), p = freePlace(port, ps.w, ps.h, 6, 12);
    if (!l || !p) { close(); l = freePlace(land, ls.w, ls.h, 12, 6); p = freePlace(port, ps.w, ps.h, 6, 12); }
    if (!l || !p) throw new Error(`${entry.label} does not fit an empty page`);
    land.push(l); port.push(p);
    widgets.push({ ...newWidget(entry.kind), id: `wk-${entry.label.replace(":", "-")}-${n}`, ...l, portrait: p, config: structuredClone(entry.config) });
  });
  close();
  return pages;
}
/** The approval card narrow and the Discord call, on one page. */
export const approvalPage = (): DeckPage => ({ id: "wk-approvals", name: "Freigaben", widgets: [
  { ...newWidget("agents"), id: "wk-approvals-agents", x: 0, y: 0, w: 3, h: 4, portrait: { x: 0, y: 0, w: 3, h: 6 }, config: { agent: "codex" } },
  { ...newWidget("discord"), id: "wk-approvals-discord", x: 3, y: 0, w: 9, h: 4, portrait: { x: 0, y: 6, w: 6, h: 6 }, config: {} },
] });
/** The approval card at the smallest size a device of `form` gives it (deviceLayouts.ts phoneMinSize: the size its
 * smallest level must fit, A3), turned and upright, the clock beside it. */
export const minimumApprovalPage = (form: "phone" | "tablet"): DeckPage => {
  const land = phoneMinSize("agents", form, false, false), port = phoneMinSize("agents", form, true, false);
  return { id: "wk-approvals-min", name: "Freigaben klein", widgets: [
    { ...newWidget("agents"), id: "wk-approvals-agents", x: 0, y: 0, w: land.w, h: land.h, portrait: { x: 0, y: 0, w: port.w, h: port.h }, config: { agent: "codex" } },
    { ...newWidget("clock"), id: "wk-approvals-clock", x: land.w, y: 0, w: 12 - land.w, h: 6, portrait: { x: port.w < 6 ? port.w : 0, y: port.w < 6 ? 0 : port.h, w: port.w < 6 ? 6 - port.w : 6, h: 6 }, config: {} },
  ] };
};
/** The approval card over the whole page. */
export const wholeApprovalPage = (): DeckPage => ({ id: "wk-approvals-whole", name: "Freigaben groß", widgets: [
  { ...newWidget("agents"), id: "wk-approvals-agents", x: 0, y: 0, w: 12, h: 6, portrait: { x: 0, y: 0, w: 6, h: 12 }, config: { agent: "codex" } },
] });
/** The agents' card at every size it can have on a device of `form`, held upright or turned, as many beside each other as
 * a page takes (the other way each at its smallest). */
export function everySize(form: "phone" | "tablet", portrait: boolean, tag: string): DeckPage[] {
  const land = phoneMinSize("agents", form, false, false), port = phoneMinSize("agents", form, true, false), min = portrait ? port : land;
  const upTo = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const sizes = upTo(min.w, portrait ? 6 : 12).flatMap((w) => upTo(min.h, portrait ? 12 : 6).map((h) => ({ w, h }))).sort((a, b) => b.w * b.h - a.w * a.h);
  const pages: { land: Placement[]; port: Placement[]; widgets: Widget[] }[] = [];
  for (const size of sizes) for (let i = 0; ; i++) {
    const on = (pages[i] ??= { land: [], port: [], widgets: [] }), at = portrait ? { land, port: size } : { land: size, port };
    const l = freePlace(on.land, at.land.w, at.land.h, 12, 6), p = freePlace(on.port, at.port.w, at.port.h, 6, 12);
    if (!l || !p) continue;
    on.land.push(l); on.port.push(p);
    on.widgets.push({ ...newWidget("agents"), id: `wk-${tag}-${size.w}x${size.h}`, ...l, portrait: p, config: { agent: "codex" } });
    break;
  }
  return pages.map(({ widgets }, i) => ({ id: `wk-${tag}-page${i}`, name: `Größen ${i + 1}`, widgets }));
}
export function demoProfile(form: "phone" | "tablet", pages: DeckPage[], fontScale = 1, language: "de" | "en" = "de"): Profile {
  const p = defaultProfile();
  p.settings.language = language;
  if (process.env.EMBERDECK_AUDIT_STYLE === "glass") p.settings.interfaceDesign = "glass";
  p.settings.weather = { enabled: true, name: "Sampletown", latitude: 50, longitude: 10, unit: "celsius" };
  p.settings.autoMode = false;
  p.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } };
  p.settings.reducedMotion = true;
  p.settings.schema = profileSchema;
  const layout: DeviceLayout = { id: "wk-layout", name: "WebKit", form, mode: "custom", hidden: [], fontScale, autoViews: false, orientation: "auto",
    standby: { dimNight: false, saver: "off", saverMinutes: 60, shift: false }, columns: 12, seenPanelWidgets: [], pages };
  p.deviceLayouts = [layout];
  return previewProfile(p, layout.id);
}

// ---- The demo PC: protocol v1 over the routed socket, the demo data of the showcase shim ----
export const allScopes: PreviewScope[] = ["system", "media", "weather", "games", "homeAssistant", "agents", "calendar", "notes", "photos", "notifications", "discordVoice", "friends", "windows"];
export interface Rights { tier: "view" | "control" | "launch"; scopes: PreviewScope[]; haScripts: boolean; pcActions: boolean; pcControl: boolean; discordControl: boolean; agentApprovals: boolean; files: boolean }
export const everything: Rights = { tier: "launch", scopes: allScopes, haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true };
export const viewOnly: Rights = { ...everything, tier: "view", haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, files: false };
/** The kinds that stay on the PC whatever the device may do (remote/remoteSupport.ts; its test names each of them): the page
 * shows their calm tile. One that gets its card for devices has to be live here from then on. */
export const onPcOnly = (Object.keys(widgetCatalog) as WidgetKind[]).filter((kind) => widgetAvailability(newWidget(kind), allScopes,
  { launch: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true }) === "pc-only");
/** Approval requests (deviceInbox.ts DeviceRequest): a command under the 100 characters the card counts as long, so only
 * the card's own measurement can find it cut on a small card, and a short one. */
export const requests = [
  { id: "wk-r1", agent: "codex", project: "demo-app", kind: "command", tool: null, detail: "npm run build --prefix src/ui && npm test --prefix src/ui -- --reporter dot --run tests/demo",
    reason: "Prüft, ob der Build und die Tests der Demo durchlaufen.", where: "C:\\Projects\\demo-app", files: [], moreFiles: 0, complete: true, external: false, confirm: false,
    choices: ["accept", "decline"], at: new Date().toISOString() },
  { id: "wk-r2", agent: "codex", project: "demo-app", kind: "command", tool: null, detail: "git status", reason: null, where: null, files: [], moreFiles: 0, complete: true,
    external: false, confirm: false, choices: ["accept", "decline"], at: new Date().toISOString() },
];
export interface Command { method: string; args: Record<string, unknown>; macOk: boolean }

export class DemoPc {
  code = ""; private secret: Uint8Array | null = null;
  private devices = new Map<string, Uint8Array>();
  private sockets = new Set<DemoSocket>();
  commands: Command[] = []; hellos: Record<string, unknown>[] = []; pairings: { name: string }[] = []; readies = 0;
  rights: Rights = everything;
  /** The approval requests that are open on the PC. */
  requests: typeof requests = requests;
  profile: Profile;
  private shim: { post: (m: { id: string; method: string; args?: unknown }) => void; on: (fn: (m: any) => void) => void; timers: ReturnType<typeof setInterval>[] };
  private seq = 0;
  constructor(form: "phone" | "tablet") {
    this.profile = demoProfile(form, matrixPages(form));
    this.shim = startShim();
    // The host pushes the device's share of the state (RemoteProjection); the shim's events every 2 s are that.
    this.shim.on((m) => { if (m?.event === "snapshot") this.broadcast({ event: "snapshot", data: previewSnapshot(this.changed(m.data), this.rights.scopes) }); });
  }
  /** That many invented batteries instead of the demo's (null: the demo's). */
  batteries: number | null = null;
  /** Nothing plays on the PC. */
  silent = false;
  /** The next such command loses the link before it is answered, as when an iPhone sleeps or changes its network. */
  losesLinkWith: string | null = null;
  /** The PC takes no link for now. */
  away = false;
  private changed(state: any) {
    const snapshot = this.silent ? { ...state, media: { available: false } } : state;
    if (this.batteries === null) return snapshot;
    const types = ["mouse", "keyboard", "headset", "controller", "speaker"];
    return { ...snapshot, batteries: { at: 1, unsupported: [], devices: Array.from({ length: this.batteries }, (_, i) => ({ id: `wk-b${i}`, name: "", type: types[i % types.length],
      connection: "bluetooth", level: 95 - (i % 10) * 9, charging: false, connected: true, source: "Bluetooth" })) } };
  }
  stop() { this.shim.timers.forEach(clearInterval); for (const ws of this.sockets) ws.close().catch(() => undefined); }
  /** Opens pairing: a new short code (Crockford base32 of 10 bytes, as the host shows it). */
  openPairing() {
    this.secret = crypto.getRandomValues(new Uint8Array(10));
    this.code = crockford(this.secret);
    return this.code;
  }
  setProfile(profile: Profile) { this.profile = profile; this.broadcast({ event: "profile", data: { profile, layout: "wk-layout" } }); }
  /** New rights: the host closes the session and the device signs in again (as after "Bedienen" on the PC). */
  setRights(rights: Rights) { this.rights = rights; for (const ws of [...this.sockets]) void ws.close({ code: 1012, reason: "rights" }); }
  /** The link is gone, and stays away until `away` is false again. */
  leave() { this.away = true; for (const ws of [...this.sockets]) void ws.close({ code: 1001, reason: "away" }); }
  private broadcast(frame: unknown) { for (const ws of this.sockets) { try { ws.send(JSON.stringify(frame)); } catch { /* closed */ } } }
  private call(method: string, args: unknown) {
    return new Promise<{ result?: unknown; error?: string }>((resolve) => {
      const id = `wk-${++this.seq}`;
      // Only the answer: the shim's own request id must not replace the device's.
      const fn = (m: any) => { if (m?.id === id) resolve(m.error ? { error: String(m.error) } : { result: m.result }); };
      this.shim.on(fn);
      this.shim.post({ id, method, args });
    });
  }
  attach(ws: DemoSocket) {
    if (this.away) { void ws.close({ code: 1001, reason: "away" }); return; }
    this.sockets.add(ws);
    const nonceS = b64u(crypto.getRandomValues(new Uint8Array(16)));
    let Ks: Uint8Array | null = null;
    const send = (f: unknown) => { try { ws.send(JSON.stringify(f)); } catch { /* closed */ } };
    ws.onClose(() => { this.sockets.delete(ws); });
    send({ t: "challenge", v: PROTOCOL_VERSION, nonceS });
    ws.onMessage(async (message) => {
      let f: any; try { f = JSON.parse(String(message)); } catch { return; }
      if (f?.t === "hello") { this.hellos.push(f); return; }
      if (f?.t === "ping") { send({ t: "pong" }); return; }
      if (f?.t === "vis") return;
      if (f?.t === "pair" && typeof f.nonceC === "string") {
        const S = this.secret;
        if (!S || f.proof !== pairProof(S, nonceS, f.nonceC, f.name)) { void ws.close({ code: 4409, reason: "pairing closed" }); return; }
        // The PC shows the same six digits; this demo PC confirms by itself after a moment.
        send({ t: "pairWait", compare: compareCode(S, nonceS, f.nonceC) });
        await new Promise((r) => setTimeout(r, 400));
        const device = `wk-device-${this.devices.size + 1}`;
        this.devices.set(device, deviceKey(S, nonceS, f.nonceC));
        this.pairings.push({ name: String(f.name) });
        this.secret = null;
        send({ t: "paired", device });
        void ws.close({ code: 4000, reason: "paired" });
        return;
      }
      if (f?.t === "auth" && typeof f.nonceC === "string") {
        const K = this.devices.get(f.device);
        if (!K || f.mac !== authMac(K, nonceS, f.nonceC)) { void ws.close({ code: 4401, reason: "bad auth" }); return; }
        Ks = sessionKey(K, nonceS, f.nonceC);
        const r = this.rights;
        send({ t: "ready", appVersion, tier: r.tier, scopes: r.scopes, secure: false, name: "Demo", layout: "wk-layout", haScripts: r.haScripts, pcActions: r.pcActions,
          pcControl: r.pcControl, discordControl: r.discordControl, agentApprovals: r.agentApprovals, files: r.files, mac: readyMac(K, nonceS, f.nonceC) });
        this.readies++;
        return;
      }
      if (typeof f?.id === "string" && typeof f.method === "string" && Ks) {
        const macOk = f.mac === commandMac(Ks, f.seq, f.method, f.a);
        let args: Record<string, unknown> = {};
        try { args = JSON.parse(f.a ?? "{}"); } catch { /* none */ }
        this.commands.push({ method: f.method, args, macOk });
        if (f.method === this.losesLinkWith) { this.losesLinkWith = null; void ws.close({ code: 1001, reason: "away" }); return; }
        if (!macOk) { send({ id: f.id, error: "Signatur falsch." }); return; }
        send({ id: f.id, ...(await this.answer(f.method, args)) });
      }
    });
  }
  private async answer(method: string, args: Record<string, unknown>): Promise<{ result?: unknown; error?: string }> {
    switch (method) {
      case "init": {
        const pc = await this.call("init", {});
        const r = (pc.result ?? {}) as Record<string, any>;
        return { result: { profile: this.profile, snapshot: previewSnapshot(this.changed(r.snapshot), this.rights.scopes), requests: [], notifications: [], version: appVersion,
          app: { version: appVersion, touch: true }, profileError: null, profileRecovered: null, layoutId: "wk-layout" } };
      }
      case "notifications.list": return { result: demoBundle().notifications.map((n) => ({ ...n, source: n.source ?? null })) };
      case "agents.requests": return this.rights.agentApprovals ? { result: this.requests } : { error: "Für dieses Gerät nicht freigegeben." };
      case "agents.decide": return { result: true };
      case "discord.action": return this.rights.discordControl && this.rights.tier !== "view" ? this.call(method, args) : { error: "Für dieses Gerät nicht freigegeben." };
      default: return this.call(method, args);
    }
  }
}

/** The showcase shim (showcase/shim.ts) as the demo PC's data: it wraps a bridge stand-in and answers every command with
 * the invented demo bundle; "init" gets an empty answer here and the shim puts the demo state into it. */
export function startShim() {
  const listeners = new Set<(e: { data: unknown }) => void>();
  const real = {
    addEventListener: (_: string, fn: (e: { data: unknown }) => void) => { listeners.add(fn); },
    removeEventListener: (_: string, fn: (e: { data: unknown }) => void) => { listeners.delete(fn); },
    postMessage: (m: { id: string; method: string }) => setTimeout(() => {
      const result = m.method === "init" ? { profile: null, snapshot: {}, notifications: [], requests: [], version: appVersion, app: { version: appVersion } } : true;
      for (const fn of [...listeners]) fn({ data: { id: m.id, result } });
    }, 5),
  };
  const win: Record<string, any> = { chrome: { webview: real } };
  const g = globalThis as Record<string, any>;
  const before = { window: g.window, setInterval: g.setInterval };
  const timers: ReturnType<typeof setInterval>[] = [];
  g.window = win;
  g.setInterval = (...a: Parameters<typeof setInterval>) => { const h = before.setInterval(...a); timers.push(h); return h; };
  try { installShim(demoBundle()); } finally { g.window = before.window; g.setInterval = before.setInterval; }
  const bridge = win.chrome.webview;
  const handlers: ((m: any) => void)[] = [];
  bridge.addEventListener("message", (e: { data: unknown }) => { for (const fn of handlers.slice()) fn(e.data); });
  return { post: (m: { id: string; method: string; args?: unknown }) => bridge.postMessage(m), on: (fn: (m: any) => void) => { handlers.push(fn); }, timers };
}

export function crockford(bytes: Uint8Array): string {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let bits = 0, value = 0, text = "";
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { bits -= 5; text += alphabet[(value >> bits) & 31]; }
    value &= (1 << bits) - 1;
  }
  return text.replace(/(.{4})(?=.)/g, "$1-");
}
