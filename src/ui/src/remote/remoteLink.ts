// The phone page's own view of its link to the PC, for the screens around the dashboard (pairing, connection states,
// identify): state of the transport, the pairing in progress and its compare code, what the PC said in `ready` (data
// areas, unencrypted link) and when the link was last there. Built once at start (remoteMain.tsx) together with the
// transport the bridge uses; React reads it through `subscribe`/`get`.
import type { RemoteTierName } from "../commands";
import type { HostTransport, TransportState } from "../transportTypes";
import { sendBootLog } from "./bootLog";
import { appBridge } from "./appBridge";
import { clearCredentials, loadCredentials, loadCredentialsState, saveCredentials, type Credentials } from "./credentials";
import { phoneReportFrame } from "./diagnostics";
import { appVpnUrl, HANDOVER_START, handoverUrl, vpnRoute } from "./handover";
import { CloseCode } from "./protocol";
import { createDeviceTransport, httpBase, type FetchLike } from "./httpTransport";
import type { FileLink } from "./send/lane";
import { applyPreviewInsets, type InsetsRoot } from "./previewInsets";
import { createPreviewTransport } from "./previewTransport";
import { parseScopes, type Scope } from "./scopes";
import { keepRoute, keptRoute, pageAtHome, roadSockets } from "./road";
import { socketTransport, type HandoverCredentials, type SocketLike, type VpnRoute } from "./socketTransport";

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
  /** Why a pairing was refused, as far as the page can tell (PairScreen's help): closed (the code was no longer open at
   * the PC: expired, used or closed), declined (the PC said no or did not answer in time after the comparison code),
   * wrong (the code does not fit), locked (too many wrong tries). Undefined: not known. */
  pairReason?: PairReason | null;
  /** Data areas of this device (null: not known). */
  scopes: readonly Scope[] | null;
  /** False: the link is unencrypted (WLAN over HTTP); true: USB (127.0.0.1). */
  secure: boolean | null;
  /** The device's tier as the PC said in `ready` (null: not known). */
  tier: RemoteTierName | null;
  /** The device's name as the PC stores it (`ready`; null: not known), for the way to a refused right (grants.ts, R43). */
  name: string | null;
  /** Its own grants as the PC said in `ready`: Home Assistant scripts and "PC-Aktionen" (R42); null: not known. */
  haScripts: boolean | null;
  pcActions: boolean | null;
  /** The rights of its own of E10 as the PC says them in `ready` (and the preview's `{t:"scopes"}` frame): "PC-Steuerung",
   * "Discord bedienen", "KI-Freigaben"; null: not known. */
  pcControl: boolean | null;
  discordControl: boolean | null;
  agentApprovals: boolean | null;
  /** "Dateien an den PC senden" (0.36); null or missing: not known, so not allowed. */
  files?: boolean | null;
  /** The versionCode of the Android app's APK in the PC's EmberDeck, as its `ready` says (null or missing: not said). */
  appShipped?: number | null;
  /** Whether plugging the phone in updates an older app by itself ("App automatisch aktualisieren" on the PC). */
  appAutoUpdate?: boolean | null;
  /** The last time the link was there (ms since 1970), also from an earlier visit. */
  lastConnected: number | null;
  /** The link was open at least once since the page loaded. */
  everOpen: boolean;
  /** Connection attempts that failed since the link was last open (0: still trying the first time, or open). The check of
   * a link that was open (back from the lock screen) does not count when it fails: only the attempts after it. */
  attemptsFailed: number;
  /** Since when the link is not open (ms since 1970; null while open or unpaired). */
  awaySince: number | null;
  /** When the PC last opened a session for this page (its `ready`, ms since 1970): also after a switch to the HTTP
   * fallback, whose session opens only once its stream is attached. The wait for the first data counts from here. */
  sessionAt?: number | null;
  /** The PC installs an EmberDeck update: it said so when it ended the link, or this device confirmed one. While the link is
   * away it is no sleeping PC (ConnectionState.tsx). */
  updating?: boolean;
  /** "Identifizieren" on the PC: the name to show large for a few seconds. */
  identify: { name: string; at: number } | null;
  /** The remote access's address as the PC's signed-in session says it ({"t":"vpn"}, MAC checked; null: none or off). */
  vpn?: VpnRoute | null;
  /** The PC said so in this session: its remote access runs right now, and its start page names the way (road.ts). */
  vpnOpen?: boolean;
  /** The link goes to the PC's VPN address although this page has the one of home (road.ts). */
  road?: boolean;
  /** The preview on the stage of the PC's phone and tablet studio: the page of the Start view it keeps showing while it is
   * arranged there; missing or null: the page as it is on the device. */
  stage?: number | null;
}

export interface RemoteLink {
  transport: HostTransport;
  get(): LinkState;
  subscribe(listener: () => void): () => void;
  /** Starts pairing with the secret of the QR code or of the short code (base64url) and this device's name. */
  pair(secret: string, name: string): void;
  /** Forgets this PC's key on this device; the pairing screen follows. */
  forget(): void;
  /** Whether the PC installs the update this device shows (UpdateCard.tsx): a link that ends now ends for it. */
  setUpdating?(on: boolean): void;
  /** The PC's first data arrived (the dashboard is there): tells the PC "ready" once per page load ("diag", 2.2). */
  reportReady?(): void;
  /** Builds the link anew, for a page at home whose link goes through the VPN: a reload would ask the address of home, which
   * does not answer there. */
  reconnect?(): void;
  /** For a page that no longer fits the PC, on the road (road.ts renewal): signs in once more at the VPN address, asks the PC
   * for a handover nonce and answers the address to open (handover.ts); null when the PC does not answer there or gives
   * none, and without a key of its own (the app never hands over). */
  handover?(): Promise<string | null>;
  /** The way of photos and files to the PC (remote/send). Never in the preview. */
  files?: FileLink;
}

/** "handover": a handover from the page at home was refused (expired, used, the switch went off). */
export type PairReason = "closed" | "declined" | "wrong" | "locked" | "handover";
/** The reason of a refused pairing from the close code (socketTransport's onUnpaired) and whether the comparison code
 * was shown already. */
export function pairReasonOf(code: number | undefined, compared: boolean): PairReason {
  if (code === CloseCode.PairingClosed) return compared ? "declined" : "closed";
  if (code === CloseCode.TooManyTries) return "locked";
  return "wrong";
}

/** Reconnecting while the PC sleeps or is off: 5 s, 10 s, 20 s, then every 30 s, each +-20 %. Coming back to the front
 * (lock screen, app switch) tries at once anyway (socketTransport). */
export const remoteBackoff = (attempt: number, random: () => number = Math.random) => Math.min(5000 * 2 ** attempt, 30_000) * (0.8 + 0.4 * random());

const seenKey = () => { try { return `emberdeck.remote.seen.${globalThis.location?.origin ?? ""}`; } catch { return "emberdeck.remote.seen."; } };
function readSeen(): number | null {
  try { const v = Number(globalThis.localStorage?.getItem(seenKey())); return Number.isFinite(v) && v > 0 ? v : null; } catch { return null; }
}
function writeSeen(time: number) { try { globalThis.localStorage?.setItem(seenKey(), String(time)); } catch { /* storage unavailable: this visit only */ } }

const tiers: readonly RemoteTierName[] = ["view", "control", "launch"];
/** What the PC says about this device's rights (the ready frame, or the preview's `{t:"scopes"}` frame), checked field by
 * field: anything that is not of the right type counts as not known. */
export function rightsOf(info: { tier?: unknown; scopes?: unknown; name?: unknown; haScripts?: unknown; pcActions?: unknown; pcControl?: unknown; discordControl?: unknown; agentApprovals?: unknown; files?: unknown }) {
  const flag = (value: unknown) => (typeof value === "boolean" ? value : null);
  return {
    scopes: parseScopes(info.scopes),
    tier: tiers.find((tier) => tier === info.tier) ?? null,
    name: typeof info.name === "string" && info.name.trim() ? info.name : null,
    haScripts: flag(info.haScripts),
    pcActions: flag(info.pcActions),
    pcControl: flag(info.pcControl),
    discordControl: flag(info.discordControl),
    agentApprovals: flag(info.agentApprovals),
    files: flag(info.files),
  };
}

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
  /** A handover from the page at home (#handover=, handover.ts takeHandover): redeemed when this origin holds no key, or the
   * one of an earlier pairing. */
  handover?: HandoverCredentials | null;
}

/** Failed attempts closer together than this count as one: the transport hurries the next one at this address before it tries
 * the PC's other way, and the screens around the dashboard go by attempts with a pause between them. */
export const COUNT_AGAIN_MS = 4000;

/** How long the page waits for the PC's handover nonce. */
const handoverWaitMs = 10_000;

/** How often a page asks the app again for a key it holds but cannot hand over yet (review RA M-4). */
const keyRetryMs = 5000;

/** A phone or tablet: the socket to the PC (HTTP when Safari's socket hangs, createDeviceTransport), with the key kept
 * on this device (credentials.ts). */
export function createSocketLink(options: SocketLinkOptions): RemoteLink {
  const now = options.now ?? Date.now;
  const loaded = loadCredentialsState();
  const credentials = loaded.credentials;
  // A handover from the page at home counts where this origin has no key yet, or the one of another device: the phone was
  // paired anew since. The stored key then stays until the handover worked, and is tried when it did not. The same device's
  // key always wins.
  const offered = appBridge() ? null : options.handover ?? null;
  const handover = offered && credentials?.device !== offered.handover.device ? offered : null;
  // The page of home keeps the way on the road with its key.
  const home = pageAtHome();
  // The app holds a key for this page but cannot hand it over yet (review RA M-4): "connecting", never the pairing screen.
  let keyPending = !credentials && !handover && loaded.pending;
  const known = !!credentials || keyPending || !!handover;
  const s = store({
    role: "remote", state: known ? "connecting" : "unpaired", paired: known, pairing: false, compare: null, problem: null,
    scopes: null, secure: null, tier: null, name: null, haScripts: null, pcActions: null, pcControl: null, discordControl: null, agentApprovals: null, files: null,
    lastConnected: readSeen(), everOpen: false, attemptsFailed: 0, awaySince: known ? now() : null, identify: null,
    vpn: home && credentials ? keptRoute() : null,
  });
  const seen = () => { const time = now(); writeSeen(time); return time; };
  // The transport checks a link that says it is open ("connecting" from "open", socketTransport's probe): a check that
  // fails is no failed attempt of a PC that is away (it fails after every lock screen); the attempts after it count.
  let checking = false;
  let countedAt = -Infinity;
  let readySent = false;
  // A new key the app did not take yet (it refuses a key access while the cable is not proven, appBridge.ts): kept for
  // this page load only and saved again at the next sign-in – never in the page's own storage (integration B7).
  /** Photos and files on their way hear when this device is not paired any more. */
  const forgotten = new Set<(byPerson: boolean) => void>();
  const endFiles = (byPerson: boolean) => { for (const fn of [...forgotten]) fn(byPerson); };
  let unsaved: Credentials | null = null;
  // A handover still to be redeemed (it ends with the PC's answer or its refusal).
  let redeeming = !!handover;
  // The socket at the VPN address where the PC said that it runs another version.
  let outdatedAt: string | null = null;
  const transport = createDeviceTransport(options.url, handover ?? credentials, {
    form: options.form,
    WebSocketImpl: options.WebSocketImpl,
    fetchImpl: options.fetchImpl,
    backoff: options.backoff ?? ((n) => remoteBackoff(n)),
    pageVersion: options.pageVersion,
    road: home ? () => roadSockets(s.get().vpn) : undefined,
    keepsRoad: () => home && !!s.get().vpn,
    // The PC answers on the road only and runs another version: nothing more to try from here, the page has to be another one.
    onRoadOutdated: (address) => { outdatedAt = address; transport.close(); s.set({ state: "outdated" }); },
    onPairWait: (compare) => s.set({ compare }),
    onPaired: (c) => {
      unsaved = saveCredentials(c) ? null : c;
      s.set({ paired: true, pairing: false, compare: null, problem: null, pairReason: null });
      redeeming = false;
    },
    onUnpaired: (code, forget) => {
      const { paired: removed, compare } = s.get();
      unsaved = null;
      if (redeeming && credentials) { redeeming = false; transport.setCredentials(credentials); return; }
      // The key goes only when the PC proved itself with it before it said so (or the key is unusable): a bare close code
      // can come from anything that answers (a program on the cable's port, the network), and must not cost the pairing.
      // Kept, it is tried again on the next load; a new pairing replaces it (integration I1, B13).
      if (forget) clearCredentials();
      if (removed) endFiles(false);
      // A refused handover is no removed device: the page asks for pairing with the reason "handover".
      const refusedHandover = redeeming;
      redeeming = false;
      s.set({ paired: false, pairing: false, compare: null, problem: removed && !refusedHandover ? "removed" : "refused",
        pairReason: refusedHandover ? "handover" : removed ? null : pairReasonOf(code, !!compare) });
    },
    onReady: (info) => {
      if (unsaved && saveCredentials(unsaved)) unsaved = null;
      const shipped = info.appShipped;
      s.set({ ...rightsOf(info), appShipped: typeof shipped === "number" && Number.isInteger(shipped) && shipped > 0 ? shipped : null,
        appAutoUpdate: typeof info.appAutoUpdate === "boolean" ? info.appAutoUpdate : null,
        secure: typeof info.secure === "boolean" ? info.secure : null, everOpen: true, lastConnected: seen(), sessionAt: now(), road: transport.onRoad, vpnOpen: false });
      // Signed in: the failed starts kept on this device go to the PC now (bootLog.ts).
      sendBootLog((frame) => transport.control(frame), now());
    },
    onControl: (frame) => {
      if (frame.t === "identify") s.set({ identify: { name: typeof frame.name === "string" ? frame.name : "", at: now() } });
      else if (frame.t === "bye") { if (frame.reason === "update") s.set({ updating: true }); }
      // The remote access's address (signed by the PC's session, checked by the transport): the app and a page at home keep
      // it as their way on the road (same key, both switch by themselves).
      else if (frame.t === "vpn") {
        const route = vpnRoute({ origin: frame.origin, named: frame.named });
        s.set({ vpn: route, vpnOpen: !!route });
        if (home) keepRoute(route);
        appBridge()?.setVpn(appVpnUrl(route));
      }
    },
  });
  transport.onState((state) => {
    // Without a key yet the transport idles as "unpaired": the page still waits for the app's key (RA M-4).
    if (keyPending && state === "unpaired") return;
    const before = s.get().state;
    if (before === "open" && state === "connecting") checking = true;
    const failed = before === "connecting" && state === "closed" && !checking && now() - countedAt >= COUNT_AGAIN_MS;
    if (failed) countedAt = now(); else if (state === "open") countedAt = -Infinity;
    if (state !== "connecting") checking = false;
    const away = state === "connecting" || state === "closed";
    s.set({
      state,
      attemptsFailed: state === "open" ? 0 : s.get().attemptsFailed + (failed ? 1 : 0),
      awaySince: away ? s.get().awaySince ?? now() : null,
      ...(state === "open" ? { updating: false } : {}),
      ...(before === "open" && state !== "open" ? { lastConnected: seen() } : {}),
    });
  });
  // The app's key is asked for again (cheap while the app still doubts this page; it loads the page afresh once the cable
  // proves again) until it comes or the app says there is none.
  const askForKey = () => {
    if (!keyPending) return;
    const next = loadCredentialsState();
    if (next.credentials) { keyPending = false; transport.setCredentials(next.credentials); }
    else if (next.pending) setTimeout(askForKey, keyRetryMs);
    else { keyPending = false; s.set({ state: "unpaired", paired: false, awaySince: null }); }
  };
  if (keyPending) setTimeout(askForKey, keyRetryMs);
  const files: FileLink = {
    base: httpBase(options.url),
    onForgotten(fn) { forgotten.add(fn); return () => { forgotten.delete(fn); }; },
    ask: transport.ask,
    session: transport.session,
    open: () => s.get().state === "open",
    onRoad: () => transport.onRoad,
    lookHome: transport.lookHome,
    onChange(fn) {
      // (A new listener hears the state it finds at once: that is no change.)
      let listening = false;
      const stops = [transport.onState(() => { if (listening) fn(); }), transport.onSession?.(fn)];
      listening = true;
      return () => { for (const stop of stops) stop?.(); };
    },
  };
  return {
    transport,
    files,
    get: s.get,
    subscribe: s.subscribe,
    setUpdating: (updating) => s.set({ updating }),
    pair(secret, name) {
      keyPending = false;
      s.set({ pairing: true, compare: null, problem: null });
      transport.setCredentials({ pairSecret: secret, name });
    },
    forget() {
      endFiles(true);
      keyPending = false;
      unsaved = null;
      clearCredentials();
      s.set({ paired: false, pairing: false, compare: null, problem: null, pairReason: null });
      transport.setCredentials(null);
    },
    reconnect() {
      const own = loadCredentials();
      if (own) transport.setCredentials(own);
    },
    reportReady() {
      if (readySent) return;
      readySent = transport.control(phoneReportFrame("ready", null));
    },
    handover() {
      // Only a browser page with its own key for this origin: the app keeps one key and never needs it.
      const own = appBridge() ? null : loadCredentials();
      const address = outdatedAt ?? roadSockets(s.get().vpn)[0];
      if (!own || !address) return Promise.resolve(null);
      return new Promise((resolve) => {
        // Without a version to compare: this page is the old one, and all it asks for is the way to the new one.
        const ask = socketTransport(address, own, { form: options.form, WebSocketImpl: options.WebSocketImpl, pageVersion: "" });
        // (Closing says "closed" once more: only the first end counts.)
        let ended = false;
        const end = (url: string | null) => { if (ended) return; ended = true; clearTimeout(timer); ask.close(); resolve(url); };
        const timer = setTimeout(() => end(null), handoverWaitMs);
        ask.onMessage((data) => {
          const answer = data as { id?: unknown; result?: { nonce?: unknown } | null };
          if (answer.id !== HANDOVER_START) return;
          const nonce = answer.result?.nonce;
          end(typeof nonce === "string" ? handoverUrl(httpBase(address), own.device, nonce, own.key) : null);
        });
        ask.onState((state) => {
          if (state === "open") ask.send({ id: HANDOVER_START, method: HANDOVER_START, args: {} });
          else if (state !== "connecting") end(null);
        });
      });
    },
  };
}

/** The device center's preview: the panel window is the host; it tells the rights of the shown device with a
 * `{t:"scopes"}` frame (data areas, tier, name and grants as the device's own ready frame has them, so the preview shows
 * launch tiles, PC actions and the way to a refused right as that device does) and the safe area of the device frame
 * drawn around the page with `{t:"insets"}` (preview/previewHost.ts). `{t:"stage"}` names the page to keep showing while
 * it is arranged on the PC; nothing goes back. Never pairs, never forgets, never starts anything (widgets/deviceStart.ts,
 * PowerWidget.tsx). */
export function createPreviewLink(page: Parameters<typeof createPreviewTransport>[0] & { document?: { documentElement: InsetsRoot } } = window): RemoteLink {
  const transport = createPreviewTransport(page);
  const open = transport.ready();
  const s = store({
    role: "preview", state: open ? "open" : "closed", paired: true, pairing: false, compare: null, problem: null,
    scopes: null, secure: null, tier: null, name: null, haScripts: null, pcActions: null, pcControl: null, discordControl: null, agentApprovals: null, files: null,
    lastConnected: null, everOpen: open, attemptsFailed: 0, awaySince: null, identify: null,
  });
  transport.onMessage((data) => {
    const frame = data as { t?: unknown; page?: unknown; scopes?: unknown; insets?: unknown; tier?: unknown; name?: unknown; haScripts?: unknown; pcActions?: unknown;
      pcControl?: unknown; discordControl?: unknown; agentApprovals?: unknown; files?: unknown } | null;
    if (!frame || typeof frame !== "object") return;
    // The paired device's rights as the device has them (a "Nur ansehen" preview shows volumes read-only, launch tiles and
    // PC actions follow their right). Never a secure link: a preview is no USB session, and since ruling R44 the tier
    // alone decides the launch tiles.
    if (frame.t === "scopes") s.set({ ...rightsOf(frame), secure: null });
    else if (frame.t === "insets") applyPreviewInsets(page.document?.documentElement, frame.insets);
    else if (frame.t === "stage") s.set({ stage: Number.isInteger(frame.page) && (frame.page as number) >= 0 ? frame.page as number : null });
  });
  return { transport, get: s.get, subscribe: s.subscribe, pair: () => undefined, forget: () => undefined };
}
