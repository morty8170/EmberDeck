// Transport of a phone or tablet: one WebSocket to the PC, protocol v1 (protocol.ts). The first frame is the host's
// challenge; the device answers with hello and then either auth (paired) or pair (first connection). Commands are
// signed with a session key, so a command frame that is not from the paired device is dropped by the host.
import type { HostRequest, HostTransport, TransportState } from "../transportTypes";
import { authMac, b64u, commandMac, deviceKey, fromB64u, pairProof, randomBytes, sessionKey, CloseCode } from "./protocol";
import type { Credentials } from "./credentials";

/** Either a paired device (device id + key) or the secret of a pairing offer (QR code or manual code). */
export type SocketCredentials = Credentials | { pairSecret: string; name: string } | null;

export interface SocketOptions {
  /** Version of the loaded page; "outdated" when the PC reports another one. Empty/undefined: not checked. */
  pageVersion?: string;
  form?: "phone" | "tablet" | "desktop";
  /** WebSocket constructor (tests inject a fake). */
  WebSocketImpl?: new (url: string) => SocketLike;
  onPairWait?: (compare: string) => void;
  onPaired?: (credentials: Credentials) => void;
  /** The host ended the pairing or no longer knows this device. */
  onUnpaired?: () => void;
  onReady?: (info: ReadyInfo) => void;
}

export interface ReadyInfo { tier?: string; scopes?: unknown; cap?: unknown; secure?: boolean; layout?: string | null; appVersion?: string }

export interface SocketLike {
  onopen: ((e: unknown) => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: { code: number }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  send(data: string): void;
  close(code?: number): void;
}

export type SocketTransport = HostTransport & { close(): void; setCredentials(c: SocketCredentials): void };

const PING_MS = 15_000;
const PONG_WAIT_MS = 10_000;
/** Version of the loaded page (see vite.config.ts); empty where unknown. */
export const buildVersion = (): string => (typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "");
export const backoffMs = (attempt: number) => Math.min(1000 * 2 ** attempt, 15_000);

export function socketTransport(url: string, initial: SocketCredentials, options: SocketOptions = {}): SocketTransport {
  let credentials = initial;
  let state: TransportState | undefined;
  const stateListeners = new Set<(s: TransportState) => void>();
  let messageHandler: (data: unknown) => void = () => undefined;
  let ws: SocketLike | null = null;
  let attempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let pingTimer: ReturnType<typeof setInterval> | undefined;
  let pongTimer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let open = false;
  let seq = 0;
  let Ks: Uint8Array | null = null;
  let nonceS = "";
  let nonceC = "";
  let outbox: HostRequest[] = [];
  let pairedNow: Credentials | null = null;

  const setState = (s: TransportState) => {
    if (state === s) return;
    state = s;
    for (const fn of [...stateListeners]) fn(s);
  };
  const clearLinkTimers = () => { clearInterval(pingTimer); clearTimeout(pongTimer); pingTimer = pongTimer = undefined; };
  const sendFrame = (frame: unknown) => { try { ws?.send(JSON.stringify(frame)); } catch { /* socket gone: onclose follows */ } };
  const sendVis = () => {
    if (!open) return;
    const g = globalThis as unknown as { document?: { visibilityState?: string }; innerWidth?: number; innerHeight?: number };
    sendFrame({ t: "vis", visible: g.document?.visibilityState !== "hidden", w: g.innerWidth ?? 0, h: g.innerHeight ?? 0 });
  };
  const flush = () => {
    const queued = outbox; outbox = [];
    for (const r of queued) sendCommand(r);
  };
  const sendCommand = (r: HostRequest) => {
    if (!Ks) return;
    const a = JSON.stringify(r.args ?? {});
    seq += 1;
    sendFrame({ id: r.id, seq, method: r.method, a, mac: commandMac(Ks, seq, r.method, a) });
  };

  const scheduleRetry = (immediate = false) => {
    if (stopped) return;
    setState("closed");
    clearTimeout(retryTimer);
    const delay = immediate ? 0 : backoffMs(attempt++);
    retryTimer = setTimeout(connect, delay);
  };

  function connect() {
    if (stopped) return;
    if (!credentials) { setState("unpaired"); return; }
    const Impl = options.WebSocketImpl ?? (globalThis.WebSocket as unknown as new (u: string) => SocketLike);
    setState("connecting");
    open = false; seq = 0; Ks = null; pairedNow = null;
    let socket: SocketLike;
    try { socket = new Impl(url); } catch { scheduleRetry(); return; }
    ws = socket;
    socket.onmessage = (e) => { if (ws === socket) onFrame(e.data); };
    socket.onclose = (e) => { if (ws === socket) onClose(e.code); };
    socket.onerror = () => undefined; // onclose follows and decides
  }

  function onFrame(data: unknown) {
    if (typeof data !== "string") return;
    let f: Record<string, unknown>;
    try { f = JSON.parse(data) as Record<string, unknown>; } catch { return; }
    if (!f || typeof f !== "object") return;
    switch (f.t) {
      case "challenge": return onChallenge(f);
      case "ready": return onReady(f);
      case "pairWait": options.onPairWait?.(String(f.compare ?? "")); return;
      case "paired": return onPaired(f);
      case "pong": clearTimeout(pongTimer); return;
      case "bye": return; // the close frame follows with its own code
      case undefined:
        // {id,result,error} / {event,data}: only after sign-in
        if (open) messageHandler(f);
        return;
      default: return;
    }
  }

  function onChallenge(f: Record<string, unknown>) {
    if (typeof f.nonceS !== "string" || !credentials) return;
    nonceS = f.nonceS;
    nonceC = b64u(randomBytes(16));
    const g = globalThis as unknown as { innerWidth?: number; innerHeight?: number; devicePixelRatio?: number };
    sendFrame({ t: "hello", w: g.innerWidth ?? 0, h: g.innerHeight ?? 0, dpr: g.devicePixelRatio ?? 1, form: options.form ?? "phone" });
    if ("key" in credentials) {
      const K = fromB64u(credentials.key);
      Ks = sessionKey(K, nonceS, nonceC);
      sendFrame({ t: "auth", device: credentials.device, nonceC, mac: authMac(K, nonceS, nonceC) });
    } else {
      const S = fromB64u(credentials.pairSecret);
      pairedNow = { device: "", key: b64u(deviceKey(S, nonceS, nonceC)) };
      sendFrame({ t: "pair", nonceC, name: credentials.name, proof: pairProof(S, nonceS, nonceC, credentials.name) });
    }
  }

  function onReady(f: Record<string, unknown>) {
    const info = f as ReadyInfo;
    const pageVersion = options.pageVersion ?? buildVersion();
    if (pageVersion && info.appVersion !== pageVersion) {
      stopped = true; // a reload loads the matching page; reconnecting would only repeat this
      setState("outdated");
      closeSocket();
      return;
    }
    open = true; attempt = 0;
    setState("open");
    options.onReady?.(info);
    sendVis();
    clearLinkTimers();
    pingTimer = setInterval(() => {
      sendFrame({ t: "ping" });
      clearTimeout(pongTimer);
      pongTimer = setTimeout(() => closeSocket(), PONG_WAIT_MS);
    }, PING_MS);
    flush();
  }

  function onPaired(f: Record<string, unknown>) {
    if (typeof f.device === "string" && pairedNow) {
      const c = { device: f.device, key: pairedNow.key };
      credentials = c; // the close 4000 that follows reconnects with these
      options.onPaired?.(c);
    }
  }

  function onClose(code: number) {
    clearLinkTimers();
    open = false; Ks = null; ws = null; outbox = [];
    if (stopped) return;
    if (code === CloseCode.Paired) { scheduleRetry(true); return; }
    if (code === CloseCode.BadAuth || code === CloseCode.Revoked || code === CloseCode.PairingClosed) {
      stopped = true;
      setState("unpaired");
      options.onUnpaired?.();
      return;
    }
    scheduleRetry();
  }

  function closeSocket() {
    const s = ws;
    if (!s) return;
    try { s.close(1000); } catch { /* already closed */ }
  }

  const g = globalThis as unknown as { document?: { addEventListener?: (n: string, h: () => void) => void }; addEventListener?: (n: string, h: () => void) => void };
  g.document?.addEventListener?.("visibilitychange", sendVis);
  g.addEventListener?.("resize", sendVis);

  // Start on the next turn so the caller can register its state listener first.
  queueMicrotask(connect);

  return {
    kind: "socket",
    send(r) {
      if (open) sendCommand(r);
      else if (state === "connecting") outbox.push(r);
    },
    onMessage(handler) { messageHandler = handler; },
    ready: () => credentials !== null,
    onState(fn) {
      stateListeners.add(fn);
      if (state) fn(state);
      return () => { stateListeners.delete(fn); };
    },
    close() {
      stopped = true;
      clearTimeout(retryTimer);
      clearLinkTimers();
      closeSocket();
      setState("closed");
    },
    setCredentials(c) {
      credentials = c;
      stopped = false; attempt = 0;
      clearTimeout(retryTimer);
      clearLinkTimers();
      const old = ws;
      ws = null; open = false; Ks = null; outbox = [];
      try { old?.close(1000); } catch { /* already closed */ }
      connect();
    },
  };
}
