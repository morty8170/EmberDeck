// The way on the road for a page at home (THREAT_MODEL T38). A phone keeps the page it was paired with – its address, its key,
// its settings, its home-screen icon – and only the link moves: when the PC does not answer at the page's own address, the
// transport tries the PC's VPN addresses beside it (httpTransport.ts createDeviceTransport) and back again at home. Nobody is
// asked and nothing has to be set up on the phone. What this file adds to that:
// - The route. The PC's signed-in session names it ({"t":"vpn"}, checked with the session key); the page keeps it with its
//   key, so a start on the road finds the PC too, and forgets it when the PC says that the remote access is off.
// - The page itself. The PC lets the browser keep the start page of home (RemoteStatic.StartCache), so the icon opens where
//   its address does not answer: on the road, and at home while the PC sleeps or is off (ConnectionState.tsx says so then). A page from before the remote access was switched on may not reach the
//   VPN address (its content policy names none): it loads once anew at home. And while the PC is near the page renews what
//   the browser keeps and fetches the parts it has not shown yet.
// - A page that no longer fits. After an update on the PC the page loads anew from home; on the road, where it cannot, the
//   PC's VPN address opens instead, signed in by a one-time handover (handover.ts), until the phone is home again.
// Never in the EmberDeck app (it switches by itself, with a key of its own), over the cable or on the VPN address itself.
import { useEffect, useEffectEvent, useRef } from "react";
import { preloadParts } from "../lazyPart";
import { filesInHand } from "./send/sendLine";
import { appBridge } from "./appBridge";
import { vpnRoute } from "./handover";
import { cablePage, ICON_SEARCH } from "./pairing";
import type { RemoteLink } from "./remoteLink";
import { onVpnRoute } from "./route";
import type { SocketLike, VpnRoute } from "./socketTransport";
import { useLinkState } from "./useLink";

/** This page has the PC's address at home and may keep the way on the road. */
export function pageAtHome(): boolean {
  try { return !appBridge() && !onVpnRoute() && !cablePage(location); } catch { return false; }
}

const routeKey = "emberdeck.remote.road";
/** The PC's route as this page last heard it, checked like a new one. */
export function keptRoute(): VpnRoute | null {
  try {
    const kept = JSON.parse(localStorage.getItem(routeKey) ?? "null") as { origin?: unknown; named?: unknown } | null;
    return kept && typeof kept === "object" ? vpnRoute(kept) : null;
  } catch { return null; }
}
export function keepRoute(route: VpnRoute | null) {
  try { if (route) localStorage.setItem(routeKey, JSON.stringify(route)); else localStorage.removeItem(routeKey); }
  catch { /* storage unavailable: the page knows it until it closes */ }
}

/** The sockets of a route, the PC's name first when the person set one (it stays the same). */
export const roadSockets = (route: VpnRoute | null | undefined): string[] =>
  [route?.named, route?.origin].filter((origin): origin is string => !!origin).map((origin) => `${origin.replace(/^http/, "ws")}/ws`);

type SocketImpl = new (url: string) => SocketLike;
/** How long the browser may take to refuse an address. */
const POLICY_WAIT_MS = 300;
/** Whether the policy this page was loaded with lets it connect to `url`. A browser refuses at once, before anything goes out;
 * the socket itself is given up again right away. */
export function policyAllows(url: string, WebSocketImpl: SocketImpl = globalThis.WebSocket as unknown as SocketImpl): Promise<boolean> {
  return new Promise((resolve) => {
    let socket: SocketLike | null = null;
    const done = (allowed: boolean) => {
      clearTimeout(timer);
      document.removeEventListener("securitypolicyviolation", refused);
      if (socket) { socket.onclose = socket.onerror = null; try { socket.close(); } catch { /* closed already */ } }
      resolve(allowed);
    };
    // (Browsers name the refused address in different ways; no other connection of this page is ever refused.)
    const refused = (event: Event) => {
      const { effectiveDirective, violatedDirective } = event as SecurityPolicyViolationEvent;
      if ((effectiveDirective || violatedDirective || "").startsWith("connect-src")) done(false);
    };
    const timer = setTimeout(() => done(true), POLICY_WAIT_MS);
    document.addEventListener("securitypolicyviolation", refused);
    try { socket = new WebSocketImpl(url); } catch { done(false); }
  });
}

const reloadedKey = "emberdeck.remote.road.reloaded";
/** One reload per route and visit, never a loop. */
function mayReloadFor(sockets: string): boolean {
  try {
    if (sessionStorage.getItem(reloadedKey) === sockets) return false;
    sessionStorage.setItem(reloadedKey, sockets);
    return true;
  } catch { return false; }
}

/** The start page and the parts of the interface are fetched this long after the link is up: out of the start's way, and soon
 * enough for someone who only glances at the page before leaving the house. */
export const PRELOAD_AFTER_MS = 3_000;

interface RoadTools { allows: (url: string) => Promise<boolean>; reload: () => void; preload: () => Promise<void> }
const roadTools: RoadTools = { allows: (url) => policyAllows(url), reload: () => { void refreshStart().finally(() => location.reload()); }, preload: async () => { await refreshStart(); await preloadParts(); } };

/** While the PC is near: what this page needs to start without it and to work on the road (see above). */
export function useRoadReady({ allows, reload, preload }: RoadTools = roadTools) {
  const state = useLinkState();
  const near = state?.role === "remote" && state.state === "open" && state.paired && !state.road && pageAtHome();
  const sockets = near && state.vpnOpen ? roadSockets(state.vpn).join(" ") : "";
  // (While the PC's remote access is away for a moment, its start page does not name the way: fetched then, it would take the
  // place of the good one. The PC says when the way is gone for good; until then the page waits.)
  const renews = near && (!!state.vpnOpen || !state.vpn);
  // Once per route: what the policy allows does not change while the page lives.
  const checked = useRef("");
  const check = useEffectEvent(async (wanted: string) => {
    if (checked.current === wanted) return;
    checked.current = wanted;
    for (const socket of wanted.split(" ")) if (!await allows(socket)) {
      // Files on their way would be lost with the page: another time.
      if (filesInHand()) checked.current = "";
      else if (mayReloadFor(wanted)) reload();
      return;
    }
  });
  const fetchParts = useEffectEvent(() => { void preload(); });
  useEffect(() => { if (sockets) void check(sockets); }, [sockets]);
  useEffect(() => {
    if (!renews) return;
    const timer = window.setTimeout(() => fetchParts(), PRELOAD_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [renews, sockets]);
}

/** The files a start asks for besides the hashed ones (RemoteStatic.IsStartFile), asked for anew at the PC and kept again.
 * ("no-cache", not "reload": that one lets Chromium forget the kept file at once, also when the way home breaks meanwhile.) */
export const START_FILES = ["/", "/assets/boot.js", "/manifest.webmanifest"];
/** The icon's address is the same page, but the browser keeps it as one of its own. */
const startFiles = () => { try { return location.pathname === "/" && location.search === ICON_SEARCH ? [...START_FILES, "/" + ICON_SEARCH] : START_FILES; } catch { return START_FILES; } };
/** True when the PC gave the page itself: only then may the page that is open now make way for it. */
export async function refreshStart(): Promise<boolean> {
  let there = false;
  const all = Promise.allSettled(startFiles().map((path) => fetch(path, { cache: "no-cache", credentials: "omit" }).then((answer) => { if (path === "/") there = true; return answer.arrayBuffer(); })));
  await Promise.race([all, new Promise((resolve) => setTimeout(resolve, 5_000))]);
  return there;
}

/** How this page gets the one that fits the PC's version, or null when neither way is open right now. What a start needs is
 * asked for anew first: the browser may still keep it from the time the remote access ran (the app's too). `atHome`: whether
 * the PC answers at the page's own address. */
export async function renewal(link: RemoteLink, atHome: () => Promise<boolean>, page: Pick<Location, "assign" | "reload"> = location): Promise<(() => void) | null> {
  const anew = () => { void refreshStart().finally(() => page.reload()); };
  if (!link.get().vpn || !pageAtHome() || await atHome()) return anew;
  const url = await link.handover?.();
  return url ? () => page.assign(url) : null;
}
