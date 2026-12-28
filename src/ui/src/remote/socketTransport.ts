// Transport of a phone or tablet: one WebSocket to the PC, protocol v1 (protocol.ts). The first frame is the host's
// challenge; the device answers with hello and then either auth (paired) or pair (first connection). Commands are
// signed with a session key, so a command frame that is not from the paired device is dropped by the host.
import type { HostRequest, HostTransport, TransportState } from "../transportTypes";
import { helloClient } from "./appBridge";
import { currentDevice } from "./device";
import { authMac, b64u, commandMac, compareCode, deviceKey, fromB64u, linkSession, pairProof, randomBytes, readyMac, redeemProof, sameMac, sessionKey, unwrapHandover, vpnMac,
  CloseCode, PROTOCOL_VERSION, type KeptSession, type LinkSession } from "./protocol";
import { pageReport, sizeReporter } from "./screenReport";
import type { Credentials } from "./credentials";

/** A paired device handed over to the remote access's VPN address (#handover=, handover.ts): its id, the PC's nonce and the
 * token the page at home worked out with its key (base64url). Redeemed once, over the socket only. */
export interface HandoverCredentials { handover: { device: string; nonce: string; token: string } }

/** Either a paired device (device id + key), the secret of a pairing offer (QR code or manual code), or a handover. */
export type SocketCredentials = Credentials | { pairSecret: string; name: string } | HandoverCredentials | null;

/** The remote access's address as the PC's session said it ({"t":"vpn"}, MAC checked): origins, each null when none. */
export interface VpnRoute { origin: string | null; named: string | null }

export interface SocketOptions {
  /** Version of the loaded page; "outdated" when the PC reports another one. Empty/undefined: not checked. */
  pageVersion?: string;
  form?: "phone" | "tablet" | "desktop";
  /** WebSocket constructor (tests inject a fake). */
  WebSocketImpl?: new (url: string) => SocketLike;
  /** Delay before reconnect attempt n (0-based) in ms. Default: 1 s doubling to 15 s, with +-20 % jitter. */
  backoff?: (attempt: number) => number;
  /** The six digits to show while the PC asks for confirmation; computed here and equal to the host's. */
  onPairWait?: (compare: string) => void;
  onPaired?: (credentials: Credentials) => void;
  /** The host ended the pairing, no longer knows this device, or the key/secret on this device is unusable. `code`: the
   * close code that said so (none: this device found its key or secret unusable, or the PC was not the one it pairs with).
   * `forget`: the stored key may go – only when this connection's host proved itself with the key before the close
   * (its ready frame's MAC), or the key itself is unusable. A bare close code proves nothing (anything that answers on
   * the cable's port or in the network can send one), so the key then stays (integration I1, B13). */
  onUnpaired?: (code?: number, forget?: boolean) => void;
  onReady?: (info: ReadyInfo) => void;
  /** Control frames the transport does not act on itself: `identify` and `bye`. */
  onControl?: (frame: { t: string; [key: string]: unknown }) => void;
  /** Whether this page keeps an address for on the road (remote/road.ts): the PC then also says when that way is off. */
  keepsRoad?: () => boolean;
  /** This link goes to another address than the page's own (on the road): the origin put before the session's picture paths
   * ("/m/<cap>/…"). Whatever answers there counts only once it showed this device's key: without that it neither ends the
   * pairing nor calls the page outdated. */
  pictures?: string;
  /** The PC, which showed the device's key, runs another version than this page. */
  onOutdated?: () => void;
}

/** The host's ready frame (RemoteServer.Http.cs ReadyFrame): `name`, `haScripts`, `pcActions`, `pcControl`,
 * `discordControl`, `agentApprovals` and `files` are the device's stored name and own grants, for the way to a refused right
 * (remote/grants.ts, R43). `mac` (protocol.ts readyMac) is checked by the transports before they trust the frame. */
export interface ReadyInfo { tier?: string; scopes?: unknown; cap?: unknown; secure?: boolean; layout?: string | null; appVersion?: string; name?: unknown; haScripts?: unknown; pcActions?: unknown;
  pcControl?: unknown; discordControl?: unknown; agentApprovals?: unknown; files?: unknown;
  /** The versionCode of the Android app's APK in this EmberDeck (host, optional): the app compares it with its own. */
  appShipped?: unknown; appAutoUpdate?: unknown; mac?: unknown }

export interface SocketLike {
  onopen: ((e: unknown) => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: { code: number }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  send(data: string): void;
  close(code?: number): void;
}

export type SocketTransport = HostTransport & {
  /** Waiting for its next attempt: now instead of after the pause (false: it is connected or connecting, or it ended). */
  hurry?(): boolean;
  /** The page is back although no visibility change said so: checks the link, or connects at once. */
  wake?(): void;
  close(): void; setCredentials(c: SocketCredentials): void;
  /** Sends a control frame without MAC on the signed-in session ("diag"); false while no session is open. */
  control(frame: { t: string }): boolean;
  /** The signed-in session while it is open (also while the page only checks it), else null. */
  session(): LinkSession | null;
};

const PING_MS = 15_000;
const PONG_WAIT_MS = 10_000;
/** After the page comes back to the front a silent link is given this long before it counts as dead. */
const PROBE_WAIT_MS = 3_000;
/** Version of the loaded page (see vite.config.ts); empty where unknown. */
export const buildVersion = (): string => (typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "");
/** 1 s, 2 s, 4 s ... at most 15 s, each +-20 % (so many phones do not reconnect in the same instant). */
export const backoffMs = (attempt: number, random: () => number = Math.random) => Math.min(1000 * 2 ** attempt, 15_000) * (0.8 + 0.4 * random());

type Env = {
  document?: { visibilityState?: string; addEventListener?: (n: string, h: () => void) => void; removeEventListener?: (n: string, h: () => void) => void };
  devicePixelRatio?: number;
};

/** Both transports report the same for the PC's preview: the page and its screen (screenReport.ts) and a coarse frame type.
 * No user agent, no model. */
export function deviceHello(form: SocketOptions["form"], keepsRoad = false) {
  const env = globalThis as unknown as Env;
  const client = helloClient();
  const { platform } = currentDevice();
  const look = client || platform === "android" ? "android" : platform === "iphone" || platform === "ipad" ? "ios" : undefined;
  return { t: "hello", ...pageReport(), dpr: env.devicePixelRatio ?? 1, form: form ?? "phone", platform: look, client, ...(keepsRoad ? { road: true } : {}) };
}

export function socketTransport(url: string, initial: SocketCredentials, options: SocketOptions = {}): SocketTransport {
  const env = globalThis as unknown as Env;
  const backoff = options.backoff ?? ((n: number) => backoffMs(n));
  const elsewhere = !!options.pictures;
  let credentials = initial;
  let state: TransportState | undefined = credentials ? "connecting" : "unpaired";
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
  let session: KeptSession | null = null;
  /** The session is over (or never came to be): its key goes with it. */
  function dropKey() {
    session?.end();
    session = null;
    Ks?.fill(0);
    Ks = null;
  }
  let outbox: HostRequest[] = [];
  let pairedNow: Credentials | null = null;
  let localCompare = "";
  let pairedFrameSeen = false;
  // A handover sent on this connection: its token and nonces, to unwrap the PC's answer (null: none).
  let redeeming: { token: Uint8Array; nonceS: string; nonceC: string; device: string } | null = null;
  // The ready frame's MAC this connection expects (null: none signed in), and whether its host gave it.
  let expectedReady: string | null = null;
  let hostProven = false;
  // On the road: the session's picture paths as they stand in the PC's frames, and with the address they are at.
  let picturePath: [string, string] | null = null;

  const setState = (s: TransportState) => {
    if (state === s) return;
    state = s;
    for (const fn of [...stateListeners]) fn(s);
  };
  const clearLinkTimers = () => { clearInterval(pingTimer); clearTimeout(pongTimer); pingTimer = pongTimer = undefined; };
  const sendFrame = (frame: unknown) => { try { ws?.send(JSON.stringify(frame)); } catch { /* socket gone: onclose follows */ } };
  /** Whether the page is in sight, its size and its screen, to the PC (only on a signed-in link). */
  const size = sizeReporter((frame) => { if (open) sendFrame(frame); });
  const sendCommand = (r: HostRequest) => {
    if (!Ks) return;
    const a = JSON.stringify(r.args ?? {});
    seq += 1;
    sendFrame({ id: r.id, seq, method: r.method, a, mac: commandMac(Ks, seq, r.method, a) });
  };
  const flush = () => {
    const queued = outbox; outbox = [];
    for (const r of queued) sendCommand(r);
  };

  const scheduleRetry = (immediate = false) => {
    if (stopped) return;
    setState("closed");
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, immediate ? 0 : backoff(attempt++));
  };

  /** The link is gone or not trusted any more, whatever the socket still says: detach it and handle it as closed
   * (`immediate`: try again at once instead of after the backoff). */
  function dropLink(immediate = false) {
    const s = ws;
    ws = null;
    try { s?.close(1000); } catch { /* already closed */ }
    onClose(1006, immediate);
  }
  /** Back in front with a link that says it is open (a lock screen may have killed it): "connecting" until the PC
   * answers, so the page marks its data as old at once; a silent link is replaced right away, not after a backoff. */
  const probe = () => {
    setState("connecting");
    sendFrame({ t: "ping" });
    clearTimeout(pongTimer);
    pongTimer = setTimeout(() => dropLink(true), PROBE_WAIT_MS);
  };

  /** A key or secret that cannot be used is the same as no pairing: stop and tell the page (`forget`: the stored key is
   * unusable itself; a pairing with a PC that is not the one of the secret leaves a stored key alone). */
  function giveUp(forget: boolean) {
    stopped = true;
    clearLinkTimers(); clearTimeout(retryTimer);
    open = false; dropKey(); outbox = [];
    const s = ws; ws = null;
    try { s?.close(1000); } catch { /* already closed */ }
    setState("unpaired");
    options.onUnpaired?.(undefined, forget);
  }

  /** An answer to a pairing or a handover that is none of ours. At the PC's other address, where a paired page only signs in,
   * anybody may answer: that ends no pairing, the way is tried again later. */
  const notOurs = () => { if (elsewhere) dropLink(); else giveUp(false); };

  function connect() {
    if (stopped) return;
    if (!credentials) { setState("unpaired"); return; }
    const Impl = options.WebSocketImpl ?? (globalThis.WebSocket as unknown as new (u: string) => SocketLike);
    setState("connecting");
    open = false; seq = 0; dropKey(); picturePath = null; pairedNow = null; pairedFrameSeen = false; redeeming = null; expectedReady = null; hostProven = false;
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
    try { f = JSON.parse(picturePath ? data.replaceAll(...picturePath) : data) as Record<string, unknown>; } catch { return; }
    if (!f || typeof f !== "object") return;
    switch (f.t) {
      case "challenge": return onChallenge(f);
      case "ready": return onReady(f);
      case "pairWait": return onPairWait(f);
      case "paired": return onPaired(f);
      case "handedOver": return onHandedOver(f);
      // The remote access's address, only on the signed-in session and only with the session key's MAC.
      case "vpn": {
        if (!open || !Ks) return;
        const origin = typeof f.origin === "string" ? f.origin : null;
        const named = typeof f.named === "string" ? f.named : null;
        if ((f.origin !== null && f.origin !== undefined && origin === null) || (f.named !== null && f.named !== undefined && named === null)) return;
        if (sameMac(f.mac, vpnMac(Ks, origin, named))) options.onControl?.({ t: "vpn", origin, named });
        return;
      }
      case "pong": clearTimeout(pongTimer); if (open) setState("open"); return;
      case "identify":
      case "bye": if (open) options.onControl?.(f as { t: string }); return; // a bye is followed by the close with its own code
      case undefined:
        // {id,result,error} / {event,data}: only after sign-in
        if (open) messageHandler(f);
        return;
      default: return;
    }
  }

  function onChallenge(f: Record<string, unknown>) {
    if (typeof f.nonceS !== "string" || !credentials) return;
    if (f.v !== PROTOCOL_VERSION) { if (!elsewhere) { stopped = true; setState("outdated"); } dropLink(); return; }
    const nonceS = f.nonceS;
    const nonceC = b64u(randomBytes(16));
    sendFrame(deviceHello(options.form, options.keepsRoad?.()));
    if ("handover" in credentials) {
      // The handover of a paired page at home (handover.ts): the proof with its token, never the token itself.
      const { device, nonce, token } = credentials.handover;
      try {
        const t = fromB64u(token);
        redeeming = { token: t, nonceS, nonceC, device };
        sendFrame({ t: "handover", device, nonce, nonceC, proof: redeemProof(t, nonceS, nonceC) });
      } catch { giveUp(false); }
      return;
    }
    if ("key" in credentials) {
      // Only the stored key itself being unusable may let it go (review M-6); anything the host's challenge brings in
      // that cannot be used drops this link and tries again, the key stays.
      let K: Uint8Array;
      try { K = fromB64u(credentials.key); } catch { giveUp(true); return; }
      try {
        const session = sessionKey(K, nonceS, nonceC);
        const mac = authMac(K, nonceS, nonceC);
        Ks = session;
        expectedReady = readyMac(K, nonceS, nonceC);
        sendFrame({ t: "auth", device: credentials.device, nonceC, mac });
      } catch { dropKey(); expectedReady = null; dropLink(); }
      return;
    }
    try {
      const S = fromB64u(credentials.pairSecret);
      pairedNow = { device: "", key: b64u(deviceKey(S, nonceS, nonceC)) };
      localCompare = compareCode(S, nonceS, nonceC);
      sendFrame({ t: "pair", nonceC, name: credentials.name, proof: pairProof(S, nonceS, nonceC, credentials.name) });
    } catch { giveUp(false); }
  }

  function onPairWait(f: Record<string, unknown>) {
    if (!localCompare || f.compare !== localCompare) { notOurs(); return; } // not the PC we hold the secret of
    options.onPairWait?.(localCompare);
  }

  function onReady(f: Record<string, unknown>) {
    const pageVersion = options.pageVersion ?? buildVersion();
    // Only the PC that holds this device's key answers the sign-in with this MAC: anything else is not trusted – no open
    // link, no data, no rights from it; the link is dropped and tried again later. An EmberDeck from before the MAC
    // (review M-3: no MAC and another version) is the outdated case: a reload loads that PC's own page, nothing trusted.
    if (!sameMac(f.mac, expectedReady)) {
      expectedReady = null;
      if (!elsewhere && f.mac === undefined && pageVersion && f.appVersion !== pageVersion) { stopped = true; setState("outdated"); }
      dropLink();
      return;
    }
    expectedReady = null;
    hostProven = true;
    const info = f as ReadyInfo;
    if (pageVersion && info.appVersion !== pageVersion) {
      stopped = true; // a reload loads the matching page; reconnecting would only repeat this
      options.onOutdated?.();
      setState("outdated");
      dropLink();
      return;
    }
    open = true; attempt = 0;
    session = linkSession(Ks!);
    const path = options.pictures && typeof info.cap === "string" ? `/m/${info.cap}/` : null;
    picturePath = path ? [`"${path}`, `"${options.pictures}${path}`] : null;
    setState("open");
    options.onReady?.(info);
    size.now();
    clearLinkTimers();
    pingTimer = setInterval(() => {
      sendFrame({ t: "ping" });
      clearTimeout(pongTimer);
      pongTimer = setTimeout(dropLink, PONG_WAIT_MS);
    }, PING_MS);
    flush();
  }

  function onPaired(f: Record<string, unknown>) {
    if (typeof f.device === "string" && pairedNow) {
      const c = { device: f.device, key: pairedNow.key };
      credentials = c; // the close 4000 that follows reconnects with these
      pairedFrameSeen = true;
      options.onPaired?.(c);
    }
  }

  /** The PC took the handover: the device's own credential for this address, unwrapped with the token and proven with its
   * MAC (protocol.ts unwrapHandover); the close 4000 that follows signs in with it. Anything else is no handover. */
  function onHandedOver(f: Record<string, unknown>) {
    const r = redeeming;
    redeeming = null;
    const key = r && f.device === r.device ? unwrapHandover(r.token, r.nonceS, r.nonceC, f.key, f.mac) : null;
    if (!r || !key) { notOurs(); return; }
    const c = { device: r.device, key: b64u(key) };
    credentials = c;
    pairedFrameSeen = true;
    options.onPaired?.(c);
  }

  function onClose(code: number, immediate = false) {
    const proven = hostProven;
    hostProven = false;
    clearLinkTimers();
    open = false; dropKey(); ws = null; outbox = [];
    if (stopped) return;
    if (code === CloseCode.Paired && pairedFrameSeen) { pairedFrameSeen = false; scheduleRetry(true); return; }
    // A pairing locked after too many wrong tries would only be locked again by trying the same secret.
    const pairingLocked = code === CloseCode.TooManyTries && !!credentials && !("key" in credentials);
    if ((proven || !elsewhere) && (code === CloseCode.BadAuth || code === CloseCode.Revoked || code === CloseCode.PairingClosed || pairingLocked)) {
      stopped = true;
      setState("unpaired");
      options.onUnpaired?.(code, proven);
      return;
    }
    scheduleRetry(immediate);
  }

  /** The page came back to the front (iOS lock screen, app switch): do not wait out a backoff or a dead link. */
  const onVisibility = () => {
    if (stopped) return;
    if (env.document?.visibilityState === "hidden") { size.now(); return; }
    if (open) { size.now(); probe(); return; }
    clearTimeout(retryTimer);
    attempt = 0;
    const s = ws; ws = null;
    try { s?.close(1000); } catch { /* already closed */ }
    connect();
  };
  env.document?.addEventListener?.("visibilitychange", onVisibility);

  // Start on the next turn so the caller can register its state listener first.
  queueMicrotask(connect);

  return {
    kind: "socket",
    send(r) {
      if (open) sendCommand(r);
      else if (!stopped && credentials) outbox.push(r); // sent after sign-in; dropped if the link goes down first
    },
    control(frame) {
      if (!open) return false;
      sendFrame(frame);
      return true;
    },
    session: () => (open && session ? session.link : null),
    hurry() {
      if (stopped || ws || !credentials) return false;
      clearTimeout(retryTimer);
      connect();
      return true;
    },
    wake: onVisibility,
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
      env.document?.removeEventListener?.("visibilitychange", onVisibility);
      size.stop();
      const s = ws; ws = null; open = false; dropKey(); outbox = [];
      try { s?.close(1000); } catch { /* already closed */ }
      setState("closed");
    },
    setCredentials(c) {
      credentials = c;
      stopped = false; attempt = 0;
      clearTimeout(retryTimer);
      clearLinkTimers();
      const old = ws;
      ws = null; open = false; dropKey(); outbox = [];
      try { old?.close(1000); } catch { /* already closed */ }
      setState("closed");
      connect();
    },
  };
}
