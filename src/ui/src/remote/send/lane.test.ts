// What sending photos and files needs from the phone page's link (httpTransport.ts createDeviceTransport): commands with the
// contract's three outcomes – answered, refused by the PC, lost –, the session that signs the pieces, and a look for the PC at
// home. A lost link must never read like a refusal: the person would be told that the device may not send files.
// Invented values only: 192.0.2.10 stands for the PC at home, 198.51.100.7 for the way on the road.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDeviceTransport, HOME_EVERY_MS, OTHER_WAY_MS, type DeviceTransport, type DeviceTransportOptions, type FetchLike, type ReaderLike } from "../httpTransport";
import vector from "../protocol-vector-v1.json";
import { b64u, fromB64u, readyMac, sessionKey, uploadKey } from "../protocol";
import type { SocketLike } from "../socketTransport";
import type { TransportState } from "../../transportTypes";

const HOME = "ws://192.0.2.10:47823/ws", ROAD = "ws://198.51.100.7:47823/ws";
const K = fromB64u(vector.deviceKey);
const UPLOAD = "QEFCQ0RFRkdISUpLTE1OTw";

type Frame = Record<string, unknown>;
class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;
  sent: Frame[] = [];
  gone = false;
  /** Signed in, and the PC answers the page's pings. */
  up = false;
  constructor(public url: string) { FakeSocket.all.push(this); }
  send(data: string) {
    const frame = JSON.parse(data) as Frame;
    this.sent.push(frame);
    if (this.up && frame.t === "ping") queueMicrotask(() => this.say({ t: "pong" }));
  }
  close() { this.gone = true; }
  say(frame: unknown) { this.onmessage?.({ data: JSON.stringify(frame) }); }
  end(code = 1006) { this.gone = true; this.onclose?.({ code }); }
  nonceS = "";
  signIn(nonceS = vector.nonceS) {
    this.nonceS = nonceS;
    this.say({ t: "challenge", v: 1, nonceS });
    this.say({ t: "ready", tier: "launch", scopes: [], secure: false, layout: null, files: true, appVersion: "9.9.9", mac: readyMac(K, nonceS, this.nonceC) });
    this.up = true;
  }
  get nonceC() { return this.sent.find((f) => f.t === "auth")!.nonceC as string; }
  /** The key the PC expects an upload's pieces to be signed with, on this link. */
  key(upload = UPLOAD) { return b64u(uploadKey(sessionKey(K, this.nonceS, this.nonceC), upload)); }
  asked(method: string) { return this.sent.filter((f) => f.method === method); }
  answer(method: string, body: Frame) { this.say({ id: this.asked(method).at(-1)!.id, result: null, error: null, ...body }); }
}
const live = (url: string) => FakeSocket.all.filter((s) => s.url === url && !s.gone);
const later = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const noHttp: FetchLike = () => Promise.reject(new TypeError("Failed to fetch"));

let visibility: "visible" | "hidden", shown: Set<() => void>;
const turn = (to: "visible" | "hidden") => { visibility = to; for (const fn of [...shown]) fn(); };

let transport: DeviceTransport, states: TransportState[], messages: unknown[];
function start(options: Partial<DeviceTransportOptions> = {}) {
  states = []; messages = [];
  transport = createDeviceTransport(HOME, { device: "dev-AAAAAAAA", key: vector.deviceKey }, {
    WebSocketImpl: FakeSocket, fetchImpl: noHttp, backoff: () => 1000, pageVersion: "9.9.9", form: "phone", road: () => [ROAD], ...options,
  });
  transport.onState((s) => states.push(s));
  transport.onMessage((m) => messages.push(m));
}
async function atHome(options: Partial<DeviceTransportOptions> = {}) {
  start(options);
  await later(0);
  live(HOME)[0].signIn();
  return live(HOME)[0];
}

beforeEach(() => {
  FakeSocket.all = [];
  visibility = "visible";
  shown = new Set();
  vi.useFakeTimers();
  vi.stubGlobal("document", { get visibilityState() { return visibility; }, addEventListener: (_: string, fn: () => void) => { shown.add(fn); }, removeEventListener: (_: string, fn: () => void) => { shown.delete(fn); } });
});
afterEach(() => { transport.close(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("asking the PC", () => {
  it("is answered, with the session whose key signs the upload's pieces", async () => {
    const pc = await atHome();
    const asked = transport.ask("files.status", { upload: UPLOAD });
    expect(pc.asked("files.status")[0]).toMatchObject({ method: "files.status", a: JSON.stringify({ upload: UPLOAD }) });
    pc.answer("files.status", { result: { next: 0 } });
    const answer = await asked;
    expect(answer).toMatchObject({ outcome: "answered", result: { next: 0 } });
    if (answer.outcome !== "answered") return;
    expect(b64u(answer.session.uploadKey(UPLOAD))).toBe(pc.key());
    expect(transport.session()).toBe(answer.session);
    // Its answers are no business of the bridge.
    expect(messages).toEqual([]);
  });

  it("gives away no more of the session's key than the key of an upload", async () => {
    await atHome();
    const session = transport.session()!;
    expect(Object.keys(session)).toEqual(["uploadKey"]);
    expect(Object.values(session).every((value) => typeof value === "function")).toBe(true);
  });

  it("a word of the contract is an answer, only the PC's own error is a refusal", async () => {
    const pc = await atHome();
    const busy = transport.ask("files.begin", { name: "a", size: 1 });
    pc.answer("files.begin", { result: { error: "busy" } });
    expect(await busy).toMatchObject({ outcome: "answered", result: { error: "busy" } });
    const refused = transport.ask("files.begin", { name: "a", size: 1 });
    pc.answer("files.begin", { error: "Für dieses Gerät nicht freigegeben." });
    expect(await refused).toEqual({ outcome: "refused" });
  });

  it("is lost at once without an open link, and nothing goes out later", async () => {
    start();
    expect(await transport.ask("files.begin", { name: "a", size: 1 })).toEqual({ outcome: "lost" });
    await later(0);
    live(HOME)[0].signIn();
    await later(1000);
    expect(live(HOME)[0].asked("files.begin")).toEqual([]);
  });

  it("is lost, not refused, when the link goes down before the answer", async () => {
    const pc = await atHome();
    const asked = transport.ask("files.end", { upload: UPLOAD, sha256: "" });
    pc.end();
    expect(await asked).toEqual({ outcome: "lost" });
    expect(messages).toEqual([]);
  });

  it("is lost after 90 s without an answer, and a late one changes nothing", async () => {
    const pc = await atHome();
    let answer: unknown = null;
    void transport.ask("files.end", { upload: UPLOAD, sha256: "" }).then((a) => { answer = a; });
    // The link itself lives: the PC only never answers this one.
    await later(89_000);
    expect(answer).toBeNull();
    await later(1_100);
    expect(answer).toEqual({ outcome: "lost" });
    pc.answer("files.end", { result: { name: "a.jpg" } });
    await later(0);
    expect(answer).toEqual({ outcome: "lost" });
  });

  it("is lost when the transport closes", async () => {
    await atHome();
    const asked = transport.ask("files.status", { upload: UPLOAD });
    transport.close();
    expect(await asked).toEqual({ outcome: "lost" });
  });
});

/** Whoever still holds the session after `end` gets no key of it. */
function endsWith(end: () => void) {
  const session = transport.session()!, key = b64u(session.uploadKey(UPLOAD));
  expect(b64u(session.uploadKey(UPLOAD))).toBe(key);
  end();
  const after = [session.uploadKey(UPLOAD), session.uploadKey(UPLOAD)].map(b64u);
  // Not the key, and not one that anybody could know (one made of a wiped key, all zeros): with it a "saved" could be forged.
  expect(after).not.toContain(key);
  expect(after).not.toContain(b64u(uploadKey(new Uint8Array(32), UPLOAD)));
  expect(after[0]).not.toBe(after[1]);
}

describe("no faster than the PC takes it", () => {
  /** The PC's own count (RemoteServer.CommandGate): 40 at once, 20 more a second; what goes beyond is dropped without a word. */
  function counting(pc: FakeSocket) {
    let tokens = 40, last = Date.now(), dropped = 0, taken = 0;
    const send = pc.send.bind(pc);
    pc.send = (data) => {
      send(data);
      const frame = JSON.parse(data) as Frame;
      if (!frame.method) return;
      tokens = Math.min(40, tokens + (Date.now() - last) * 20 / 1000);
      last = Date.now();
      if (tokens < 1) { dropped++; return; }
      tokens -= 1;
      taken++;
      queueMicrotask(() => pc.say({ id: frame.id, result: {}, error: null }));
    };
    return { get dropped() { return dropped; }, get taken() { return taken; } };
  }
  it("a hundred small files stop nowhere: no command is dropped, and none waits for an answer that never comes", async () => {
    const count = counting(await atHome());
    let done = 0;
    const from = Date.now();
    void (async () => { for (let i = 0; i < 200; i++) { expect((await transport.ask("files.status", { upload: UPLOAD })).outcome).toBe("answered"); done++; } })();
    // The first ones go at once: a few files are never slower than before.
    await later(0);
    expect(done).toBeGreaterThanOrEqual(20);
    while (done < 200 && Date.now() - from < 60_000) await later(50);
    expect([done, count.dropped]).toEqual([200, 0]);
    expect(Date.now() - from).toBeLessThan(12_000);
  });
  it("leaves room for the dashboard at every moment: what a person taps goes at once and is taken", async () => {
    const pc = await atHome(), count = counting(pc);
    let going = true;
    void (async () => { while (going) await transport.ask("files.status", { upload: UPLOAD }); })();
    for (let i = 0; i < 40; i++) {
      await later(500);
      const before = pc.asked("media.control").length;
      // A handful at once, as when a page is opened.
      for (let n = 0; n < 6; n++) transport.send({ id: `tap-${i}-${n}`, method: "media.control", args: {} });
      expect(pc.asked("media.control").length).toBe(before + 6);
    }
    going = false;
    expect(count.dropped).toBe(0);
    await later(1_000);
  });
  it("a question that still waits for its turn is lost with the link, and goes to nobody", async () => {
    const pc = await atHome();
    counting(pc);
    const all = Array.from({ length: 60 }, () => transport.ask("files.status", { upload: UPLOAD }));
    await later(0);
    const sent = pc.asked("files.status").length;
    expect(sent).toBeLessThan(40);
    pc.end();
    const ends = (await Promise.all(all)).map((a) => a.outcome);
    expect([ends.filter((o) => o === "answered").length, ends.filter((o) => o === "lost").length]).toEqual([sent, 60 - sent]);
    await later(1_000);
    live(HOME).at(-1)!.signIn(b64u(new Uint8Array(16).fill(7)));
    await later(5_000);
    expect(live(HOME).at(-1)!.asked("files.status")).toEqual([]);
  });
  it("a question that still waits for its turn does not go out over a link that was replaced meanwhile", async () => {
    start();
    await later(OTHER_WAY_MS);
    const road = live(ROAD)[0];
    road.signIn();
    const outcomes: string[] = [];
    // (None is answered, so the old link stays for a while to bring what may still come.)
    for (let i = 0; i < 60; i++) void transport.ask("files.status", { upload: UPLOAD }).then((a) => { outcomes.push(a.outcome); });
    const sent = road.asked("files.status").length;
    expect(sent).toBeLessThan(40);
    transport.lookHome();
    await later(0);
    live(HOME)[0].signIn(b64u(new Uint8Array(16).fill(9)));
    await later(5_000);
    expect([road.asked("files.status").length, live(HOME)[0].asked("files.status").length]).toEqual([sent, 0]);
    expect(outcomes).toEqual(Array.from({ length: 60 - sent }, () => "lost"));
  });
  it("does not wait a minute and a half for a command that was dropped all the same", async () => {
    await atHome();
    const begun = transport.ask("files.begin", { name: "a" }), ended = transport.ask("files.end", { upload: UPLOAD });
    let beginning = "", end = "";
    void begun.then((a) => { beginning = a.outcome; });
    void ended.then((a) => { end = a.outcome; });
    await later(19_000);
    expect([beginning, end]).toEqual(["", ""]);
    await later(2_000);
    // Giving a large file its name may take the PC a while; the beginning may not.
    expect([beginning, end]).toEqual(["lost", ""]);
    await later(70_000);
    expect(end).toBe("lost");
  });
});

describe("the session that signs", () => {
  it("stays the same while its link lives, also while the page checks it, and is another one after a new sign-in", async () => {
    const pc = await atHome();
    const first = transport.session();
    expect(first).not.toBeNull();
    turn("hidden");
    turn("visible");
    // The check of the link: nothing is sent meanwhile, but the session is the same.
    expect(states.at(-1)).toBe("connecting");
    expect(transport.session()).toBe(first);
    expect(await transport.ask("files.status", { upload: UPLOAD })).toEqual({ outcome: "lost" });
    expect(pc.asked("files.status")).toEqual([]);
    await later(0);
    expect(states.at(-1)).toBe("open");
    expect(transport.session()).toBe(first);
    pc.end();
    expect(transport.session()).toBeNull();
    await later(1000);
    live(HOME).at(-1)!.signIn(b64u(new Uint8Array(16).fill(7)));
    const second = transport.session();
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    expect(b64u(second!.uploadKey(UPLOAD))).toBe(live(HOME).at(-1)!.key());
    expect(b64u(second!.uploadKey(UPLOAD))).not.toBe(b64u(first!.uploadKey(UPLOAD)));
  });
  it("gives nothing of its key away any more once its link has ended", async () => {
    await atHome();
    endsWith(() => transport.close());
  });

  it("an answer over the link that was replaced names that link's session, not the one in charge", async () => {
    start();
    await later(OTHER_WAY_MS);
    const road = live(ROAD)[0];
    road.signIn();
    const before = transport.session(), key = b64u(before!.uploadKey(UPLOAD)), asked = transport.ask("files.status", { upload: UPLOAD });
    // Back at home: the page moves its link there while the PC still answers over the VPN.
    transport.lookHome();
    await later(0);
    const home = live(HOME)[0];
    home.signIn(b64u(new Uint8Array(16).fill(9)));
    expect(transport.onRoad).toBe(false);
    road.answer("files.status", { result: { error: "road" } });
    const answer = await asked;
    expect(answer).toMatchObject({ outcome: "answered", result: { error: "road" } });
    if (answer.outcome !== "answered") return;
    expect(answer.session).toBe(before);
    expect(key).toBe(road.key());
    expect(transport.session()).not.toBe(answer.session);
    expect(b64u(transport.session()!.uploadKey(UPLOAD))).toBe(home.key());
  });

  it("a question over a replaced link that never answers is lost, not refused", async () => {
    start();
    await later(OTHER_WAY_MS);
    live(ROAD)[0].signIn();
    const asked = transport.ask("files.status", { upload: UPLOAD });
    transport.lookHome();
    await later(0);
    live(HOME)[0].signIn();
    await later(20_000);
    expect(await asked).toEqual({ outcome: "lost" });
    expect(messages).toEqual([]);
  });
});

describe("looking for the PC at home", () => {
  async function onTheRoad() {
    start();
    await later(OTHER_WAY_MS);
    live(ROAD)[0].signIn();
  }
  it("tries it at once on the road, one attempt at a time", async () => {
    await onTheRoad();
    expect(live(HOME)).toHaveLength(0);
    transport.lookHome();
    transport.lookHome();
    await later(0);
    expect(live(HOME)).toHaveLength(1);
    expect(transport.onRoad).toBe(true);
    expect(states.at(-1)).toBe("open");
  });
  it("does nothing at home, while the page is hidden, or without the usual look being due", async () => {
    await atHome();
    transport.lookHome();
    await later(0);
    expect(FakeSocket.all).toHaveLength(1);
    transport.close();
    FakeSocket.all = [];
    await onTheRoad();
    turn("hidden");
    transport.lookHome();
    await later(HOME_EVERY_MS);
    expect(live(HOME)).toHaveLength(0);
  });
});

// ---- Over HTTP, while Safari's socket hangs ----

class FakeStream {
  private waiting: ((r: { done: boolean; value?: Uint8Array }) => void) | null = null;
  private chunks: Uint8Array[] = [];
  private ended = false;
  push(frame: unknown) {
    const value = new TextEncoder().encode(`data: ${JSON.stringify(frame)}\n\n`);
    if (this.waiting) { const w = this.waiting; this.waiting = null; w({ done: false, value }); } else this.chunks.push(value);
  }
  end() { this.ended = true; if (this.waiting) { const w = this.waiting; this.waiting = null; w({ done: true }); } }
  getReader(): ReaderLike {
    return {
      read: () => {
        const next = this.chunks.shift();
        if (next) return Promise.resolve({ done: false, value: next });
        return this.ended ? Promise.resolve({ done: true }) : new Promise((resolve) => { this.waiting = resolve; });
      },
      cancel: async () => { this.end(); },
    };
  }
}
/** The PC over HTTP: signs in, keeps the stream, takes commands with `status`. */
class HttpPc {
  streams: FakeStream[] = [];
  commands: Frame[] = [];
  status = 202;
  fetch: FetchLike = async (url, init) => {
    const body = JSON.parse(init.body as string) as Frame;
    const json = (status: number, value: unknown) => ({ status, text: async () => JSON.stringify(value), body: null });
    if (url.endsWith("/api/session")) return json(200, { t: "challenge", v: 1, nonceS: vector.nonceS, session: "pending" });
    if (url.endsWith("/api/auth")) return json(200, { t: "ready", tier: "launch", scopes: [], files: true, appVersion: "9.9.9", session: "S1", mac: readyMac(K, vector.nonceS, body.nonceC as string) });
    if (url.endsWith("/api/stream")) { const stream = new FakeStream(); this.streams.push(stream); init.signal?.addEventListener("abort", () => stream.end()); return { status: 200, text: async () => "", body: stream }; }
    if (body.t === "ping") this.streams.at(-1)!.push({ t: "pong" });
    if (!("t" in body)) this.commands.push(body);
    return { status: "t" in body ? 202 : this.status, text: async () => "", body: null };
  };
}

describe("over HTTP", () => {
  async function overHttp() {
    const pc = new HttpPc();
    start({ fetchImpl: pc.fetch, road: undefined });
    // The socket hangs; after four seconds HTTP takes over.
    await later(4_100);
    expect(transport.kind).toBe("http");
    return pc;
  }
  it("is answered over the stream", async () => {
    const pc = await overHttp();
    const asked = transport.ask("files.status", { upload: UPLOAD });
    await later(0);
    pc.streams[0].push({ id: pc.commands[0].id, result: { next: 5 }, error: null });
    expect(await asked).toMatchObject({ outcome: "answered", result: { next: 5 } });
  });
  it.each([409, 429])("says so when the PC dropped the command (%i): the link is fine, only this one was not taken", async (status) => {
    const pc = await overHttp();
    pc.status = status;
    const asked = transport.ask("files.status", { upload: UPLOAD });
    await later(0);
    expect(await asked).toEqual({ outcome: "dropped" });
  });
  it("gives nothing of its key away any more once its link has ended", async () => {
    await overHttp();
    endsWith(() => transport.close());
  });
  it("has no session while its stream is gone, and the same one when it is attached again", async () => {
    const pc = await overHttp();
    const session = transport.session();
    expect(session).not.toBeNull();
    const asked = transport.ask("files.end", { upload: UPLOAD, sha256: "" });
    await later(0);
    pc.streams[0].end();
    await later(0);
    expect(transport.session()).toBeNull();
    expect(await asked).toEqual({ outcome: "lost" });
    await later(1_000);
    expect(states.at(-1)).toBe("open");
    expect(transport.session()).toBe(session);
  });
});
