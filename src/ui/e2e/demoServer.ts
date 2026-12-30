// The built phone page (dist) and the demo PC behind it on 127.0.0.1, for a real browser that Playwright cannot route: Safari and
// the Home Screen app of the virtual iPhone (iphone.spec.ts; its own address for the PC's 127.0.0.1 is 10.0.2.2). The page gets
// one more script, which tells this server what stands where on the screen, in CSS pixels.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import type { Socket } from "node:net";
import type { DemoPc, DemoSocket } from "./demoPc";

export interface Box { left: number; top: number; right: number; bottom: number }
/** What the page says about itself. */
export interface Look {
  standalone: boolean; inner: [number, number]; screen: [number, number]; short: boolean; scrolls: boolean;
  safe: { top: number; right: number; bottom: number; left: number };
  page: "deck" | "pairing" | "guide" | "other";
  /** The room the cards share, and the cards in it (a page need not be full). */
  grid: Box | null; cards: Box | null; menu: Box | null; dots: Box | null; dot: Box | null; sheet: Box | null;
  heading: Box | null; code: (Box & { value: string }) | null; pair: Box | null; text: string;
  /** What the browser makes of the first card's blur: Safari may drop a value it does not take. */
  blur: string;
}

/** Runs in the page (serialised, so it uses nothing from this file). */
function probe() {
  const box = (el: Element | null | undefined) => {
    const r = el?.getBoundingClientRect();
    return r && r.width > 1 && r.height > 1 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
  };
  const one = (selector: string) => document.querySelector<HTMLElement>(selector);
  /** The page buttons as far as they are in sight: more than fit scroll in their row. */
  const dots = () => {
    const row = box(one(".page-dots")), first = box(one(".page-dots button:first-child")), last = box(one(".page-dots button:last-child"));
    return row && first && last ? { left: Math.max(row.left, first.left), top: first.top, right: Math.min(row.right, last.right), bottom: first.bottom } : null;
  };
  const look = () => {
    const edge = document.createElement("div");
    edge.style.cssText = "position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
    document.documentElement.append(edge);
    const s = getComputedStyle(edge), safe = { top: parseFloat(s.paddingTop), right: parseFloat(s.paddingRight), bottom: parseFloat(s.paddingBottom), left: parseFloat(s.paddingLeft) };
    edge.remove();
    const cards = [...document.querySelectorAll<HTMLElement>(".grid-stack-item[data-widget-kind]")].filter((el) => el.offsetParent).map((el) => box(el.querySelector(".grid-stack-item-content") ?? el)).filter((b) => b !== null);
    const field = one(".remote-pair form input[autocapitalize=characters]"), at = box(field);
    return {
      standalone: (navigator as Navigator & { standalone?: boolean }).standalone === true, inner: [innerWidth, innerHeight], screen: [screen.width, screen.height],
      short: document.documentElement.hasAttribute("data-short"), scrolls: document.documentElement.scrollHeight > innerHeight + 1, safe,
      page: one(".remote-guide") ? "guide" : one(".remote-pair") ? "pairing" : cards.length ? "deck" : "other",
      grid: box(one(".workspace .grid-stack")),
      cards: cards.length ? { left: Math.min(...cards.map((c) => c.left)), top: Math.min(...cards.map((c) => c.top)), right: Math.max(...cards.map((c) => c.right)), bottom: Math.max(...cards.map((c) => c.bottom)) } : null,
      menu: box(one(".remote-sheet-open")), dots: dots(),
      dot: box(one(".remote-dot")), sheet: box(one(".remote-sheet")), heading: box(one(".remote-pair h1")),
      code: at && field ? { ...at, value: (field as HTMLInputElement).value } : null, pair: box(one(".remote-pair form button[type=submit], .remote-pair form .primary-button:last-of-type")),
      text: document.body.innerText,
      blur: getComputedStyle(one(".widget.glass-surface") ?? document.body).getPropertyValue("-webkit-backdrop-filter"),
    };
  };
  let last = "";
  setInterval(() => { const now = JSON.stringify(look()); if (now !== last && navigator.sendBeacon("/look", now)) last = now; }, 400);
}

const types: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webmanifest": "application/manifest+json", ".png": "image/png",
  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".webp": "image/webp" };

/** The text frames of one socket (RFC 6455): all the phone page sends. A phone's frames are masked, the server's never. */
function socketOf(socket: Socket): DemoSocket {
  const heard: ((message: string) => unknown)[] = [], gone: (() => unknown)[] = [];
  let bytes = Buffer.alloc(0), text = Buffer.alloc(0), over = false;
  const frame = (kind: number, body: Buffer) => {
    const long = body.length > 65_535 ? 8 : body.length > 125 ? 2 : 0, head = Buffer.alloc(2 + long);
    head[0] = 0x80 | kind;
    head[1] = long === 8 ? 127 : long === 2 ? 126 : body.length;
    if (long === 2) head.writeUInt16BE(body.length, 2); else if (long === 8) head.writeBigUInt64BE(BigInt(body.length), 2);
    if (!socket.destroyed) socket.write(Buffer.concat([head, body]));
  };
  const end = () => { if (over) return; over = true; for (const fn of gone) fn(); socket.destroy(); };
  socket.on("close", end);
  socket.on("error", end);
  socket.on("data", (chunk: Buffer) => {
    bytes = Buffer.concat([bytes, chunk]);
    for (;;) {
      if (bytes.length < 2) return;
      const kind = bytes[0] & 15, whole = (bytes[0] & 0x80) !== 0, short = bytes[1] & 127, from = 2 + (short === 127 ? 8 : short === 126 ? 2 : 0) + 4;
      if (bytes.length < from) return;
      const size = short === 127 ? Number(bytes.readBigUInt64BE(2)) : short === 126 ? bytes.readUInt16BE(2) : short;
      if (bytes.length < from + size) return;
      const mask = bytes.subarray(from - 4, from), body = Buffer.from(bytes.subarray(from, from + size).map((byte, i) => byte ^ mask[i % 4]));
      bytes = bytes.subarray(from + size);
      if (kind === 8) { frame(8, body.subarray(0, 2)); end(); return; }
      if (kind === 9) { frame(10, body); continue; }
      if (kind > 2) continue;
      text = Buffer.concat([text, body]);
      if (!whole) continue;
      const message = text.toString("utf8");
      text = Buffer.alloc(0);
      for (const fn of heard) fn(message);
    }
  });
  return {
    send: (message) => frame(1, Buffer.from(message)),
    close: async ({ code = 1000, reason = "" } = {}) => { const body = Buffer.alloc(2 + Buffer.byteLength(reason)); body.writeUInt16BE(code, 0); body.write(reason, 2); frame(8, body); setTimeout(end, 200); },
    onMessage: (fn) => { heard.push(fn); }, onClose: (fn) => { gone.push(fn); },
  };
}

export class DemoServer {
  /** Everything the page said since the last `forget`. */
  looks: Look[] = [];
  private server: http.Server;
  private open = new Set<Socket>();
  readonly port: number;
  constructor(pc: DemoPc, port: number, dist = path.resolve("dist")) {
    this.port = port;
    this.server = http.createServer(async (request, response) => {
      const { pathname } = new URL(request.url ?? "/", "http://demo");
      if (request.method === "POST" && pathname === "/look") {
        const parts: Buffer[] = [];
        for await (const part of request) parts.push(part as Buffer);
        this.looks.push(JSON.parse(Buffer.concat(parts).toString("utf8")) as Look);
        response.writeHead(204).end();
        return;
      }
      if (pathname === "/look.js") { response.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store" }).end(`(${probe.toString()})();`); return; }
      const page = pathname === "/", file = path.join(dist, page ? "remote.html" : decodeURIComponent(pathname));
      if (!file.startsWith(dist + path.sep) || !existsSync(file)) { response.writeHead(404).end(); return; }
      const body = await fs.readFile(file);
      response.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" })
        .end(page ? body.toString("utf8").replace("</head>", '<script src="/look.js" defer></script></head>') : body);
    });
    this.server.on("connection", (socket) => { this.open.add(socket); socket.on("close", () => this.open.delete(socket)); });
    this.server.on("upgrade", (request, socket) => {
      if (request.url !== "/ws" || !request.headers["sec-websocket-key"]) { socket.destroy(); return; }
      const accept = createHash("sha1").update(`${request.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
      socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
      pc.attach(socketOf(socket as Socket));
    });
  }
  /** Only on this PC: the emulator reaches it over its own network, nothing else does. */
  start = () => new Promise<void>((resolve, reject) => { this.server.once("error", reject); this.server.listen(this.port, "127.0.0.1", () => resolve()); });
  stop = () => new Promise<void>((resolve) => { for (const socket of this.open) socket.destroy(); this.server.close(() => resolve()); });
  forget() { this.looks = []; }
}
