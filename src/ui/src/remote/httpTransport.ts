// HTTP fallback of a phone or tablet, for Safari's stuck WebSockets (WebKit bug 308073: a new WebSocket stays CONNECTING
// after more than ten seconds in the background; home-screen apps on iPadOS 26 drop ws:// after about a second).
// Protocol v1 as on the socket (protocol.ts), over fetch: POST /api/session (hello -> challenge), /api/auth (auth ->
// ready with a session id), /api/stream (the session's frames as an event stream, read with fetch streaming because
// EventSource cannot send the X-ED-Session header) and /api/cmd (one frame of the session; the answer comes on the
// stream). Commands go one at a time: the host takes a seq only above the last one, and parallel requests could arrive
// out of order. Pairing stays on the socket. The phone page uses createDeviceTransport, which starts on the socket and
// falls back to this transport.
import type { HostRequest, HostTransport, TransportState } from "../transportTypes";
import { authMac, b64u, commandMac, fromB64u, randomBytes, sessionKey, CloseCode, PROTOCOL_VERSION } from "./protocol";
import type { Credentials } from "./credentials";
import { backoffMs, buildVersion, socketTransport, type ReadyInfo, type SocketCredentials, type SocketOptions, type SocketTransport } from "./socketTransport";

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
  onUnpaired?: () => void;
  /** false: the owner calls visibilityChanged() (createDeviceTransport). Default true. */
  watchVisibility?: boolean;
}

export type HttpTransport = HostTransport & { close(): void; visibilityChanged(): void };

type Env = {
  document?: { visibilityState?: string; addEventListener?: (n: string, h: () => void) => void; removeEventListener?: (n: string, h: () => void) => void };
  addEventListener?: (n: string, h: () => void) => void;
  removeEventListener?: (n: string, h: () => void) => void;
  innerWidth?: number; innerHeight?: number; devicePixelRatio?: number;
};

type Outgoing = { cmd: HostRequest } | { frame: Record<string, unknown> };
interface Session { id: string; Ks: Uint8Array; seq: number }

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

  function scheduleRetry() {
    if (stopped) return;
    setState("closed");
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void connect(), backoff(attempt++));
  }

  /** The link is gone or not trusted any more; the session is kept for attaching a new stream. */
  function lost() {
    if (stopped) return;
    detach();
    scheduleRetry();
  }

  /** A key that cannot be used is the same as no pairing: stop and tell the page. */
  function giveUp() {
    stopped = true;
    clearTimeout(retryTimer);
    detach();
    session = null;
    setState("unpaired");
    options.onUnpaired?.();
  }

  function outdated() {
    stopped = true;
    clearTimeout(retryTimer);
    detach();
    session = null;
    setState("outdated");
  }

  /** The host ended the session (close frame or a refused sign-in) with the socket's close code. */
  function onClose(code: number) {
    session = null;
    detach();
    if (stopped) return;
    if (code === CloseCode.BadAuth || code === CloseCode.Revoked || code === CloseCode.PairingClosed) {
      stopped = true;
      setState("unpaired");
      options.onUnpaired?.();
      return;
    }
    scheduleRetry();
  }

  const closeCode = (json: Record<string, unknown> | null) => (json?.t === "close" && typeof json.code === "number" ? json.code : null);

  /** hello -> challenge, auth -> ready. The ready info, or null when the transport stopped or retries (handled here). */
  async function signIn(current: number, c: Credentials): Promise<ReadyInfo | null> {
    const hello = { t: "hello", w: env.innerWidth ?? 0, h: env.innerHeight ?? 0, dpr: env.devicePixelRatio ?? 1, form: options.form ?? "phone" };
    const challenge = await post("/api/session", JSON.stringify(hello));
    if (current !== link) return null;
    const ch = challenge.json;
    if (challenge.response.status !== 200 || !ch) throw new Error("challenge refused");
    if (ch.v !== PROTOCOL_VERSION) { outdated(); return null; }
    if (typeof ch.nonceS !== "string" || typeof ch.session !== "string") throw new Error("bad challenge");
    const nonceC = b64u(randomBytes(16));
    let mac: string, Ks: Uint8Array;
    try {
      const K = fromB64u(c.key);
      mac = authMac(K, ch.nonceS, nonceC);
      Ks = sessionKey(K, ch.nonceS, nonceC);
    } catch { giveUp(); return null; }
    const answer = await post("/api/auth", JSON.stringify({ t: "auth", device: c.device, nonceC, mac }), ch.session);
    if (current !== link) return null;
    const ready = answer.json;
    const code = closeCode(ready);
    if (code !== null) { onClose(code); return null; }
    if (answer.response.status !== 200 || !ready || ready.t !== "ready" || typeof ready.session !== "string") throw new Error("sign-in refused");
    const info = ready as ReadyInfo;
    const pageVersion = options.pageVersion ?? buildVersion();
    if (pageVersion && info.appVersion !== pageVersion) { outdated(); return null; } // a reload loads the matching page
    session = { id: ready.session, Ks, seq: 0 };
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
    sendVis();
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
        session = null;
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
      case "pong": clearTimeout(pongTimer); return;
      case "identify":
      case "bye": options.onControl?.(f as { t: string }); return; // a bye is followed by the close frame with its code
      case "close": onClose(typeof f.code === "number" ? f.code : 1006); return;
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
        // 202 taken; 409 (seq) and 429 (rate) dropped like on the socket; a closing session sends its close frame on
        // the stream. 401: the session ended on the PC.
        if (status === 401) { session = null; lost(); return; }
      }
    } finally { if (pumping === current) pumping = -1; }
  }

  const enqueue = (item: Outgoing) => { if (!open) return; queue.push(item); void pump(); };
  const sendVis = () => enqueue({ frame: { t: "vis", visible: env.document?.visibilityState !== "hidden", w: env.innerWidth ?? 0, h: env.innerHeight ?? 0 } });
  const probe = () => {
    enqueue({ frame: { t: "ping" } });
    clearTimeout(pongTimer);
    pongTimer = setTimeout(lost, PROBE_WAIT_MS);
  };

  /** The page went to the back (tell the PC) or came back (check the link, or connect at once). */
  function visibilityChanged() {
    if (stopped) return;
    if (env.document?.visibilityState === "hidden") { sendVis(); return; }
    if (open) { sendVis(); probe(); return; }
    attempt = 0;
    void connect();
  }
  const watchVisibility = options.watchVisibility !== false;
  if (watchVisibility) env.document?.addEventListener?.("visibilitychange", visibilityChanged);
  env.addEventListener?.("resize", sendVis);

  // Start on the next turn so the caller can register its state listener first.
  queueMicrotask(() => void connect());

  return {
    kind: "http",
    send(r) {
      if (open) enqueue({ cmd: r });
      else if (!stopped && credentials) outbox.push(r); // sent once the stream is open; dropped if the link goes down first
    },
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
      env.removeEventListener?.("resize", sendVis);
      detach();
      session = null;
      setState("closed");
    },
  };
}

export interface DeviceTransportOptions extends SocketOptions {
  /** fetch for the HTTP fallback (tests inject a fake). */
  fetchImpl?: FetchLike;
  /** CONNECTING on the socket longer than this switches to HTTP. Default CONNECT_LIMIT_MS. */
  connectLimitMs?: number;
}

/**
 * The transport of the phone page: the WebSocket (socketTransport), and HTTP (httpTransport) when the socket hangs –
 * after FAILED_CONNECTS failed connects in a row or more than CONNECT_LIMIT_MS CONNECTING. On the next return to the
 * front it tries the socket again. Pairing never leaves the socket. Same arguments and API as socketTransport; `kind`
 * says which one carries the link right now.
 */
export function createDeviceTransport(url: string, initial: SocketCredentials, options: DeviceTransportOptions = {}): SocketTransport {
  const env = globalThis as unknown as Env;
  const connectLimit = options.connectLimitMs ?? CONNECT_LIMIT_MS;
  let credentials = initial;
  let mode: "socket" | "http" = "socket";
  let active: (HostTransport & { close(): void }) | null = null;
  let http: HttpTransport | null = null;
  let unsubscribe: (() => void) | null = null;
  let state: TransportState | undefined;
  const stateListeners = new Set<(s: TransportState) => void>();
  let messageHandler: (data: unknown) => void = () => undefined;
  let failures = 0;
  let connecting = false;
  let connectTimer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const setState = (s: TransportState) => {
    if (state === s) return;
    state = s;
    for (const fn of [...stateListeners]) fn(s);
  };
  const paired = (c: SocketCredentials): c is Credentials => !!c && "key" in c;

  function stopActive() {
    clearTimeout(connectTimer);
    connecting = false;
    const t = active;
    active = null; http = null;
    unsubscribe?.(); unsubscribe = null;
    t?.close();
  }

  function carryOn(t: HostTransport & { close(): void }) {
    active = t;
    t.onMessage((data) => { if (active === t) messageHandler(data); });
    unsubscribe = t.onState((s) => {
      if (active !== t) return;
      if (mode === "socket") watchSocket(s);
      setState(s);
    });
  }

  function startSocket() {
    stopActive();
    mode = "socket"; failures = 0;
    carryOn(socketTransport(url, credentials, {
      ...options,
      // The close 4000 after a pairing is no failed connect.
      onPaired: (c) => { credentials = c; failures = 0; connecting = false; options.onPaired?.(c); },
    }));
  }

  function startHttp() {
    stopActive();
    mode = "http";
    const t = httpTransport(httpBase(url), credentials as Credentials, {
      pageVersion: options.pageVersion, form: options.form, fetchImpl: options.fetchImpl, backoff: options.backoff,
      onReady: options.onReady, onControl: options.onControl, onUnpaired: options.onUnpaired, watchVisibility: false,
    });
    http = t;
    carryOn(t);
  }

  /** Counts failed connects and times CONNECTING; pairing never leaves the socket (HTTP cannot pair). */
  function watchSocket(s: TransportState) {
    clearTimeout(connectTimer);
    if (s === "connecting") {
      connecting = true;
      if (paired(credentials)) connectTimer = setTimeout(fallBack, connectLimit);
      return;
    }
    if (s === "open") { failures = 0; connecting = false; return; }
    if (s === "closed" && connecting) {
      connecting = false;
      if (paired(credentials) && ++failures >= FAILED_CONNECTS) fallBack();
      return;
    }
    connecting = false;
  }

  function fallBack() {
    if (closed || mode !== "socket" || !paired(credentials)) return;
    startHttp();
  }

  /** Registered before the inner transports' own listeners. Back in front on HTTP: the socket gets another chance. */
  const onVisibility = () => {
    if (closed) return;
    if (env.document?.visibilityState === "hidden") { http?.visibilityChanged(); return; }
    if (mode === "socket") { failures = 0; return; }
    if (!paired(credentials) || state === "unpaired" || state === "outdated") return;
    // Answers still on the HTTP stream are lost with it: the page sees the link drop and asks init again.
    if (state === "open") setState("closed");
    startSocket();
  };
  env.document?.addEventListener?.("visibilitychange", onVisibility);

  startSocket();

  return {
    get kind() { return mode; },
    send(r) { active?.send(r); },
    onMessage(handler) { messageHandler = handler; },
    ready: () => credentials !== null,
    onState(fn) {
      stateListeners.add(fn);
      if (state) fn(state);
      return () => { stateListeners.delete(fn); };
    },
    close() {
      closed = true;
      env.document?.removeEventListener?.("visibilitychange", onVisibility);
      stopActive();
      setState("closed");
    },
    setCredentials(c) {
      credentials = c;
      closed = false;
      stopActive();
      setState("closed");
      startSocket();
    },
  };
}
