// Photos and files to the PC: the phone page's own sending client (src/remote/send) against the REAL server, in Chromium (the
// Android app) and WebKit (iPhone, iPad), with real files from the disk picked through a file input. The server is the one of
// the host tests (tests/EmberDeck.Tests/RemoteUploadBench.cs) on 127.0.0.1 with a folder of its own; it cuts the network, takes
// the right away, fills the drive or starts EmberDeck anew when told. Compared is always what lies in the folder afterwards.
// Opt-in, because it starts the .NET tests (build them first):
//   $env:EMBERDECK_E2E_SEND = '9460'; npx playwright test e2e/send-server.spec.ts      (this port and the next one)
import { test, expect, chromium, webkit, type Browser, type BrowserContext, type CDPSession, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { build } from "vite";
import type { Bench } from "./sendClient";

const port = Number(process.env.EMBERDECK_E2E_SEND ?? 0);
const origin = `http://127.0.0.1:${port}`;
const root = path.resolve("../..");
declare const window: Window & { bench: Bench };

test.skip(!port, "Opt-in: build the .NET tests, then set EMBERDECK_E2E_SEND to a free port.");

let server: ChildProcess, socket: net.Socket | undefined, folder: string, script: string, files: Record<string, { path: string; size: number; sha256: string }>;
let tell: (line: string) => Promise<Record<string, unknown>>;
const received = async () => (await tell("files")).files as { name: string; sha256: string | null }[];
const MB = 1024 * 1024;
/** Runs in the page: Safari on a home network's address, where a socket never opens and never fails. */
const noSocket = () => { Object.assign(window, { hangs: true, WebSocket: class { close() { /* hangs for ever */ } send() { /* never open */ } } }); };

test.beforeAll(async () => {
  if (!port) return;
  test.setTimeout(180_000);
  // The files: a pattern that differs in every piece.
  folder = await fs.mkdtemp(path.join(os.tmpdir(), "emberdeck-send-"));
  files = {};
  for (const [name, size] of [["Notiz.txt", 10], ["leer.txt", 0], ["IMG_0001.jpg", 3_200_123], ["Film.mp4", 200 * MB + 12_345]] as const) {
    const bytes = Buffer.alloc(size);
    for (let at = 0; at + 4 <= size; at += 4) bytes.writeUInt32LE((at * 2_654_435_761 + size) >>> 0, at);
    const file = path.join(folder, name);
    await fs.writeFile(file, bytes);
    files[name] = { path: file, size, sha256: createHash("sha256").update(bytes).digest("base64url") };
  }
  const bundle = await build({ configFile: false, logLevel: "error", define: { __APP_VERSION__: '""', "process.env.NODE_ENV": '"production"' }, build: { write: false, minify: false, lib: { entry: path.resolve("e2e/sendClient.ts"), formats: ["iife"], name: "sendClient" } } });
  const { output } = (Array.isArray(bundle) ? bundle[0] : bundle) as { output: { code?: string }[] };
  script = output.find((o) => o.code !== undefined)!.code!;

  server = spawn("dotnet", ["test", path.join(root, "tests/EmberDeck.Tests/EmberDeck.Tests.csproj"), "--no-build", "--nologo", "--filter", "FullyQualifiedName~RemoteUploadBench"],
    { env: { ...process.env, EMBERDECK_SEND_BENCH: String(port) }, stdio: "ignore", windowsHide: true });
  const line = socket = await connect();
  const answers: ((line: string) => void)[] = [];
  createInterface({ input: line }).on("line", (said) => answers.shift()?.(said));
  tell = (what) => new Promise((resolve) => { answers.push((answer) => resolve(JSON.parse(answer) as Record<string, unknown>)); line.write(what + "\n"); });
});
/** The bench opens its port once its server runs, and takes one connection. */
async function connect(): Promise<net.Socket> {
  for (let tries = 0; tries < 300; tries++) {
    const socket = await new Promise<net.Socket | null>((resolve) => { const s = net.connect(port + 1, "127.0.0.1", () => resolve(s)); s.on("error", () => resolve(null)); });
    if (socket) return socket;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("The bench did not start: build tests/EmberDeck.Tests first.");
}
test.afterAll(async () => {
  if (!port) return;
  // The bench ends with this connection and takes its folder along.
  const ended = new Promise((resolve) => { server.once("exit", resolve); setTimeout(resolve, 20_000); });
  socket?.destroy();
  await ended;
  if (folder) await fs.rm(folder, { recursive: true, force: true });
});

for (const [name, engine] of [["Chromium", chromium], ["WebKit", webkit]] as const) test.describe(name, () => {
  let browser: Browser, context: BrowserContext, page: Page;
  test.beforeAll(async () => { if (port) browser = await engine.launch(); });
  test.afterAll(async () => { await browser?.close(); });

  async function open(init?: () => void) {
    await tell("right on");
    await tell(`free ${100 * 1024 * MB}`);
    if ((await received()).length) await tell("clear");
    context = await browser.newContext();
    // The page is put in from here, so Chromium does not take it for one of this server and blocks its socket. The real one is.
    if (name === "Chromium") await context.grantPermissions(["local-network-access"], { origin });
    page = await context.newPage();
    page.on("pageerror", (error) => console.log(`${name}: ${error.message}`));
    if (init) await page.addInitScript(init);
    await load();
  }
  /** The page starts, or starts again (the tab keeps what it has noted). */
  async function load() {
    const key = createHash("sha256").update("send bench").digest("base64url");
    await page.route(`${origin}/`, (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><script type="application/json" id="key">{"device":"dev-BBBBBBBBBBBBBBBBBBBB","key":"${key}"}</script><input type="file" multiple><script src="/client.js"></script>` }));
    await page.route(`${origin}/client.js`, (route) => route.fulfill({ contentType: "text/javascript", body: script }));
    await page.goto(`${origin}/`);
    await expect.poll(() => page.evaluate(() => window.bench.link.get().state), { timeout: 20_000 }).toBe("open");
    // (Every way there is: the socket, but for the test without one. Pages that only have HTTP leave a session behind for 30 s.)
    if (!await page.evaluate(() => "hangs" in window)) expect(await page.evaluate(() => window.bench.link.transport.kind)).toBe("socket");
    // From here on nothing stands between the page and the server (a route would hand every piece through this process).
    await page.unrouteAll();
  }
  test.afterEach(async () => { await context?.close(); });

  const pick = (...names: string[]) => page.setInputFiles("input", names.map((n) => files[n].path));
  const rows = () => page.evaluate(() => window.bench.queue.get().rows.map(({ name, state, why, phase, savedAs, sent }) => ({ name, state, why, phase, savedAs, sent })));
  const over = (timeout = 100_000) => expect.poll(() => page.evaluate(() => window.bench.queue.get().busy), { timeout, intervals: [100] }).toBe(false);
  const sentBeyond = (bytes: number) => expect.poll(() => page.evaluate(() => window.bench.queue.get().rows[0].sent), { timeout: 60_000, intervals: [20] }).toBeGreaterThan(bytes);
  const whole = (...names: [string, string][]) => names.map(([as, from]) => ({ name: as, sha256: files[from].sha256 }));

  test("several files arrive whole, one after the other; the same name again gets a number", async () => {
    await open();
    await pick("Notiz.txt", "leer.txt", "IMG_0001.jpg");
    await over();
    await pick("IMG_0001.jpg");
    await over();
    expect((await rows())[0]).toMatchObject({ state: "saved", savedAs: "IMG_0001 (2).jpg" });
    expect(await received()).toEqual(whole(["IMG_0001 (2).jpg", "IMG_0001.jpg"], ["IMG_0001.jpg", "IMG_0001.jpg"], ["Notiz.txt", "Notiz.txt"], ["leer.txt", "leer.txt"]));
  });

  test("200 MB arrive whole while the page keeps drawing", async () => {
    await open();
    await page.evaluate(() => { window.bench.frames.longest = window.bench.frames.late = 0; });
    const start = Date.now();
    await pick("Film.mp4");
    await over();
    const seconds = (Date.now() - start) / 1000, { longest, late } = await page.evaluate(() => window.bench.frames);
    console.log(`${name}: 200 MB in ${seconds.toFixed(1)} s (${(200 / seconds).toFixed(0)} MB/s), longest gap between two pictures ${longest.toFixed(0)} ms, ${late} over 50 ms`);
    expect(await received()).toEqual(whole(["Film.mp4", "Film.mp4"]));
  });

  for (const way of ["the socket", "HTTP alone"]) test(`a hundred small photos at once arrive without a stop (${way})`, async () => {
    test.setTimeout(400_000);
    if (process.env.EMBERDECK_SEND_NO_LIMIT) await tell("refill 100");
    await open(way === "the socket" ? undefined : noSocket);
    const many = Array.from({ length: 100 }, (_, i) => ({ name: `IMG_${1000 + i}.jpg`, mimeType: "image/jpeg", buffer: Buffer.alloc(5_000, i + 1) }));
    const start = Date.now();
    await page.setInputFiles("input", many);
    await over(300_000);
    const seconds = (Date.now() - start) / 1000, asked = await page.evaluate(() => window.bench.asked), slow = asked.filter((a) => a.ms > 1_000), lost = asked.filter((a) => a.outcome !== "answered");
    console.log(`${name}, ${way}: 100 files of 5 KB in ${seconds.toFixed(1)} s, ${asked.length} commands, ${lost.length} without an answer, slow ones: ${slow.map((a) => `${asked.indexOf(a) + 1}. ${a.method} ${a.ms} ms ${a.outcome}`).join(", ") || "none"}`);
    expect((await rows()).filter((row) => row.state !== "saved")).toEqual([]);
    expect((await received()).map((file) => file.sha256)).toEqual(many.map((file) => createHash("sha256").update(file.buffer).digest("base64url")));
    expect(lost).toEqual([]);
    expect(seconds).toBeLessThan(30);
  });

  test("the network goes in the middle: it waits, goes on where it was, and nothing is sent twice but the piece in between", async () => {
    await open();
    await pick("Film.mp4");
    await sentBeyond(40 * MB);
    await tell("cut 4000");
    await expect.poll(async () => (await rows())[0].phase).toBe("link");
    await over();
    expect((await rows())[0]).toMatchObject({ state: "saved" });
    expect(await received()).toEqual(whole(["Film.mp4", "Film.mp4"]));
    const pieces = await page.evaluate(() => window.bench.pieces);
    expect(pieces.length).toBeLessThanOrEqual(Math.ceil(files["Film.mp4"].size / 262_144) + 3);
  });

  test("EmberDeck is started anew in the middle: the file starts over by itself", async () => {
    await open();
    await pick("Film.mp4", "Notiz.txt");
    await sentBeyond(20 * MB);
    await tell("restart");
    await over();
    expect((await rows()).map((row) => row.state)).toEqual(["saved", "saved"]);
    expect(await received()).toEqual(whole(["Film.mp4", "Film.mp4"], ["Notiz.txt", "Notiz.txt"]));
  });

  test("the page is loaded anew in the middle: it says how many are there, and when all is picked again nothing arrives twice", async () => {
    await open();
    await pick("Notiz.txt", "IMG_0001.jpg", "Film.mp4", "leer.txt");
    await expect.poll(() => page.evaluate(() => window.bench.queue.get().rows[2]?.sent ?? 0), { timeout: 60_000, intervals: [20] }).toBeGreaterThan(5 * MB);
    await load();
    expect(await page.evaluate(() => window.bench.queue.get().reloaded)).toEqual({ total: 4, saved: 2 });
    // The PC hears that nothing more comes for the one in the middle.
    await expect.poll(async () => (await tell("files")).files, { timeout: 20_000 }).toHaveLength(2);
    await pick("Film.mp4", "leer.txt", "IMG_0001.jpg", "Notiz.txt");
    await over();
    expect(await page.evaluate(() => window.bench.queue.get().rows.map(({ name, state, before }) => ({ name, state, before })))).toEqual([
      { name: "Film.mp4", state: "saved", before: false }, { name: "leer.txt", state: "saved", before: false }, { name: "IMG_0001.jpg", state: "saved", before: true }, { name: "Notiz.txt", state: "saved", before: true }]);
    expect(await received()).toEqual(whole(["Film.mp4", "Film.mp4"], ["IMG_0001.jpg", "IMG_0001.jpg"], ["Notiz.txt", "Notiz.txt"], ["leer.txt", "leer.txt"]));
  });

  test("cancelled in the middle: nothing of it stays on the PC, and the next file goes on", async () => {
    await open();
    await pick("Film.mp4", "Notiz.txt");
    await sentBeyond(10 * MB);
    await page.evaluate(() => { const { queue } = window.bench; queue.cancel(queue.get().rows[0].id); });
    await over();
    expect((await rows()).map((row) => row.state)).toEqual(["cancelled", "saved"]);
    expect(await received()).toEqual(whole(["Notiz.txt", "Notiz.txt"]));
  });

  test("the right is taken away in the middle: all stop, nothing stays; given back, it goes", async () => {
    await open();
    await pick("Film.mp4", "Notiz.txt");
    await sentBeyond(10 * MB);
    await tell("right off");
    await over();
    expect((await rows()).map((row) => `${row.state} ${row.why}`)).toEqual(["failed refused", "failed refused"]);
    expect(await received()).toEqual([]);
    await tell("right on");
    await page.evaluate(() => window.bench.queue.again());
    await over();
    expect(await received()).toEqual(whole(["Film.mp4", "Film.mp4"], ["Notiz.txt", "Notiz.txt"]));
  });

  test("the PC's drive is full, at the start and in the middle: said as it is, and nothing half stays", async () => {
    await open();
    await tell(`free ${1024 * MB + 5 * MB}`);
    await pick("Notiz.txt", "Film.mp4", "IMG_0001.jpg");
    await over();
    expect((await rows()).map((row) => `${row.state} ${row.why}`)).toEqual(["saved null", "failed space", "failed space"]);
    await tell(`free ${2048 * MB}`);
    await page.evaluate(() => window.bench.queue.again());
    await expect.poll(() => page.evaluate(() => window.bench.queue.get().rows[1].sent), { timeout: 60_000, intervals: [20] }).toBeGreaterThan(10 * MB);
    await tell(`free ${1024 * MB}`);
    await over();
    expect((await rows()).map((row) => `${row.state} ${row.why}`)).toEqual(["saved null", "failed space", "failed space"]);
    expect(await received()).toEqual(whole(["Notiz.txt", "Notiz.txt"]));
  });

  test("the page sleeps: nothing goes out meanwhile, then it goes on", async () => {
    await open();
    await pick("Film.mp4");
    await sentBeyond(10 * MB);
    const sleep = (state: "hidden" | "visible") => page.evaluate((s) => { Object.defineProperty(document, "visibilityState", { value: s, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, state);
    await sleep("hidden");
    await page.waitForTimeout(500);
    const before = await page.evaluate(() => window.bench.pieces.length);
    await page.waitForTimeout(2_000);
    expect(await page.evaluate(() => window.bench.pieces.length)).toBe(before);
    await sleep("visible");
    await over();
    expect(await received()).toEqual(whole(["Film.mp4", "Film.mp4"]));
  });

  test("over HTTP alone, while Safari's socket hangs", async () => {
    test.setTimeout(120_000);
    await open(noSocket);
    expect(await page.evaluate(() => window.bench.link.transport.kind)).toBe("http");
    await pick("IMG_0001.jpg", "Film.mp4");
    await sentBeyond(3 * MB);
    await tell("cut 500");
    await over();
    expect(await received()).toEqual(whole(["Film.mp4", "Film.mp4"], ["IMG_0001.jpg", "IMG_0001.jpg"]));
  });

  if (name === "Chromium") test("on a phone with a sixth of this PC's speed the page still draws", async () => {
    test.setTimeout(240_000);
    await open();
    const cdp: CDPSession = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    await page.evaluate(() => { window.bench.frames.longest = window.bench.frames.late = 0; });
    const start = Date.now();
    await pick("Film.mp4");
    await over(200_000);
    const seconds = (Date.now() - start) / 1000, { longest, late } = await page.evaluate(() => window.bench.frames);
    console.log(`Chromium, six times slower: 200 MB in ${seconds.toFixed(1)} s (${(200 / seconds).toFixed(0)} MB/s), longest gap between two pictures ${longest.toFixed(0)} ms, ${late} over 50 ms`);
    // (None on a quiet PC; one a second is far from what a finger notices, and leaves room for a busy one.)
    expect(late).toBeLessThan(seconds);
    expect(await received()).toEqual(whole(["Film.mp4", "Film.mp4"]));
  });
});
