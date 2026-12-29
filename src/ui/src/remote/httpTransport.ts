// HTTP fallback of a phone or tablet, for Safari's stuck WebSockets (WebKit bug 308073: a new WebSocket stays CONNECTING
// after more than ten seconds in the background; home-screen apps on iPadOS 26 drop ws:// after about a second).
// Protocol v1 as on the socket (protocol.ts), over fetch: POST /api/session (hello -> challenge), /api/auth (auth ->
// ready with a session id), /api/stream (the session's frames as an event stream, read with fetch streaming because
// EventSource cannot send the X-ED-Session header) and /api/cmd (one frame of the session; the answer comes on the
// stream). Commands go one at a time: the host takes a seq only above the last one, and parallel requests could arrive
// out of order. Pairing stays on the socket. The phone page uses createDeviceTransport (remoteLink.ts), which keeps the
// socket in charge and uses this transport only while Safari's socket hangs.
import { LINK_LOST } from "../bridgeCore";
import { timeoutFor } from "../layoutRules";
import { commandRate, type CommandRate } from "./commandRate";
import type { HostRequest, HostTransport, TransportState } from "../transportTypes";
import { newId } from "../ids";
import { authMac, b64u, closeMac, commandMac, fromB64u, linkSession, randomBytes, readyMac, sameMac, sessionKey, vpnMac, CloseCode, PROTOCOL_VERSION, type KeptSession, type LinkSession } from "./protocol";
import type { Credentials } from "./credentials";
import { sizeReporter } from "./screenReport";
import { backoffMs, buildVersion, deviceHello, socketTransport, type ReadyInfo, type SocketCredentials, type SocketOptions, type SocketTransport } from "./socketTransport";

/** The header with the pending sign-in id (auth) or the session id (stream, commands). */
export const SESSION_HEADER = "X-ED-Session";
/** A request that has not answered (headers, or a small JSON body) after this long counts as a lost link. */
const REQUEST_TIMEOUT_MS = 10_000;
/** The host writes a comment every 15 s; a stream silent for longer than this is dead. */
const STREAM_SILENCE_MS = 25_000;
/** After the page comes back to the front a silent link is given this long before it counts as dead. */
const PROBE_WAIT_MS = 3_000;
/** The socket may stay CONNECTING this long before the page switches to HTTP. */
export const CONNECT_LIMIT_MS = 4_000;
/** Failed socket connects in a row before the page switches to HTTP. */
export const FAILED_CONNECTS = 2;

/** What this transport uses of a fetch Response (tests pass a fake). */
export interface ResponseLike {
  status: number;
  text(): Promise<string>;
  body: { getReader(): ReaderLike } | null;
}
export interface ReaderLike {
  read(): Promise<{ done: boolean; value?: Uint8Array }>;
  cancel(reason?: unknown): Promise<void>;
}
export type FetchLike = (url: string, init: RequestInit) => Promise<ResponseLike>;

export interface HttpOptions {
  /** Version of the loaded page; "outdated" when the PC reports another one. Empty/undefined: not checked. */
  pageVersion?: string;
  form?: "phone" | "tablet" | "desktop";
  /** fetch (tests inject a fake). */
  fetchImpl?: FetchLike;
  /** Delay before reconnect attempt n (0-based) in ms. Default as on the socket. */
  backoff?: (attempt: number) => number;
  onReady?: (info: ReadyInfo) => void;
  /** Control frames the transport does not act on itself: `identify` and `bye`. */
  onControl?: (frame: { t: string; [key: string]: unknown }) => void;
  /** The host no longer knows this device, or its key is unusable. */
  /** As SocketOptions.onUnpaired: `forget` only after the host proved itself (its ready MAC) or for an unusable key. */
  onUnpaired?: (code?: number, forget?: boolean) => void;
  /** As SocketOptions.keepsRoad. */
  keepsRoad?: () => boolean;
  /** The host refused a command without running it (seq not above the last one, over the rate): no answer will come. */
  onDropped?: (id: string) => void;
  /** false: the owner calls visibilityChanged() (createDeviceTransport). Default true. */
  watchVisibility?: boolean;
}

export type HttpTransport = HostTransport & {
  close(): void; visibilityChanged(): void;
  /** A control frame without MAC over /api/cmd ("diag"); false while no session is open. */
  control(frame: { t: string }): boolean;
  /** As SocketTransport.session. */
  session(): LinkSession | null;
};

type Listens = (name: string, handler: (event: { persisted?: boolean }) => void) => void;
type Env = {
  addEventListener?: Listens; removeEventListener?: Listens;
  document?: { visibilityState?: string; addEventListener?: (n: string, h: () => void) => void; removeEventListener?: (n: string, h: () => void) => void };
};

type Outgoing = { cmd: HostRequest } | { frame: Record<string, unknown> };
interface Session extends KeptSession { id: string; Ks: Uint8Array; seq: number }

/** The page's origin for the socket URL (ws://host/ws -> http://host). */
export function httpBase(socketUrl: string): string {
  const u = new URL(socketUrl);
  return (u.protocol === "wss:" ? "https:" : "http:") + "//" + u.host;
}

export function httpTransport(base: string, credentials: Credentials | null, options: HttpOptions = {}): HttpTransport {
  const env = globalThis as unknown as Env;
  const fetchImpl: FetchLike = options.fetchImpl ?? ((url, init) => globalThis.fetch(url, init));
  const backoff = options.backoff ?? ((n: number) => backoffMs(n));
  let state: TransportState | undefined = credentials ? "connecting" : "unpaired";
  const stateListeners = new Set<(s: TransportState) => void>();
  let messageHandler: (data: unknown) => void = () => undefined;
  let stopped = false;
  let open = false;
  /** Counts links; whatever an older link still answers is ignored. */
  let link = 0;
  let session: Session | null = null;
  let stream: AbortController | null = null;
  let attempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let silenceTimer: ReturnType<typeof setTimeout> | undefined;
  let pongTimer: ReturnType<typeof setTimeout> | undefined;
  let outbox: HostRequest[] = [];
  let queue: Outgoing[] = [];
  /** The link whose pump runs (-1: none). */
  let pumping = -1;

  const setState = (s: TransportState) => {
    if (state === s) return;
    state = s;
    for (const fn of [...stateListeners]) fn(s);
  };

  /** A POST as only a script of this page can send it: JSON and, for a session, the custom header (both force a CORS
   * preflight from any other page, which the host refuses). referrerPolicy "origin" keeps the Origin header: the page's
   * own policy is no-referrer, which would turn it into "null" in older engines. The timer aborts a request that hangs. */
  async function post(path: string, body: string, sessionId?: string, controller = new AbortController(), readBody = true) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (sessionId) headers[SESSION_HEADER] = sessionId;
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetchImpl(base + path, {
        method: "POST", headers, body, signal: controller.signal,
        cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "origin",
      });
      let json: Record<string, unknown> | null = null;
      if (readBody) {
        try { const parsed: unknown = JSON.parse(await response.text()); json = parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null; } catch { json = null; }
      }
      return { response, json };
    } finally { clearTimeout(timer); }
  }

  const clearTimers = () => {
    clearTimeout(silenceTimer); clearTimeout(pongTimer);
    silenceTimer = pongTimer = undefined;
  };

  /** Ends the current link attempt (the session may live on): answers still on the way are ignored. */
  function endLink() {
    link++;
    open = false;
    clearTimers();
    const s = stream; stream = null;
    try { s?.abort(); } catch { /* already done */ }
    queue = [];
  }

  /** The link went down: calls made meanwhile are dropped too (the bridge has rejected them). */
  function detach() {
    endLink();
    outbox = [];
  }

  function scheduleRetry(immediate = false) {
    if (stopped) return;
    setState("closed");
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void connect(), immediate ? 0 : backoff(attempt++));
  }

  /** The link is gone or not trusted any more; the session is kept for attaching a new stream (`immediate`: at once
   * instead of after the backoff). */
  function lost(immediate = false) {
    if (stopped) return;
    detach();
    scheduleRetry(immediate);
  }

  /** Tells the PC that this device leaves a session (best effort), so the device's place is free at once instead of
   * after the 30 s grace. */
  function sendBye(id: string) {
    fetchImpl(base + "/api/cmd", {
      method: "POST", headers: { "Content-Type": "application/json", [SESSION_HEADER]: id }, body: JSON.stringify({ t: "bye" }),
      cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "origin", keepalive: true,
    }).catch(() => undefined); // unreachable: the PC ends the session after the grace anyway
  }

  /** The session is over: its key goes with it. */
  function dropSession() {
    session?.end();
    session = null;
  }

  function endSession() {
    const s = session;
    dropSession();
    if (s) sendBye(s.id);
  }

  /** A key that cannot be used is the same as no pairing: stop and tell the page (the unusable key may go). */
  function giveUp() {
    stopped = true;
    clearTimeout(retryTimer);
    detach();
    dropSession();
    setState("unpaired");
    options.onUnpaired?.(undefined, true);
  }

  function outdated() {
    stopped = true;
    clearTimeout(retryTimer);
    detach();
    dropSession();
    setState("outdated");
  }

  /** The host ended the session (close frame or a refused sign-in) with the socket's close code. `proven`: the session
   * it ends was opened by a host that proved itself with the device's key (its ready MAC). */
  function onClose(code: number, proven = false) {
    dropSession();
    detach();
    if (stopped) return;
    if (code === CloseCode.BadAuth || code === CloseCode.Revoked || code === CloseCode.PairingClosed) {
      stopped = true;
      setState("unpaired");
      options.onUnpaired?.(code, proven);
      return;
    }
    scheduleRetry();
  }

  const closeCode = (json: Record<string, unknown> | null) => (json?.t === "close" && typeof json.code === "number" ? json.code : null);

  /** hello -> challenge, auth -> ready. The ready info, or null when the transport stopped or retries (handled here). */
  async function signIn(current: number, c: Credentials): Promise<ReadyInfo | null> {
    const hello = deviceHello(options.form, options.keepsRoad?.());
    const challenge = await post("/api/session", JSON.stringify(hello));
    if (current !== link) return null;
    const ch = challenge.json;
    if (challenge.response.status !== 200 || !ch) throw new Error("challenge refused");
    if (ch.v !== PROTOCOL_VERSION) { outdated(); return null; }
    if (typeof ch.nonceS !== "string" || typeof ch.session !== "string") throw new Error("bad challenge");
    const nonceC = b64u(randomBytes(16));
    // Only the stored key itself being unusable may let it go (review M-6); the host's challenge never does (a failure
    // with it is a failed attempt, tried again).
    let K: Uint8Array;
    try { K = fromB64u(c.key); } catch { giveUp(); return null; }
    let mac: string, Ks: Uint8Array, expected: string;
    try {
      mac = authMac(K, ch.nonceS, nonceC);
      Ks = sessionKey(K, ch.nonceS, nonceC);
      expected = readyMac(K, ch.nonceS, nonceC);
    } catch { throw new Error("challenge not usable"); }
    const answer = await post("/api/auth", JSON.stringify({ t: "auth", device: c.device, nonceC, mac }), ch.session);
    const ready = answer.json;
    if (current !== link) {
      // Given up meanwhile (closed, or a newer attempt): the session it just got is left at once, not after the grace.
      if (ready?.t === "ready" && typeof ready.session === "string") sendBye(ready.session);
      return null;
    }
    const code = closeCode(ready);
    if (code !== null) { onClose(code); return null; }
    if (answer.response.status !== 200 || !ready || ready.t !== "ready" || typeof ready.session !== "string") throw new Error("sign-in refused");
    const pageVersion = options.pageVersion ?? buildVersion();
    // Only the PC that holds this device's key answers with this MAC (protocol.ts readyMac): anything else is not trusted.
    // An EmberDeck from before the MAC (no MAC and another version, review M-3): outdated, a reload loads its own page.
    if (!sameMac(ready.mac, expected)) {
      sendBye(ready.session);
      if (ready.mac === undefined && pageVersion && ready.appVersion !== pageVersion) { outdated(); return null; }
      throw new Error("sign-in not proven");
    }
    // The session id stays in this transport: the page gets what the socket's ready frame carries.
    const { session: id, ...rest } = ready;
    const info = rest as ReadyInfo;
    if (pageVersion && info.appVersion !== pageVersion) { outdated(); return null; } // a reload loads the matching page
    session = { id: id as string, Ks, seq: 0, ...linkSession(Ks) };
    return info;
  }

  /** Opens the session's stream. "gone": the session ended on the PC (sign in anew); "done": open, or handled. */
  async function attach(current: number, info: ReadyInfo | null): Promise<"gone" | "done"> {
    const s = session!;
    const controller = new AbortController();
    stream = controller;
    const { response } = await post("/api/stream", "{}", s.id, controller, false);
    if (current !== link) { controller.abort(); return "done"; }
    if (response.status === 401) { stream = null; return "gone"; }
    if (response.status !== 200 || !response.body) throw new Error("stream refused");
    const reader = response.body.getReader();
    open = true; attempt = 0;
    setState("open");
    if (info) options.onReady?.(info);
    watchSilence();
    size.now();
    const queued = outbox; outbox = [];
    for (const r of queued) queue.push({ cmd: r });
    void pump();
    void read(reader, current);
    return "done";
  }

  async function connect() {
    if (stopped) return;
    const c = credentials;
    if (!c) { setState("unpaired"); return; }
    clearTimeout(retryTimer);
    endLink();
    const current = link;
    setState("connecting");
    try {
      // At most twice: an attach that finds the session ended signs in once more at once.
      for (let round = 0; round < 2; round++) {
        let info: ReadyInfo | null = null;
        if (!session) {
          info = await signIn(current, c);
          if (!info) return;
        }
        if (await attach(current, info) === "done") return;
        dropSession();
      }
      throw new Error("no session");
    } catch {
      if (current === link) lost();
    }
  }

  const watchSilence = () => {
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(lost, STREAM_SILENCE_MS);
  };

  /** Reads the event stream: "data:" lines make a frame, an empty line ends it, comments only keep it alive. */
  async function read(reader: ReaderLike, current: number) {
    const decoder = new TextDecoder();
    let buffer = "";
    let data: string[] = [];
    try {
      while (true) {
        const { done, value } = await reader.read();
        // A newer link took over: this stream is only let go (its request is aborted already).
        if (current !== link) { reader.cancel().catch(() => undefined); return; }
        if (done) break;
        watchSilence();
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const raw of lines) {
          const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
          if (line === "") {
            if (data.length) { const text = data.join("\n"); data = []; onFrame(text); }
            if (current !== link) return;
          } else if (line.startsWith("data:")) data.push(line.slice(line.startsWith("data: ") ? 6 : 5));
        }
      }
    } catch { /* aborted or broken */ }
    if (current === link) lost();
  }

  function onFrame(text: string) {
    let f: Record<string, unknown>;
    try { f = JSON.parse(text) as Record<string, unknown>; } catch { return; }
    if (!f || typeof f !== "object") return;
    switch (f.t) {
      case "pong": clearTimeout(pongTimer); if (open) setState("open"); return;
      case "identify":
      case "bye": options.onControl?.(f as { t: string }); return; // a bye is followed by the close frame with its code
      // The remote access's address, only with this session key's MAC (as over the socket).
      case "vpn": {
        const s = session;
        const origin = typeof f.origin === "string" ? f.origin : null;
        const named = typeof f.named === "string" ? f.named : null;
        if (!open || !s || (f.origin != null && origin === null) || (f.named != null && named === null)) return;
        if (sameMac(f.mac, vpnMac(s.Ks, origin, named))) options.onControl?.({ t: "vpn", origin, named });
        return;
      }
      // A close proves the PC only with its MAC over the code, signed with this session's key (a frame put into the
      // stream by anything else is a close, but no reason to forget the key).
      case "close": {
        const code = typeof f.code === "number" ? f.code : 1006;
        const s = session;
        onClose(code, !!s && typeof f.code === "number" && sameMac(f.mac, closeMac(s.Ks, code)));
        return;
      }
      case undefined: if (open) messageHandler(f); return; // {id,result,error} / {event,data}
      default: return;
    }
  }

  /** Sends the queue one frame at a time, commands signed in the order they leave. One pump per link: a request of an
   * older link that still hangs does not hold up the new one. */
  async function pump() {
    if (pumping === link) return;
    const current = link;
    pumping = current;
    try {
      while (open && session && queue.length && current === link) {
        const s = session;
        const item = queue.shift()!;
        let body: string;
        if ("cmd" in item) {
          const a = JSON.stringify(item.cmd.args ?? {});
          s.seq += 1;
          body = JSON.stringify({ id: item.cmd.id, seq: s.seq, method: item.cmd.method, a, mac: commandMac(s.Ks, s.seq, item.cmd.method, a) });
        } else body = JSON.stringify(item.frame);
        let status: number;
        try { status = (await post("/api/cmd", body, s.id, undefined, false)).response.status; } catch { if (current === link) lost(); return; }
        if (current !== link) return;
        // 202 taken; 409 (seq) and 429 (rate) dropped like on the socket (no answer comes); a closing session sends its
        // close frame on the stream. 401: the session ended on the PC.
        if ((status === 409 || status === 429) && "cmd" in item) options.onDropped?.(item.cmd.id);
        if (status === 401) { dropSession(); lost(); return; }
      }
    } finally { if (pumping === current) pumping = -1; }
  }

  const enqueue = (item: Outgoing) => { if (!open) return; queue.push(item); void pump(); };
  /** Whether the page is in sight, its size and its screen, to the PC. */
  const size = sizeReporter((frame) => enqueue({ frame: { ...frame } }));
  /** Back in front with a link that says it is open: "connecting" until the PC answers (the page marks its data as old),
   * like the socket; a silent link is replaced at once. */
  const probe = () => {
    enqueue({ frame: { t: "ping" } });
    setState("connecting");
    clearTimeout(pongTimer);
    pongTimer = setTimeout(() => lost(true), PROBE_WAIT_MS);
  };

  /** The page went to the back (tell the PC) or came back (check the link, or connect at once). */
  function visibilityChanged() {
    if (stopped) return;
    if (env.document?.visibilityState === "hidden") { size.now(); return; }
    if (open) { size.now(); probe(); return; }
    attempt = 0;
    void connect();
  }
  const watchVisibility = options.watchVisibility !== false;
  if (watchVisibility) env.document?.addEventListener?.("visibilitychange", visibilityChanged);

  // Start on the next turn so the caller can register its state listener first.
  queueMicrotask(() => void connect());

  return {
    kind: "http",
    send(r) {
      if (open) enqueue({ cmd: r });
      else if (!stopped && credentials) outbox.push(r); // sent once the stream is open; dropped if the link goes down first
    },
    control(frame) {
      if (!open) return false;
      enqueue({ frame: { ...frame } });
      return true;
    },
    session: () => (open && session ? session.link : null),
    onMessage(handler) { messageHandler = handler; },
    ready: () => credentials !== null,
    onState(fn) {
      stateListeners.add(fn);
      if (state) fn(state);
      return () => { stateListeners.delete(fn); };
    },
    visibilityChanged,
    close() {
      stopped = true;
      clearTimeout(retryTimer);
      if (watchVisibility) env.document?.removeEventListener?.("visibilitychange", visibilityChanged);
      size.stop();
      detach();
      endSession();
      setState("closed");
    },
  };
}

/** What became of a command asked with `ask`, told apart by where it comes from and never by its text:
 * - answered: by the PC, over the link of `session` (the one that signed it; another may be in charge by now);
 * - refused: the PC answered with an error (a right that is missing, arguments it does not take, a command it does not know);
 * - lost: no answer from the PC. The link went down, or it took too long. It may have run all the same;
 * - dropped: the PC had too many commands at once and says so (over HTTP; the socket has no word for it). It did not run. */
export type Asked = { outcome: "answered"; result: unknown; session: LinkSession } | { outcome: "refused" } | { outcome: "lost" } | { outcome: "dropped" };
/** The answer to a question about a file takes the PC seconds at most (it waits up to 3 s for a profile somebody holds). Without one
 * for this long it is asked again: over the socket nothing else tells that the PC dropped it. Giving a file its name
 * (files.end) may take as long as any command. */
const ASK_MS = 20_000;

export type DeviceTransport = SocketTransport & {
  /** The link in charge goes to the PC's VPN address although the page has the one of home. */
  readonly onRoad: boolean;
  /** A command beside the bridge, for what has to know whether the PC refused it or never answered (photos and files for the PC,
   * remote/send). The bridge's call() gives an Error with a text for both. Lost at once while the link is not open. */
  ask(method: string, args: object): Promise<Asked>;
  /** On the road: looks right now whether the PC is there at home again (otherwise it does so by itself every HOME_EVERY_MS). */
  lookHome(): void;
};

export interface DeviceTransportOptions extends SocketOptions {
  /** fetch for the HTTP fallback (tests inject a fake). */
  fetchImpl?: FetchLike;
  /** CONNECTING on the socket longer than this tries HTTP. Default CONNECT_LIMIT_MS. */
  connectLimitMs?: number;
  /** The same PC's sockets at its VPN addresses, as this page may use them now (remote/road.ts); none without the remote
   * access, on the VPN address itself and in the app. */
  road?: () => string[];
  /** The PC answers on the road only and runs another version than this page, which it proved with the device's key: this
   * page cannot load anew from its own address now (remote/road.ts renewal). */
  onRoadOutdated?: (address: string) => void;
}

/** Without a link for this long, the PC's other way is tried beside the one in charge (home and the road, createDeviceTransport). */
export const OTHER_WAY_MS = 600;
/** The one in charge gets a fresh attempt this long before the others: with the PC back on all of them the page stays on it. */
export const HEAD_START_MS = 300;
/** Such an attempt may take this long: the first packets through a VPN take a moment. */
export const OTHER_LIMIT_MS = 8_000;
/** Nobody there: again after this long, then twice as long each time up to OTHER_MOST_MS. */
export const OTHER_EVERY_MS = 3_000;
export const OTHER_MOST_MS = 30_000;
/** While the link goes through the VPN and the page is in front, home is asked this often. */
export const HOME_EVERY_MS = 60_000;
/** After a switch to HTTP the socket is tried once more in the background after this long. */
export const SOCKET_PROBE_MS = 60_000;
/** A socket session that ends within this time after it opened counts like a failed connect (sockets that open and drop
 * again at once never reach FAILED_CONNECTS otherwise); a session that held starts the count afresh. */
export const SHORT_SESSION_MS = 10_000;
/** Calls that wait for a link at most (the oldest goes first; the bridge rejects it on its own timeout anyway). */
export const MAX_QUEUED = 64;
/** A transport that was replaced still delivers the answers to calls it carried, at most this long. */
const DRAIN_MS = 20_000;

/** Away for this long, the page counts the return as one from the lock screen: iOS has ended its sockets by then, often without
 * a word, and may leave the next one hanging. */
export const RETURN_AFTER_MS = 8_000;
/** Then HTTP is tried beside the socket's own check (3 s) and its new attempt (4 s) already after this long. */
export const RETURN_HTTP_MS = 600;
/** How often the clock is looked at: a jump says that the page slept without a visibility change. */
const CLOCK_MS = 5_000;

type Inner = HostTransport & { close(): void; control(frame: { t: string }): boolean; session(): LinkSession | null; hurry?(): boolean; wake?(): void };
/** One inner transport: what it carries (ids of calls sent over it and not answered yet, each until the bridge gives up
 * on it) and how to stop listening. */
interface Slot { kind: "socket" | "http"; t: Inner; http: HttpTransport | null; inflight: Map<string, number>; rate: CommandRate; stop: () => void; drainTimer?: ReturnType<typeof setTimeout>;
  /** The socket address it uses (HTTP: the page's own), and for an attempt on the other way its time limit and whether it only
   * looks whether home is there again (beside a link through the VPN). */
  url: string; limit?: ReturnType<typeof setTimeout>; look?: boolean }
/** A call waiting for a link, until the bridge gives up on it. */
interface Waiting { r: HostRequest; until: number }
/** When the bridge gives up on a call made now (its own timeout, layoutRules.ts). */
const givesUpAt = (r: HostRequest) => Date.now() + timeoutFor(r.method);

const down = (s: TransportState) => s === "closed" || s === "unpaired" || s === "outdated";
/** The id of an answer ({id,result,error}); null for events and control frames. */
function answerId(data: unknown): string | null {
  if (!data || typeof data !== "object" || "event" in data) return null;
  const id = (data as { id?: unknown }).id;
  return typeof id === "string" ? id : null;
}

/**
 * The transport of the phone page (remoteLink.ts): the WebSocket (socketTransport), with HTTP (httpTransport) as the
 * workaround for Safari's stuck sockets, not as a lasting mode. The page sees one link (`kind`: which one carries it):
 * - Socket in charge: after FAILED_CONNECTS failed connects in a row (a session that ended within SHORT_SESSION_MS
 *   counts as one) or more than CONNECT_LIMIT_MS CONNECTING, HTTP is tried beside it. Only an HTTP link that opens takes over; when HTTP does not reach the PC either, the PC is simply
 *   away and the socket keeps trying. Pairing never leaves the socket (HTTP cannot pair).
 * - HTTP in charge: SOCKET_PROBE_MS after the switch, and on every return to the front, one socket attempt runs beside
 *   the open HTTP link. A socket that opens takes over; one that fails or hangs in CONNECTING (the Safari symptom) is
 *   dropped, and no further attempt follows until the next return to the front.
 * - The other way (`road`): a page at home reaches the PC at its own address, on the road only at the VPN address, and the
 *   other way round. The page keeps its address – and with it its key, its settings and its home-screen icon – and only the
 *   link moves: without one for OTHER_WAY_MS the PC's other way is tried beside the one in charge (which gets a fresh attempt
 *   HEAD_START_MS before), again and again while there is none, and the first that opens takes over. Nobody is asked, nothing
 *   is loaded from the other address but the PC's pictures (SocketOptions.pictures), and only a PC that shows the device's key
 *   counts (its ready MAC): whatever else answers there neither gets the link nor ends the pairing. On the road home is asked
 *   again whenever the page comes back to the front, and every HOME_EVERY_MS while it stays there.
 * - Back from the lock screen (RETURN_AFTER_MS away): the socket checks itself, and HTTP is tried beside it after RETURN_HTTP_MS
 *   instead of after 7 s; the first link that proves itself takes over, the other one ends. The return counts, too, when only
 *   the clock or the browser's history says it (pageshow).
 * Calls made while the link is not open wait here and go out over whichever link opens next (a switch while CONNECTING
 * loses none); calls the bridge has given up on meanwhile do not go out late. A replaced link still delivers the answers
 * to the calls it carried, then ends; an HTTP session that is left is ended on the PC at once (bye). Every new session
 * on the PC that the page would not notice by a drop (a switch, or a new sign-in on the same link) reaches it through
 * `onSession` (the bridge asks init again – new picture addresses and handles – and the page renews its Home Assistant
 * interest). Same arguments and API as socketTransport.
 */
export function createDeviceTransport(url: string, initial: SocketCredentials, options: DeviceTransportOptions = {}): DeviceTransport {
  const env = globalThis as unknown as Env;
  const connectLimit = options.connectLimitMs ?? CONNECT_LIMIT_MS;
  let credentials = initial;
  let primary: Slot | null = null;
  let candidate: Slot | null = null;
  const draining = new Set<Slot>();
  /** Calls made while the link was not open, in order. */
  let queue: Waiting[] = [];
  let state: TransportState | undefined;
  const stateListeners = new Set<(s: TransportState) => void>();
  const sessionListeners = new Set<() => void>();
  /** A session was ready for the page before, and since then the page has seen no drop: a new session now (a switch, or
   * a new sign-in on the same transport) is one the page would not notice by itself. */
  let hadSession = false, dropSeen = false;
  let messageHandler: (data: unknown) => void = () => undefined;
  /** Failed socket connects in a row; HTTP tries that found no PC either (each waits longer for the next). */
  let failures = 0, misses = 0;
  let connecting = false;
  /** When the socket in charge opened its session (0: none open). */
  let openedAt = 0;
  /** The socket was tried while on HTTP and did not open: no further try until the next return to the front. */
  let socketTried = false;
  let closed = false;
  let listening = false;
  let connectTimer: ReturnType<typeof setTimeout> | undefined;
  let candidateTimer: ReturnType<typeof setTimeout> | undefined;
  let probeTimer: ReturnType<typeof setTimeout> | undefined;
  /** Attempts beside the link in charge (on the PC's other ways, a second one on its own), the pause before the next round, how
   * many rounds found nobody, and on the road the pause before the next look at home. */
  const others = new Set<Slot>();
  let otherTimer: ReturnType<typeof setTimeout> | undefined;
  let homeTimer: ReturnType<typeof setTimeout> | undefined;
  let otherMisses = 0;
  /** The attempt over HTTP after a return, since when the page is away, and when it came back last. */
  let returnTimer: ReturnType<typeof setTimeout> | undefined;
  let hiddenAt = 0, cameBack = 0;
  /** When the clock was looked at last, and what looks at it. */
  let looked = 0, clock: ReturnType<typeof setInterval> | undefined;
  /** The questions of `ask` on their way, by the id of their command. */
  const asks = new Map<string, { slot: Slot; session: LinkSession; end: (outcome: Asked) => void }>();
  /** This link brings no answer any more. */
  const loseAsks = (slot: Slot) => { for (const asked of [...asks.values()]) if (asked.slot === slot) asked.end({ outcome: "lost" }); };

  const setState = (s: TransportState) => {
    if (state === s) return;
    state = s;
    if (down(s)) dropSeen = true;
    for (const fn of [...stateListeners]) fn(s);
    if (s === "connecting" || s === "closed") armOther(OTHER_WAY_MS);
  };
  const paired = (c: SocketCredentials): c is Credentials => !!c && "key" in c;

  /** The transport in charge has a new session on the PC (each ready frame is one; attaching a stream again is not):
   * told to the page once (onSession) unless it saw the link drop since the last session – then the bridge asks init
   * again by itself. Both transports report "open" before ready, so a promoted candidate is in charge here. */
  function sessionReady() {
    const unnoticed = hadSession && !dropSeen;
    hadSession = true;
    dropSeen = false;
    if (unnoticed) for (const fn of [...sessionListeners]) fn();
  }

  /** Calls the bridge has given up on (its timeout) wait for no answer any more. */
  function pruneExpired(slot: Slot) {
    const now = Date.now();
    for (const [id, until] of slot.inflight) if (until <= now) slot.inflight.delete(id);
  }

  function sendOver(slot: Slot, r: HostRequest, until = givesUpAt(r)) {
    pruneExpired(slot);
    slot.inflight.set(r.id, until);
    slot.rate.sent();
    slot.t.send(r);
  }

  function makeSlot(kind: "socket" | "http", role: "primary" | "candidate" | "other", address = url): Slot {
    const slot: Slot = { kind, t: null as unknown as Inner, http: null, inflight: new Map(), rate: commandRate(), stop: () => undefined, url: address };
    const mine = () => slot === primary;
    if (kind === "socket") {
      slot.t = socketTransport(address, credentials, {
        ...options,
        pictures: address === url ? undefined : httpBase(address),
        onOutdated: () => { if (address !== url) options.onRoadOutdated?.(address); },
        onPairWait: (compare) => { if (mine()) options.onPairWait?.(compare); },
        // The close 4000 after a pairing is no failed connect.
        onPaired: (c) => { credentials = c; failures = 0; connecting = false; options.onPaired?.(c); },
        onReady: (info) => { if (mine()) { options.onReady?.(info); sessionReady(); } },
        onControl: (frame) => { if (mine()) options.onControl?.(frame); },
        onUnpaired: (code, forget) => { if (mine()) options.onUnpaired?.(code, forget); },
      });
    } else {
      const h = httpTransport(httpBase(url), credentials as Credentials, {
        pageVersion: options.pageVersion, form: options.form, keepsRoad: options.keepsRoad, fetchImpl: options.fetchImpl, backoff: options.backoff, watchVisibility: false,
        onReady: (info) => { if (mine()) { options.onReady?.(info); sessionReady(); } },
        onControl: (frame) => { if (mine()) options.onControl?.(frame); },
        onUnpaired: (code, forget) => { if (mine()) options.onUnpaired?.(code, forget); },
        // Refused by the PC (seq, rate): no answer will come for it.
        onDropped: (id) => { slot.inflight.delete(id); asks.get(id)?.end({ outcome: "dropped" }); drainCheck(slot); },
      });
      slot.t = h;
      slot.http = h;
    }
    // Both transports report "open" before they call onReady: a candidate is in charge by then.
    if (role === "primary") primary = slot; else if (role === "candidate") candidate = slot; else others.add(slot);
    slot.t.onMessage((data) => onSlotMessage(slot, data));
    slot.stop = slot.t.onState((s) => onSlotState(slot, s));
    return slot;
  }

  function closeSlot(slot: Slot) {
    slot.stop();
    clearTimeout(slot.drainTimer);
    draining.delete(slot);
    loseAsks(slot);
    slot.t.close();
  }

  /** The calls a link can no longer answer fail at once (instead of waiting for the bridge's timeout). */
  function failInflight(slot: Slot) {
    const ids = [...slot.inflight.keys()].filter((id) => !asks.has(id));
    slot.inflight.clear();
    loseAsks(slot);
    for (const id of ids) messageHandler({ id, result: null, error: LINK_LOST });
  }

  function drop(slot: Slot | null) {
    if (!slot) return;
    if (slot === candidate) { candidate = null; clearTimeout(candidateTimer); }
    closeSlot(slot);
  }

  /** A replaced link ends as soon as no call it carried still waits for an answer. */
  function drainCheck(slot: Slot) {
    if (!draining.has(slot)) return;
    pruneExpired(slot);
    if (slot.inflight.size === 0) closeSlot(slot);
  }

  /** The old link after a switch: it still delivers the answers to the calls it carried, then ends. */
  function retire(slot: Slot) {
    draining.add(slot);
    slot.drainTimer = setTimeout(() => { failInflight(slot); closeSlot(slot); }, DRAIN_MS);
    drainCheck(slot);
  }

  /** The PC's answer goes to whoever asked: `ask`, or the bridge. */
  function deliver(id: string | null, data: unknown) {
    const asked = id ? asks.get(id) : undefined;
    if (!asked) { messageHandler(data); return; }
    const { error, result } = data as { error?: unknown; result?: unknown };
    asked.end(error == null ? { outcome: "answered", result, session: asked.session } : { outcome: "refused" });
  }

  function onSlotMessage(slot: Slot, data: unknown) {
    const id = answerId(data);
    if (slot === primary) {
      if (id) slot.inflight.delete(id);
      deliver(id, data);
    } else if (draining.has(slot) && id && slot.inflight.delete(id)) {
      // Only answers: the link in charge brings its own events.
      deliver(id, data);
      drainCheck(slot);
    }
  }

  function onSlotState(slot: Slot, s: TransportState) {
    if (slot === primary) onPrimary(slot, s);
    else if (slot === candidate) onCandidate(slot, s);
    else if (others.has(slot)) onOther(slot, s);
    else if (draining.has(slot) && down(s)) { failInflight(slot); closeSlot(slot); }
  }

  /** The waiting calls go out over the open link; the ones the bridge has already given up on never do (a toggle the
   * page saw fail must not run later). */
  function flush() {
    const p = primary;
    if (!p || state !== "open") return;
    const queued = queue; queue = [];
    const now = Date.now();
    for (const { r, until } of queued) if (until > now) sendOver(p, r, until);
  }

  function onPrimary(slot: Slot, s: TransportState) {
    if (slot.kind === "socket") watchSocket(s);
    if (slot !== primary) return; // a switch happened meanwhile
    if (s === "open") {
      // On the road an attempt on home goes on beside the open link (onVisibility); otherwise no other way is needed.
      stopOthers(slot.url === url ? undefined : url);
      setState("open");
      flush();
      armHome();
      if (slot.kind === "http") scheduleSocketTry();
      return;
    }
    if (s === "unpaired" || s === "outdated") stopOthers();
    if (down(s)) {
      // The bridge rejects every pending call on this state, so nothing waits here any more; no socket try is due.
      queue = [];
      slot.inflight.clear();
      loseAsks(slot);
      clearTimeout(probeTimer);
      if (s !== "closed") drop(candidate);
    }
    setState(s);
  }

  /** Socket in charge: counts failed connects and sessions that ended soon after they opened, and times CONNECTING; then
   * HTTP is tried beside it. The check of an open link ("connecting" from "open") keeps its session's start. */
  function watchSocket(s: TransportState) {
    clearTimeout(connectTimer);
    if (s === "connecting") { connecting = true; armHttpTry(); return; }
    if (s === "open") { if (!openedAt) openedAt = Date.now(); misses = 0; connecting = false; drop(candidate); return; }
    const lasted = openedAt ? Date.now() - openedAt : -1;
    openedAt = 0;
    if (lasted >= SHORT_SESSION_MS) failures = 0;
    const failed = s === "closed" && (connecting || (lasted >= 0 && lasted < SHORT_SESSION_MS));
    connecting = false;
    if (failed) {
      if (++failures >= FAILED_CONNECTS) tryHttp();
      return;
    }
    if (down(s)) drop(candidate);
  }

  function armHttpTry() {
    clearTimeout(connectTimer);
    if (paired(credentials) && !candidate) connectTimer = setTimeout(tryHttp, Math.min(connectLimit * 2 ** misses, 30_000));
  }

  function tryHttp() {
    if (closed || candidate || primary?.kind !== "socket" || !paired(credentials)) return;
    failures = 0;
    makeSlot("http", "candidate");
  }

  function scheduleSocketTry() {
    clearTimeout(probeTimer);
    if (!socketTried) probeTimer = setTimeout(trySocket, SOCKET_PROBE_MS);
  }

  function trySocket() {
    if (closed || candidate || socketTried || primary?.kind !== "http" || !paired(credentials)) return;
    makeSlot("socket", "candidate");
  }

  function onCandidate(slot: Slot, s: TransportState) {
    if (s === "open") { promote(slot); return; }
    if (slot.kind === "http") {
      if (s === "connecting") return;
      // HTTP does not reach the PC either: the PC is away, not the socket stuck. The socket keeps trying.
      drop(slot);
      misses++;
      if (connecting) armHttpTry();
      return;
    }
    if (s === "connecting") {
      clearTimeout(candidateTimer);
      candidateTimer = setTimeout(() => { if (candidate === slot) { drop(slot); socketTried = true; } }, connectLimit);
      return;
    }
    // The socket failed beside HTTP: stay on HTTP until the next return to the front.
    drop(slot);
    socketTried = true;
  }

  /** Another way than the one in charge is being tried, not only looked at. */
  const trying = () => [...others].some((slot) => !slot.look && slot.url !== primary?.url);

  /** No link: the PC's other ways after `ms` (unless they are being tried already), and shortly before them the one in charge
   * anew. It takes its next attempt at once when it only waits for that, and gets a second one beside a socket that hangs:
   * Safari can leave the socket for good that it opened right after the lock screen (see the top of this file), and on the
   * road there is no HTTP instead. */
  function armOther(ms: number) {
    if (closed || otherTimer !== undefined || !options.road || trying()) return;
    const ways = () => [url, ...options.road!()].filter((way) => way !== primary?.url);
    otherTimer = setTimeout(() => {
      // (With home as the only way HTTP is that second attempt.)
      if (!primary || !ways().length || env.document?.visibilityState === "hidden") { otherTimer = undefined; return; }
      // (otherTimer stays set meanwhile: the new attempt says "connecting", which starts no second round.)
      if (!primary.t.hurry?.()) tryOther([primary.url]);
      otherTimer = setTimeout(() => { otherTimer = undefined; tryOther(ways()); }, HEAD_START_MS);
    }, ms - HEAD_START_MS);
  }

  /** On the road home is asked now and then while the page is in front: one that nobody puts away (a tablet on the wall) would
   * otherwise stay on the VPN for good after one interruption at home. */
  function armHome() {
    clearTimeout(homeTimer);
    if (!primary || primary.url === url) return;
    homeTimer = setTimeout(() => { if (state === "open" && primary && primary.url !== url && !others.size) tryOther([url], true); }, HOME_EVERY_MS);
  }

  /** One attempt on each of these ways that has none yet; `look`: only whether home is there again, beside the link. */
  function tryOther(ways: string[], look = false) {
    if (closed || !primary || !paired(credentials) || env.document?.visibilityState === "hidden") return;
    for (const way of ways) {
      if ([...others].some((slot) => slot.url === way)) continue;
      const slot = makeSlot("socket", "other", way);
      slot.look = look;
      slot.limit = setTimeout(() => endOther(slot), OTHER_LIMIT_MS);
    }
  }

  function onOther(slot: Slot, s: TransportState) {
    if (s === "connecting") return;
    if (s !== "open") { endOther(slot); return; }
    others.delete(slot);
    clearTimeout(slot.limit);
    promote(slot);
  }

  /** Nobody there (or not this device's PC): the next attempt a while later. */
  function endOther(slot: Slot) {
    if (!others.delete(slot)) return;
    clearTimeout(slot.limit);
    closeSlot(slot);
    if (state === "open") armHome();
    else if ((state === "connecting" || state === "closed") && otherTimer === undefined && !trying()) armOther(Math.min(OTHER_EVERY_MS * 2 ** otherMisses++, OTHER_MOST_MS));
  }

  /** No attempts on other ways any more (but the one at the address `but`). */
  function stopOthers(but?: string) {
    clearTimeout(otherTimer);
    otherTimer = undefined;
    otherMisses = 0;
    for (const slot of [...others]) if (slot.url === but) slot.look = true; else { others.delete(slot); clearTimeout(slot.limit); closeSlot(slot); }
  }

  /** The candidate (or the other way) is open: it takes over, the waiting calls go out over it, the old link drains and
   * ends. Its ready follows right after (sessionReady: the page hears of the new session instead of a drop). */
  function promote(slot: Slot) {
    const old = primary;
    stopOthers();
    if (candidate && candidate !== slot) closeSlot(candidate);
    candidate = null;
    clearTimeout(candidateTimer); clearTimeout(connectTimer); clearTimeout(probeTimer);
    primary = slot;
    failures = 0; misses = 0; connecting = false;
    openedAt = slot.kind === "socket" ? Date.now() : 0;
    if (slot.kind === "http") socketTried = false;
    if (old) retire(old);
    setState("open");
    flush();
    armHome();
    if (slot.kind === "http") scheduleSocketTry();
  }

  /** Registered before the inner transports' own listeners. HTTP never watches the page itself; back in front on HTTP
   * the socket gets another chance beside it. */
  const onVisibility = () => {
    if (closed) return;
    const hidden = env.document?.visibilityState === "hidden";
    primary?.http?.visibilityChanged();
    stopOthers();
    clearTimeout(returnTimer);
    if (hidden) { hiddenAt = Date.now(); clearTimeout(probeTimer); return; }
    cameBack = looked = Date.now();
    if (hiddenAt && cameBack - hiddenAt >= RETURN_AFTER_MS) returnTimer = setTimeout(() => {
      // (Removed on the PC, or a page from before an update: signing in is over until the page pairs or loads anew.)
      if ((state === "connecting" || state === "closed") && primary?.url === url) tryHttp();
    }, RETURN_HTTP_MS);
    hiddenAt = 0;
    // Home first when the page comes back on the road; without a link, every way after a moment.
    if (primary && primary.url !== url && state !== "unpaired" && state !== "outdated") tryOther([url], true);
    if (state === "connecting" || state === "closed") armOther(OTHER_WAY_MS);
    if (primary?.kind === "socket") { failures = 0; return; }
    if (primary?.kind !== "http" || state === "unpaired" || state === "outdated") return;
    socketTried = false;
    drop(candidate);
    trySocket();
  };
  /** Back although no visibility change said so. */
  const wake = () => {
    if (closed || env.document?.visibilityState === "hidden" || Date.now() - cameBack < 1_000) return;
    hiddenAt = Date.now() - RETURN_AFTER_MS;
    onVisibility();
    primary?.t.wake?.();
  };
  const onPageShow = (event: { persisted?: boolean }) => { if (event.persisted) wake(); };
  const lookAtClock = () => { const now = Date.now(), slept = now - looked >= CLOCK_MS + RETURN_AFTER_MS; looked = now; if (slept) wake(); };
  const listen = () => {
    if (listening) return;
    listening = true;
    env.document?.addEventListener?.("visibilitychange", onVisibility);
    env.addEventListener?.("pageshow", onPageShow);
    looked = Date.now();
    clock = setInterval(lookAtClock, CLOCK_MS);
  };

  function stopAll() {
    clearTimeout(connectTimer); clearTimeout(candidateTimer); clearTimeout(probeTimer); clearTimeout(homeTimer); clearTimeout(returnTimer);
    stopOthers();
    for (const slot of [primary, candidate, ...draining]) if (slot) closeSlot(slot);
    primary = candidate = null;
    queue = [];
    failures = 0; misses = 0; connecting = false; socketTried = false; openedAt = 0;
  }

  listen();
  makeSlot("socket", "primary");

  return {
    get kind() { return primary?.kind ?? "socket"; },
    get onRoad() { return !!primary && primary.url !== url; },
    send(r) {
      if (state === "open" && primary) sendOver(primary, r);
      else if (!closed && credentials) {
        // Goes out over the next link that opens; the bridge rejects it if the link goes down first. What the bridge
        // gave up on meanwhile goes now, and the queue never grows past MAX_QUEUED (the oldest goes first).
        const now = Date.now();
        queue = queue.filter((w) => w.until > now);
        if (queue.length >= MAX_QUEUED) queue.shift();
        queue.push({ r, until: givesUpAt(r) });
      }
    },
    control(frame) {
      return state === "open" && !!primary && primary.t.control(frame);
    },
    session: () => primary?.t.session() ?? null,
    ask(method, args) {
      const slot = primary, session = slot?.t.session();
      if (state !== "open" || !slot || !session) return Promise.resolve({ outcome: "lost" });
      const r: HostRequest = { id: newId(), method, args };
      return new Promise((resolve) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const end = (outcome: Asked) => { if (!asks.delete(r.id)) return; clearTimeout(timer); resolve(outcome); };
        asks.set(r.id, { slot, session, end });
        // Only as fast as the PC takes it (commandRate.ts); the bridge's own calls never wait.
        const go = () => {
          if (state !== "open" || slot !== primary || slot.t.session() !== session) { end({ outcome: "lost" }); return; }
          const wait = slot.rate.wait();
          if (wait) { timer = setTimeout(go, wait); return; }
          timer = setTimeout(() => { slot.inflight.delete(r.id); end({ outcome: "lost" }); drainCheck(slot); }, method === "files.end" ? timeoutFor(method) : ASK_MS);
          sendOver(slot, r);
        };
        go();
      });
    },
    lookHome() { if (state === "open" && primary && primary.url !== url) tryOther([url], true); },
    onMessage(handler) { messageHandler = handler; },
    ready: () => credentials !== null,
    onState(fn) {
      stateListeners.add(fn);
      if (state) fn(state);
      return () => { stateListeners.delete(fn); };
    },
    onSession(fn) {
      sessionListeners.add(fn);
      return () => { sessionListeners.delete(fn); };
    },
    close() {
      closed = true;
      listening = false;
      env.document?.removeEventListener?.("visibilitychange", onVisibility);
      env.removeEventListener?.("pageshow", onPageShow);
      clearInterval(clock);
      stopAll();
      setState("closed");
    },
    setCredentials(c) {
      credentials = c;
      closed = false;
      stopAll();
      setState("closed");
      listen();
      makeSlot("socket", "primary");
    },
  };
}
