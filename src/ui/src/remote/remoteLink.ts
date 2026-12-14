// The phone page's own view of its link to the PC, for the screens around the dashboard (pairing, connection states,
// identify): state of the transport, the pairing in progress and its compare code, what the PC said in `ready` (data
// areas, unencrypted link) and when the link was last there. Built once at start (remoteMain.tsx) together with the
// transport the bridge uses; React reads it through `subscribe`/`get`.
import type { RemoteTierName } from "../commands";
import type { HostTransport, TransportState } from "../transportTypes";
import { clearCredentials, loadCredentials, saveCredentials } from "./credentials";
import { createDeviceTransport, type FetchLike } from "./httpTransport";
import { applyPreviewInsets, type InsetsRoot } from "./previewInsets";
import { createPreviewTransport } from "./previewTransport";
import { parseScopes, type Scope } from "./scopes";
import type { SocketLike } from "./socketTransport";

export type LinkRole = "remote" | "preview";

export interface LinkState {
  role: LinkRole;
  state: TransportState;
  /** This device holds a key for this PC. */
  paired: boolean;
  /** A pairing secret was sent and the PC has not answered yet. */
  pairing: boolean;
  /** The six digits both screens show while the PC asks for confirmation. */
  compare: string | null;
  /** removed: the PC no longer knows this device; refused: the pairing was refused, expired or not ours. */
  problem: "removed" | "refused" | null;
  /** Data areas of this device (null: not known). */
  scopes: readonly Scope[] | null;
  /** False: the link is unencrypted (WLAN over HTTP); true: USB (localhost). */
  secure: boolean | null;
  /** The device's tier as the PC said in `ready` (null: not known). */
  tier: RemoteTierName | null;
  /** The last time the link was there (ms since 1970), also from an earlier visit. */
  lastConnected: number | null;
  /** The link was open at least once since the page loaded. */
  everOpen: boolean;
  /** Connection attempts that failed since the link was last open (0: still trying the first time, or open). The check of
   * a link that was open (back from the lock screen) does not count when it fails: only the attempts after it. */
  attemptsFailed: number;
  /** Since when the link is not open (ms since 1970; null while open or unpaired). */
  awaySince: number | null;
  /** "Identifizieren" on the PC: the name to show large for a few seconds. */
  identify: { name: string; at: number } | null;
}

export interface RemoteLink {
  transport: HostTransport;
  get(): LinkState;
  subscribe(listener: () => void): () => void;
  /** Starts pairing with the secret of the QR code or of the short code (base64url) and this device's name. */
  pair(secret: string, name: string): void;
  /** Forgets this PC's key on this device; the pairing screen follows. */
  forget(): void;
}

/** Reconnecting while the PC sleeps or is off: 5 s, 10 s, 20 s, then every 30 s, each +-20 %. Coming back to the front
 * (lock screen, app switch) tries at once anyway (socketTransport). */
export const remoteBackoff = (attempt: number, random: () => number = Math.random) => Math.min(5000 * 2 ** attempt, 30_000) * (0.8 + 0.4 * random());

const seenKey = () => { try { return `emberdeck.remote.seen.${globalThis.location?.origin ?? ""}`; } catch { return "emberdeck.remote.seen."; } };
function readSeen(): number | null {
  try { const v = Number(globalThis.localStorage?.getItem(seenKey())); return Number.isFinite(v) && v > 0 ? v : null; } catch { return null; }
}
function writeSeen(time: number) { try { globalThis.localStorage?.setItem(seenKey(), String(time)); } catch { /* storage unavailable: this visit only */ } }

function store(initial: LinkState) {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(patch: Partial<LinkState>) {
      state = { ...state, ...patch };
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

export interface SocketLinkOptions {
  url: string;
  form: "phone" | "tablet";
  WebSocketImpl?: new (url: string) => SocketLike;
  /** fetch for the HTTP fallback (tests inject a fake). */
  fetchImpl?: FetchLike;
  backoff?: (attempt: number) => number;
  pageVersion?: string;
  now?: () => number;
}

/** A phone or tablet: the socket to the PC (HTTP when Safari's socket hangs, createDeviceTransport), with the key kept
 * on this device (credentials.ts). */
export function createSocketLink(options: SocketLinkOptions): RemoteLink {
  const now = options.now ?? Date.now;
  const credentials = loadCredentials();
  const s = store({
    role: "remote", state: credentials ? "connecting" : "unpaired", paired: !!credentials, pairing: false, compare: null, problem: null,
    scopes: null, secure: null, tier: null, lastConnected: readSeen(), everOpen: false, attemptsFailed: 0, awaySince: credentials ? now() : null, identify: null,
  });
  const seen = () => { const time = now(); writeSeen(time); return time; };
  // The transport checks a link that says it is open ("connecting" from "open", socketTransport's probe): a check that
  // fails is no failed attempt of a PC that is away (it fails after every lock screen); the attempts after it count.
  let checking = false;
  const transport = createDeviceTransport(options.url, credentials, {
    form: options.form,
    WebSocketImpl: options.WebSocketImpl,
    fetchImpl: options.fetchImpl,
    backoff: options.backoff ?? ((n) => remoteBackoff(n)),
    pageVersion: options.pageVersion,
    onPairWait: (compare) => s.set({ compare }),
    onPaired: (c) => { saveCredentials(c); s.set({ paired: true, pairing: false, compare: null, problem: null }); },
    onUnpaired: () => {
      const removed = s.get().paired;
      clearCredentials();
      s.set({ paired: false, pairing: false, compare: null, problem: removed ? "removed" : "refused" });
    },
    onReady: (info) => s.set({ scopes: parseScopes(info.scopes), secure: typeof info.secure === "boolean" ? info.secure : null,
      tier: (["view", "control", "launch"] as const).find((tier) => tier === info.tier) ?? null, everOpen: true, lastConnected: seen() }),
    onControl: (frame) => { if (frame.t === "identify") s.set({ identify: { name: typeof frame.name === "string" ? frame.name : "", at: now() } }); },
  });
  transport.onState((state) => {
    const before = s.get().state;
    if (before === "open" && state === "connecting") checking = true;
    const failed = before === "connecting" && state === "closed" && !checking;
    if (state !== "connecting") checking = false;
    const away = state === "connecting" || state === "closed";
    s.set({
      state,
      attemptsFailed: state === "open" ? 0 : s.get().attemptsFailed + (failed ? 1 : 0),
      awaySince: away ? s.get().awaySince ?? now() : null,
      ...(before === "open" && state !== "open" ? { lastConnected: seen() } : {}),
    });
  });
  return {
    transport,
    get: s.get,
    subscribe: s.subscribe,
    pair(secret, name) {
      s.set({ pairing: true, compare: null, problem: null });
      transport.setCredentials({ pairSecret: secret, name });
    },
    forget() {
      clearCredentials();
      s.set({ paired: false, pairing: false, compare: null, problem: null });
      transport.setCredentials(null);
    },
  };
}

/** The device center's preview: the panel window is the host; it tells the data areas of the shown device with a
 * `{t:"scopes"}` frame (with `secure: true, tier: "launch"` for a device whose USB session may start tiles, so the preview
 * shows them as that device does) and the safe area of the device frame drawn around the page with `{t:"insets"}`
 * (preview/previewHost.ts). Never pairs, never forgets, never starts anything (widgets/deviceStart.ts). */
export function createPreviewLink(page: Parameters<typeof createPreviewTransport>[0] & { document?: { documentElement: InsetsRoot } } = window): RemoteLink {
  const transport = createPreviewTransport(page);
  const open = transport.ready();
  const s = store({
    role: "preview", state: open ? "open" : "closed", paired: true, pairing: false, compare: null, problem: null,
    scopes: null, secure: null, tier: null, lastConnected: null, everOpen: open, attemptsFailed: 0, awaySince: null, identify: null,
  });
  transport.onMessage((data) => {
    const frame = data as { t?: unknown; scopes?: unknown; insets?: unknown; secure?: unknown; tier?: unknown } | null;
    if (!frame || typeof frame !== "object") return;
    if (frame.t === "scopes") {
      // The paired device's tier as the device has it (a "Nur ansehen" preview shows volumes read-only); the link counts
      // as secure only for launch tiles over USB.
      const tier = (["view", "control", "launch"] as const).find((name) => name === frame.tier) ?? null;
      const launch = frame.secure === true && tier === "launch";
      s.set({ scopes: parseScopes(frame.scopes), secure: launch ? true : null, tier });
    }
    else if (frame.t === "insets") applyPreviewInsets(page.document?.documentElement, frame.insets);
  });
  return { transport, get: s.get, subscribe: s.subscribe, pair: () => undefined, forget: () => undefined };
}
