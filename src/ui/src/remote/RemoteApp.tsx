// The phone and tablet interface (remote.html, decision E13): pairing until the device holds a key, then the PC's
// dashboard (App in the role "remote", or "preview" in the device center's frame) with the screens around it – the
// connection state, standby and screen saver, "Identifizieren" and the device sheet (long press on the rim).
import { StrictMode, useCallback, useRef, useState, useSyncExternalStore, type MouseEvent, type PointerEvent } from "react";
import { createRoot } from "react-dom/client";
import App from "../App";
import { DeckProvider, useDeckStatus, useProfile } from "../DeckContext";
import { shownDeviceLayout } from "../deviceLayouts";
import { RootBoundary } from "../ErrorBoundary";
import { onRim, safeAreaInsets } from "../shell/useSwipes";
import { WidgetGateContext } from "../widgetContext";
import "../styles/index";
import "./remote.css";
import { ConnectionState } from "./ConnectionState";
import { currentDevice, viewportForm, type DeviceInfo } from "./device";
import { DeviceSheet } from "./DeviceSheet";
import { IdentifyOverlay } from "./IdentifyOverlay";
import { PairScreen } from "./PairScreen";
import type { RemoteLink } from "./remoteLink";
import { RemoteGate } from "./RemoteWidgets";
import { Standby } from "./Standby";
import { RemoteLinkContext, useLinkState } from "./useLink";

/** Mounts the interface (remoteMain.tsx, after the transport is chosen). */
export function startRemote(container: HTMLElement, link: RemoteLink, pairSecret: string | null) {
  // StrictMode acts in the dev build only (as main.tsx); render errors are caught by the boundaries and logged.
  createRoot(container).render(<StrictMode><RootBoundary><RemoteApp link={link} pairSecret={pairSecret} /></RootBoundary></StrictMode>);
}

export function RemoteApp({ link, pairSecret, device = currentDevice() }: { link: RemoteLink; pairSecret: string | null; device?: DeviceInfo }) {
  const state = useSyncExternalStore(link.subscribe, link.get);
  const phone = state.role === "remote";
  return <RemoteLinkContext.Provider value={link}>
    {phone && !state.paired
      ? <PairScreen link={link} secret={pairSecret} device={device} />
      : <DeckProvider><RemoteDashboard link={link} device={device} /></DeckProvider>}
    {phone && state.paired && <ConnectionState />}
    {phone && state.paired && <IdentifyOverlay />}
  </RemoteLinkContext.Provider>;
}

const HOLD_MS = 600;
/** A long press on the rim of the screen (inside the safe area) opens the device sheet; the tap that ends it does not
 * reach the widget underneath. Normal taps and swipes are untouched. */
function useRimHold(onHold: () => void) {
  const hold = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const cancel = () => { if (hold.current) window.clearTimeout(hold.current.timer); hold.current = hold.current?.fired ? hold.current : null; };
  return {
    onPointerDownCapture: (event: PointerEvent) => {
      if (hold.current) window.clearTimeout(hold.current.timer);
      hold.current = null;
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

function RemoteDashboard({ link, device }: { link: RemoteLink; device: DeviceInfo }) {
  const state = useLinkState();
  const profile = useProfile();
  const { ready } = useDeckStatus();
  const [sheet, setSheet] = useState(false);
  const closeSheet = useCallback(() => setSheet(false), []);
  const hold = useRimHold(useCallback(() => setSheet(true), []));
  const phone = state?.role === "remote";
  const layout = shownDeviceLayout(profile, viewportForm(window.innerWidth, window.innerHeight));
  return <WidgetGateContext.Provider value={RemoteGate}>
    {/* No screen saver in the preview: the device center shows it live. */}
    <Standby settings={layout.standby} enabled={phone && ready}>
      <div className="remote-hold" {...hold}>
        <App sheet={(nav) => sheet && <DeviceSheet nav={nav} platform={device.platform} onClose={closeSheet}
          onForget={phone ? () => { setSheet(false); link.forget(); } : undefined} />} />
      </div>
    </Standby>
  </WidgetGateContext.Provider>;
}
