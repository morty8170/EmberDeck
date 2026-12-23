// Keeping the phone's screen on. The Wake Lock API exists only in secure contexts (HTTPS, or 127.0.0.1 over USB); over
// the home network's plain HTTP the page cannot do it itself (a known limit), so it explains the device's own setting
// and, on Android, names the EmberDeck app, which keeps the screen on by itself. The lock lives with the page (RemoteApp.tsx), not with the
// device sheet: closing the sheet keeps the screen on; over USB it is held from the start.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Sun } from "lucide-react";
import { t } from "../i18n";
import { appBridge } from "./appBridge";
import type { Platform } from "./device";

type Sentinel = { release(): Promise<void>; addEventListener(name: "release", fn: () => void): void };
type WakeLockNavigator = Navigator & { wakeLock?: { request(type: "screen"): Promise<Sentinel> } };

export const wakeLockAvailable = () =>
  typeof isSecureContext !== "undefined" && isSecureContext && typeof navigator !== "undefined" && !!(navigator as WakeLockNavigator).wakeLock;

export interface WakeLock { available: boolean; held: boolean; toggle: () => void }

/** The screen lock of this page: held until turned off; asked for again when the page comes back to the front (the
 * browser lets go of it whenever the page is hidden). `auto` (a secure link: USB, 127.0.0.1): held from the start. */
export function useWakeLock(auto = false): WakeLock {
  const bridge = useMemo(() => appBridge(), []);
  const own = useBridgeAwake(bridge, auto);
  const browser = useBrowserWakeLock(auto && !bridge);
  return bridge ? own : browser;
}

/** In the Android app the app keeps the screen on, over the cable and over Wi-Fi alike (the Wake Lock API needs a secure
 * context and would not exist on the home network's plain HTTP). Held from the start when `auto`, let go with the page. */
function useBridgeAwake(bridge: ReturnType<typeof appBridge>, auto: boolean): WakeLock {
  const [held, setHeld] = useState(() => auto && !!bridge);
  useEffect(() => {
    if (!bridge || !auto) return;
    setHeld(true);
    return () => setHeld(false);
  }, [bridge, auto]);
  useEffect(() => {
    if (!bridge) return;
    bridge.setKeepAwake(held);
    return () => bridge.setKeepAwake(false);
  }, [bridge, held]);
  const toggle = useCallback(() => setHeld((on) => !on), []);
  return { available: !!bridge, held, toggle };
}

function useBrowserWakeLock(auto: boolean): WakeLock {
  const [held, setHeld] = useState(false);
  const sentinel = useRef<Sentinel | null>(null);
  const wanted = useRef(false);
  const asking = useRef(false);
  const request = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      const lock = await (navigator as WakeLockNavigator).wakeLock!.request("screen");
      // Turned off or gone while the browser answered: let go at once.
      if (!wanted.current) { void lock.release().catch(() => undefined); return; }
      sentinel.current = lock;
      setHeld(true);
      lock.addEventListener("release", () => { if (sentinel.current === lock) { sentinel.current = null; setHeld(false); } });
    } catch { setHeld(false); } finally { asking.current = false; }
  }, []);
  useEffect(() => {
    if (!auto || !wakeLockAvailable()) return;
    wanted.current = true;
    if (!sentinel.current) void request();
  }, [auto, request]);
  useEffect(() => {
    const back = () => { if (wanted.current && document.visibilityState === "visible" && !sentinel.current) void request(); };
    document.addEventListener("visibilitychange", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      wanted.current = false;
      // Already released by the browser (page hidden): nothing left to let go of.
      void sentinel.current?.release().catch(() => undefined);
    };
  }, [request]);
  const toggle = useCallback(() => {
    wanted.current = !sentinel.current;
    // A lock the browser already let go of cannot be released again; the button then shows the released state anyway.
    if (sentinel.current) void sentinel.current.release().catch(() => undefined); else void request();
  }, [request]);
  return { available: wakeLockAvailable(), held, toggle };
}

export function KeepAwakeHelp({ platform, wake }: { platform: Platform; wake: WakeLock }) {
  // The Android app keeps the screen on by itself: no button, no device setting to explain.
  if (appBridge()) return null;
  if (wake.available) return <section className="remote-keep-awake">
    <h3>{t("Bildschirm")}</h3>
    <button className={wake.held ? "secondary-button" : "primary-button"} aria-pressed={wake.held} onClick={wake.toggle}>
      <Sun size={17} />{wake.held ? t("Wach halten beenden") : t("Bildschirm wach halten")}</button>
  </section>;
  const apple = platform === "iphone" || platform === "ipad";
  return <section className="remote-keep-awake">
    <h3>{t("Bildschirm wach halten")}</h3>
    <p className="muted">{t("Über das WLAN ohne HTTPS kann die Seite den Bildschirm nicht selbst wach halten. So geht es am Gerät:")}</p>
    <p>{apple ? t("Einstellungen → Anzeige & Helligkeit → Automatische Sperre: Nie.")
      : platform === "android" ? t("Entwickleroptionen → „Aktiv lassen“: Der Bildschirm bleibt beim Laden an.")
      : t("In den Einstellungen des Geräts die automatische Bildschirmsperre ausschalten.")}</p>
    {platform === "android" && <p className="muted">{t("Die EmberDeck-App hält den Bildschirm von selbst an (einrichten am PC: „Gerät koppeln“ → „Android“).")}</p>}
    {(apple || platform === "android") && <>
      <h4>{t("Zusätzlich: Gerät auf EmberDeck festhalten")}</h4>
      <p className="muted">{apple ? t("„Geführter Zugriff“: Einstellungen → Bedienungshilfen → Geführter Zugriff, dann in EmberDeck dreimal die Seitentaste drücken. Der Bildschirm geht damit trotzdem aus.")
        : t("„App fixieren“: Einstellungen → Sicherheit → App fixieren. Der Bildschirm geht damit trotzdem aus.")}</p>
    </>}
  </section>;
}
