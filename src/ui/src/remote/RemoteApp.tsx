// The phone and tablet interface (remote.html, decision E13): pairing until the device holds a key, then the PC's
// dashboard (App in the role "remote", or "preview" in the frame of the PC's live preview) with the screens around it – the
// connection state, standby and screen saver, "Identifizieren", the device sheet (long press on the rim, or the
// "Dieses Gerät" button for keyboard and screen reader) and the hint to turn the device for a layout with a fixed
// orientation (RotateHint.tsx). Standby runs on a phone from the start, also while the PC is away (with the last known
// settings of its layout): the night dimming lies under the connection cards (readable at night), the screen saver over
// everything.
import { StrictMode, useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type PointerEvent } from "react";
import { createRoot } from "react-dom/client";
import { Menu } from "lucide-react";
import App from "../App";
import { DeckProvider, useDeckStatus, useProfile, useSnapshot } from "../DeckContext";
import { shownDeviceLayout } from "../deviceLayouts";
import { RootBoundary } from "../ErrorBoundary";
import { setLanguage, t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { onRim, safeAreaInsets } from "../shell/useSwipes";
import { RefusalTextContext, WidgetGateContext } from "../widgetContext";
import "../styles/index";
import "./remote.css";
import "./mobileDesign.css";
import "../design/mobile.css";
import "./deviceTiles.css";
import "./systemCards.css";
import { listenAppBack } from "./appBack";
import { androidBrowser } from "./appBridge";
import { bootGerman } from "./bootCodes";
import { ConnectionState, pageAnswers } from "./ConnectionState";
import { currentDevice, viewportForm, type DeviceInfo } from "./device";
import { DeviceSheet } from "./DeviceSheet";
import { commandWay, refusedText } from "./grants";
import { useFullHeight } from "./fullHeight";
import type { HeldPair } from "./heldPair";
import { IdentifyOverlay } from "./IdentifyOverlay";
import { useWakeLock, type WakeLock } from "./KeepAwakeHelp";
import { PairScreen } from "./PairScreen";
import { cablePage } from "./pairing";
import type { RemoteLink } from "./remoteLink";
import { AppUpdateNotice } from "./AppUpdateNotice";
import { layoutOrientation, turnTo, useAppOrientation, useScreenShape } from "./orientation";
import { RemoteGate } from "./RemoteWidgets";
import { renewal, useRoadReady } from "./road";
import { RotateHint } from "./RotateHint";
import { filesInHand } from "./send/sendLine";
import { SendHost } from "./SendEntry";
import { cleanStandby, Standby, type StandbySettings } from "./Standby";
import { RemoteLinkContext, useLinkState } from "./useLink";

/** For a browser on Android that was paired before the app was the way (AndroidApp.tsx); a note, so a failed load stays quiet. */
const AndroidAppNote = lazyPart(() => import("./AndroidApp").then((m) => m.AndroidAppNote), { frame: () => null });

/** An EmberDeck update this device may confirm (UpdateCard.tsx), loaded the first time the PC offers one. It then stays: a start
 * the PC refused says why, although the offer may be gone by then. */
const UpdateCard = lazyPart(() => import("./UpdateCard").then((m) => m.UpdateCard), { askAgain: true, frame: () => null });
function UpdateOfferCard() {
  const offer = useSnapshot((s) => s.updateOffer);
  const [seen, setSeen] = useState(false);
  if (offer && !seen) setSeen(true);
  return seen && <UpdateCard offer={offer} />;
}

/** Mounts the interface (remoteMain.tsx, after the transport is chosen). */
export function startRemote(container: HTMLElement, link: RemoteLink, pairSecret: string | null, held: HeldPair | null = null) {
  // The pairing screen comes before the PC's profile (whose language counts then, DeckContext): the language this device
  // used last, else its own.
  let storage: Storage | undefined;
  try { storage = localStorage; } catch { storage = undefined; }
  setLanguage(bootGerman(storage, navigator.language ?? "") ? "de" : "en");
  // StrictMode acts in the dev build only (as main.tsx); render errors are caught by the boundaries and logged.
  createRoot(container).render(<StrictMode><RootBoundary><RemoteApp link={link} pairSecret={pairSecret} held={held} /></RootBoundary></StrictMode>);
}

export function RemoteApp({ link, pairSecret, held: kept = null, device = currentDevice() }: { link: RemoteLink; pairSecret: string | null; held?: HeldPair | null; device?: DeviceInfo }) {
  const state = useSyncExternalStore(link.subscribe, link.get);
  // The QR secret is single-use: dropped as soon as it went to the PC (a later pairing screen offers only the code).
  const [qr, setQr] = useState(pairSecret);
  // So is a pairing that waited for this page over a reload: only the first pairing screen goes on with it.
  const [held, setHeld] = useState(kept);
  useEffect(() => { if (state.paired) setHeld(null); }, [state.paired]);
  useFullHeight(device, state.paired);
  // A command refused for this device names the way to the switch on the PC, with the rights it has right now (R43).
  const refusal = useCallback((method: string) => refusedText(link.get(), commandWay(method, link.get())), [link]);
  // The Android app's back closes what is open on top, from the pairing screen on (appBack.ts). Not in the preview.
  const phone = state.role === "remote";
  // On every page of the device, also the pairing: the app lights the screen for each one that loads, only the page lets it go.
  const wake = useWakeLock(state.state === "open", phone);
  useEffect(() => (phone ? listenAppBack() : undefined), [phone]);
  return <RemoteLinkContext.Provider value={link}>
    <RefusalTextContext.Provider value={refusal}>
      {state.role === "remote" && !state.paired
        ? <PairScreen link={link} secret={qr} device={device} onSecretUsed={() => setQr(null)} cable={cablePage(location)} held={held} />
        : <DeckProvider><RemoteDashboard link={link} device={device} wake={wake} /></DeckProvider>}
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>;
}

const HOLD_MS = 600;
/** A long press on the rim of the screen (inside the safe area) opens the device sheet; the tap that ends it does not
 * reach the widget underneath. Normal taps and swipes are untouched, and so is a direct control with a long press of
 * its own (data-direct-hold, widgets/direct/useDirectGesture.ts): holding it at the rim is its long press. */
export function useRimHold(onHold: () => void) {
  const hold = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const cancel = () => { if (hold.current) window.clearTimeout(hold.current.timer); hold.current = hold.current?.fired ? hold.current : null; };
  return {
    onPointerDownCapture: (event: PointerEvent) => {
      if (hold.current) window.clearTimeout(hold.current.timer);
      hold.current = null;
      if (event.target instanceof Element && event.target.closest("[data-direct-hold]")) return;
      if (!onRim(event.clientX, event.clientY, window.innerWidth, window.innerHeight, safeAreaInsets())) return;
      const state = { x: event.clientX, y: event.clientY, fired: false, timer: 0 };
      state.timer = window.setTimeout(() => { state.fired = true; onHold(); }, HOLD_MS);
      hold.current = state;
    },
    onPointerMoveCapture: (event: PointerEvent) => {
      const h = hold.current;
      if (h && !h.fired && Math.hypot(event.clientX - h.x, event.clientY - h.y) > 12) { window.clearTimeout(h.timer); hold.current = null; }
    },
    onPointerUpCapture: cancel,
    onPointerCancelCapture: cancel,
    onClickCapture: (event: MouseEvent) => { if (hold.current?.fired) { event.preventDefault(); event.stopPropagation(); hold.current = null; } },
    onContextMenu: (event: MouseEvent) => { if (hold.current) event.preventDefault(); },
  };
}

const standbyKey = () => { try { return `emberdeck.remote.standby.${location.origin}`; } catch { return "emberdeck.remote.standby."; } };
/** The standby settings of the device's layout; while the profile is not there (the PC asleep at start) the ones it had
 * last time on this device, so a phone at night does not stay bright and still. */
function useStandbySettings(ready: boolean, current: StandbySettings | undefined): StandbySettings | undefined {
  // Checked field by field: the stored value is this device's own and could be anything (saverMinutes 1 to 720).
  const [stored] = useState<StandbySettings | undefined>(() => {
    try { return cleanStandby(JSON.parse(localStorage.getItem(standbyKey()) ?? "null")); }
    catch { return undefined; }
  });
  const text = ready ? JSON.stringify(current ?? null) : null;
  useEffect(() => {
    if (text === null) return;
    try { if (text === "null") localStorage.removeItem(standbyKey()); else localStorage.setItem(standbyKey(), text); }
    catch { /* storage unavailable: the defaults apply until the PC answers */ }
  }, [text]);
  return ready ? cleanStandby(current) : stored;
}

/** "Neu verbinden": a reload, but the link alone on the road (the page's own address does not answer there) and while files for
 * the PC are waiting (they would be gone with the page). */
export function connectAgain(link: Pick<RemoteLink, "get" | "reconnect">, reload = () => location.reload()) {
  if (link.reconnect && (link.get().road || filesInHand())) link.reconnect();
  else reload();
}

function RemoteDashboard({ link, device, wake }: { link: RemoteLink; device: DeviceInfo; wake: WakeLock }) {
  const state = useLinkState();
  const profile = useProfile();
  const { ready } = useDeckStatus();
  const phone = state?.role === "remote";
  const layout = shownDeviceLayout(profile, viewportForm(window.innerWidth, window.innerHeight));
  const standby = useStandbySettings(ready, layout.standby);
  // The start went through: the PC hears "ready" once (its diagnosis, check phone-boot).
  const linkOpen = state?.state === "open";
  useEffect(() => { if (phone && ready && linkOpen) link.reportReady?.(); }, [phone, ready, linkOpen, link]);
  useRoadReady();
  const renew = useCallback(() => renewal(link, () => pageAnswers()), [link]);
  const again = useCallback(() => connectAgain(link), [link]);
  const retry = useCallback(() => link.reconnect?.(), [link]);
  const [sheet, setSheet] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const openSheet = useCallback(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSheet(true);
  }, []);
  const closeSheet = useCallback(() => { setSheet(false); opener.current?.focus?.({ preventScroll: true }); }, []);
  // Photos and files for the PC: from the menu, or from the sign that stays while they are on their way.
  const [send, setSend] = useState(false);
  const openSend = useCallback(() => { closeSheet(); setSend(true); }, [closeSheet]);
  const closeSend = useCallback(() => setSend(false), []);
  const hold = useRimHold(openSheet);
  // A connection card covers the dashboard: nothing under it can be reached (keyboard, screen reader) meanwhile.
  const [covered, setCovered] = useState(false);
  // A link that was there and is being checked or rebuilt: the data shown is old (ConnectionState says "Verbinde …").
  const stale = phone && !!state?.everOpen && state.state !== "open";
  // A layout with a fixed orientation on a device held the other way: the hint instead of the squeezed raster (also in
  // the preview, which shows what the device shows). Gone as soon as the device is turned.
  const shape = useScreenShape();
  // In the Android app the app turns the screen itself; in a browser (iPhone, iPad) the hint stays.
  const appTurns = useAppOrientation(phone ? layoutOrientation(layout) : "auto");
  const turn = ready && !appTurns ? turnTo(layoutOrientation(layout), shape) : null;
  return <WidgetGateContext.Provider value={RemoteGate}>
    {/* No screen saver in the preview: the settings beside it show it live. */}
    <Standby settings={standby} enabled={phone}>
      {phone && <button className="remote-sheet-open" onClick={openSheet} aria-haspopup="dialog"
        aria-expanded={sheet} aria-label={t("Dieses Gerät")} title={t("Dieses Gerät")}>
        <Menu aria-hidden="true" size={22} />
      </button>}
      <div className="remote-hold" data-stale={stale || undefined} inert={(phone && covered) || !!turn || undefined} {...hold}>
        <App deviceForm={phone ? device.form : undefined} stage={state?.stage ?? null} sheet={(nav) => <>{phone && linkOpen && <UpdateOfferCard />}{sheet && <DeviceSheet nav={nav} platform={device.platform} wake={wake} onClose={closeSheet}
          onForget={phone ? () => { setSheet(false); link.forget(); } : undefined} onSend={phone ? openSend : undefined} />}{phone && <SendHost open={send} onOpen={openSend} onClose={closeSend} />}</>} />
      </div>
      {turn && <RotateHint to={turn} form={device.form} platform={device.platform} still={profile.settings.reducedMotion} />}
      {phone && <ConnectionState onSheet={openSheet} sheetOpen={sheet || send} onCover={setCovered} ready={ready} reload={again} renew={renew} onRetry={retry} />}
      {phone && <AppUpdateNotice shipped={state?.appShipped} auto={state?.appAutoUpdate} />}
      {phone && linkOpen && state?.paired && state.appShipped && androidBrowser(device) && <AndroidAppNote />}
    </Standby>
    {phone && <IdentifyOverlay />}
  </WidgetGateContext.Provider>;
}
