// Drives the virtual iPhone of the iPhone check (scripts/iphone/Test-IPhone.ps1, e2e/iphone.spec.ts). The emulator listens on
// one port of 127.0.0.1; a connection starts with "CONNECT 1339" and then carries one HTTP request to the control service in
// iOS. In the first minutes after a start iOS refuses some calls for a moment (no display yet, another app comes to the front),
// so everything that only looks is asked again until it is there.
import net from "node:net";
import fs from "node:fs/promises";

export interface Part { label: string; value: string; identifier: string; x: number; y: number; frame: { x: number; y: number; width: number; height: number } }
export const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

/** The body of an HTTP answer once all of it is there, or null. */
export function wholeBody(bytes: Buffer): string | null {
  const at = bytes.indexOf("\r\n\r\n");
  if (at < 0) return null;
  const head = bytes.subarray(0, at).toString("latin1"), body = bytes.subarray(at + 4);
  const length = /^content-length: *(\d+)/im.exec(head)?.[1];
  if (length !== undefined) return body.length >= Number(length) ? body.subarray(0, Number(length)).toString("utf8") : null;
  if (!/^transfer-encoding: *chunked/im.test(head)) return null;
  const parts: Buffer[] = [];
  for (let p = 0; ;) {
    const end = body.indexOf("\r\n", p);
    if (end < 0) return null;
    const size = parseInt(body.subarray(p, end).toString("latin1"), 16);
    if (size === 0) return Buffer.concat(parts).toString("utf8");
    if (!(size > 0) || body.length < end + 2 + size + 2) return null;
    parts.push(body.subarray(end + 2, end + 2 + size));
    p = end + 4 + size;
  }
}

export class IPhone {
  private readonly port: number;
  constructor(port: number) { this.port = port; }

  /** One call. The service keeps the connection open after its answer, so the answer's own length ends it. */
  call<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}, ms = 12_000): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const socket = net.connect(this.port, "127.0.0.1");
      let bytes = Buffer.alloc(0), open = false;
      const end = (error?: Error, result?: T) => { clearTimeout(limit); socket.destroy(); if (error) reject(error); else resolve(result as T); };
      const limit = setTimeout(() => end(new Error(`${method}: no answer within ${ms} ms`)), ms);
      socket.on("error", (e) => end(new Error(`${method}: ${e.message}`)));
      socket.on("close", () => end(new Error(`${method}: the connection closed without an answer`)));
      socket.on("connect", () => socket.write("CONNECT 1339\n"));
      socket.on("data", (chunk: Buffer) => {
        bytes = Buffer.concat([bytes, chunk]);
        if (!open) {
          const line = bytes.indexOf("\n");
          if (line < 0) return;
          if (!bytes.subarray(0, line).toString("latin1").startsWith("OK")) { end(new Error(`${method}: iOS does not take the connection yet`)); return; }
          open = true;
          bytes = bytes.subarray(line + 1);
          const body = Buffer.from(JSON.stringify({ method, params, id: 1 }));
          socket.write(Buffer.concat([Buffer.from(`POST /v1/rpc HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n`), body]));
        }
        const text = wholeBody(bytes);
        if (text === null) return;
        try {
          const answer = JSON.parse(text) as { error?: { code?: string; message?: string }; result?: T };
          end(answer.error ? new Error(`${method}: ${answer.error.code}: ${answer.error.message}`) : undefined, answer.result ?? (answer as T));
        } catch { end(new Error(`${method}: an answer that is no JSON`)); }
      });
    });
  }

  /** Asks again until `look` gives something, at most `ms`; the last reason is part of the error. */
  async until<T>(what: string, look: () => Promise<T | null | undefined | false>, ms = 30_000, every = 600): Promise<T> {
    let reason = "";
    for (const end = Date.now() + ms; Date.now() < end; await sleep(every)) {
      try { const found = await look(); if (found) return found; reason = ""; } catch (e) { reason = ` (${(e as Error).message})`; }
    }
    throw new Error(`Not on the iPhone within ${Math.round(ms / 1000)} s: ${what}${reason}`);
  }

  parts = async (): Promise<Part[]> => (await this.call<{ elements: Part[] }>("ui.tree", { visible_only: true })).elements;
  /** The first part whose name, value or identifier matches, on the screen. */
  find = async (name: RegExp): Promise<Part | undefined> => (await this.parts()).find((p) => p.x > 0 && p.x < 2000 && [p.label, p.value, p.identifier].some((s) => name.test(s ?? "")));
  see = (name: RegExp, ms?: number) => this.until(`${name}`, () => this.find(name), ms);
  /** A tap is sent once (a second one would hit what came after it); only a refused one is sent again. */
  tap = (x: number, y: number) => this.until(`a tap at ${Math.round(x)},${Math.round(y)}`, async () => { await this.call("input.tap", { x, y }); return true; });
  async press(name: RegExp, ms?: number) { const part = await this.see(name, ms); await this.tap(part.x, part.y); return part; }
  /** Taps an entry of the share sheet until `next` is there. iOS counts the places in that sheet from the sheet's own corner: folded
   * up it hangs 9 px off the sides and the bottom of the screen, with 15 px below its last row; opened it fills the screen
   * below the status bar. */
  async pressInSheet(name: RegExp, next: RegExp) {
    const { width, height } = await this.screen();
    for (let tries = 0; tries < 3; tries++) {
      const parts = await this.until(`${name}`, async () => { const all = await this.parts(); return all.some((p) => name.test(p.label)) && all; });
      const entry = parts.find((p) => name.test(p.label) && p.frame.height > 40) ?? parts.find((p) => name.test(p.label))!;
      const end = Math.max(...parts.map((p) => p.frame.y + p.frame.height)), folded = parts.every((p) => p.frame.x + p.frame.width < width - 8) && end < height * .7;
      await this.tap(entry.x + (folded ? 9 : 0), folded ? entry.y + height - 9 - 15 - end : entry.y + 60);
      if (await this.see(next, 8_000).catch(() => null)) return;
    }
    throw new Error(`${name} did not lead to ${next}`);
  }
  type = (text: string) => this.call("input.paste", { text });

  async screen(): Promise<{ width: number; height: number; scale: number }> { return this.until("a screen", () => this.call<{ width: number; height: number; scale: number }>("device.screen"), 60_000); }
  async picture(file: string) {
    const { data } = await this.until("a screenshot", () => this.call<{ data: string }>("screen.screenshot", {}, 20_000));
    await fs.writeFile(file, Buffer.from(data, "base64"));
  }

  front = async () => (await this.call<{ bundle_id?: string }>("apps.foreground")).bundle_id ?? "";
  /** Safari with this address, in front and answering: right after a start iOS sometimes opens it only the second time. */
  /** After a start: the Home Screen is drawn long before iOS says what is on it, and it may stand on the lock screen. Ready is an
   * iPhone that names its icons twice in a row. */
  async ready(ms = 300_000) {
    let good = 0;
    await this.until("an iPhone that is ready", async () => {
      await this.call("screen.unlock").catch(() => undefined);
      await this.call("input.button", { name: "home" });
      await sleep(2500);
      good = (await this.parts().catch(() => [])).length > 10 ? good + 1 : 0;
      return good >= 2;
    }, ms, 1500);
  }
  open = (url: string) => this.until(`Safari with ${url.replace(/#.*/, "")}`, async () => {
    await this.call("apps.open_url", { url, bundle_id: "com.apple.mobilesafari" });
    for (let look = 0; look < 12; look++) { await sleep(800); if (await this.front() === "com.apple.mobilesafari" && await this.find(/^MoreMenuButton$|^TabOverviewButton$/).catch(() => null)) return true; }
    await this.call("input.button", { name: "home" });
    await sleep(1500);
    return false;
  }, 90_000);
  /** The Home Screen, with no web app running behind it, so the next start is a fresh one. */
  async home() {
    await this.until("the Home Screen", async () => { await this.call("input.button", { name: "home" }); return true; });
    await sleep(1500);
    await this.call("apps.terminate", { bundle_id: "com.apple.webapp" }).catch(() => undefined); // none ran
    await sleep(1000);
  }
  /** The icon of a web app, on whichever page of the Home Screen it lies; undefined: there is none. */
  async icon(name: string): Promise<Part | undefined> {
    const { width, height } = await this.screen();
    for (let page = 0; page < 5; page++) {
      const parts = await this.until("the icons", async () => { const all = await this.parts(); return all.length > 3 && all; });
      const icon = parts.find((p) => p.label === name && p.x > 0 && p.x < width && p.y > 0);
      if (icon) return icon;
      await this.call("input.swipe", { from: [width * .88, height / 2], to: [width * .1, height / 2], seconds: .25 }).catch(() => undefined);
      await sleep(1300);
    }
    return undefined;
  }
}
