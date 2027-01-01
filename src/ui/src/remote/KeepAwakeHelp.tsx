// Keeping the phone's screen on, by one rule for every device and without a setting: on while the link to the PC is open, and for
// GONE_AFTER_MS after it was lost (a restart of the PC, a drop-out, another Wi-Fi); then the phone may lock by itself, so that one
// whose charger went off with the PC does not run empty. On again as soon as the PC is back while the page is still in front.
// The Android app does it over the cable and over Wi-Fi alike (appBridge.ts; its own screens wait as long, ScreenAwake.java). A
// browser has the Wake Lock API only in secure contexts, for EmberDeck 127.0.0.1 over USB; over plain HTTP, at home and through the
// VPN, the page cannot do it (a known limit) and names the device's own setting. The lock lives with the page (RemoteApp.tsx),
// not with the device sheet, which only offers to end it.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Sun } from "lucide-react";
import { t } from "../i18n";
import { appBridge } from "./appBridge";
import type { Platform } from "./device";

/** The PC may be gone this long before the phone may lock. */
export const GONE_AFTER_MS = 180_000;

type Sentinel = { release(): Promise<void>; addEventListener(name: "release", fn: () => void): void };
type WakeLockNavigator = Navigator & { wakeLock?: { request(type: "screen"): Promise<Sentinel> } };

export const wakeLockAvailable = () =>
  typeof isSecureContext !== "undefined" && isSecureContext && typeof navigator !== "undefined" && !!(navigator as WakeLockNavigator).wakeLock;

/** `held`: the screen is kept on right now; `gone`: the PC has been away for so long that the phone may lock. */
export interface WakeLock { available: boolean; held: boolean; gone?: boolean; toggle: () => void }

/** True once the link has not been open for GONE_AFTER_MS, counted from the start of the page or from the moment it was lost. */
function useGone(open: boolean): boolean {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (open) return;
    const since = Date.now(), timer = window.setTimeout(() => setGone(true), GONE_AFTER_MS);
    // iOS stops the timers of a page behind the lock screen: the time counts, not the timer.
    const back = () => { if (Date.now() - since >= GONE_AFTER_MS) setGone(true); };
    document.addEventListener("visibilitychange", back);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", back); setGone(false); };
  }, [open]);
  return !open && gone;
}

/** The screen of this device, by the rule above. `open`: the link to the PC is; `phone`: false in the PC's preview of the page,
 * which would keep the PC's own monitor on. */
export function useWakeLock(open: boolean, phone = true): WakeLock {
  const bridge = useMemo(() => appBridge(), []);
  const gone = useGone(open);
  // Ended by the person in the device sheet, for this visit.
  const [ended, setEnded] = useState(false);
  const want = phone && !gone && !ended;
  const locked = useBrowserLock(want && !bridge);
  useEffect(() => {
    if (!bridge) return;
    bridge.setKeepAwake(want);
    return () => bridge.setKeepAwake(false);
  }, [bridge, want]);
  const held = bridge ? want : locked;
  const toggle = useCallback(() => setEnded(held), [held]);
  return { available: !!bridge || wakeLockAvailable(), held, gone, toggle };
}

/** The browser's lock while `want`. Asked for at once; again when the page comes back to the front (the browser lets go of it
 * whenever the page is hidden) or the device is turned, should the lock have gone with that; and with every tap as long as it is
 * refused (Safari wants one tap since the page was loaded). */
function useBrowserLock(want: boolean): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!want || !wakeLockAvailable()) return;
    let lock: Sentinel | null = null, asking = false, over = false;
    const ask = async () => {
      if (lock || asking || document.visibilityState === "hidden") return;
      asking = true;
      try {
        const given = await (navigator as WakeLockNavigator).wakeLock!.request("screen");
        // No longer wanted while the browser answered: given back at once.
        if (over) { void given.release().catch(() => undefined); return; }
        lock = given;
        setHeld(true);
        given.addEventListener("release", () => { if (lock === given) { lock = null; setHeld(false); } });
      } catch { /* refused: the next tap or the way back to the front asks again */ } finally { asking = false; }
    };
    const again = () => { void ask(); };
    document.addEventListener("visibilitychange", again);
    document.addEventListener("click", again, true);
    window.addEventListener("resize", again);
    void ask();
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", again);
      document.removeEventListener("click", again, true);
      window.removeEventListener("resize", again);
      // Already released by the browser (page hidden): nothing left to let go of.
      void lock?.release().catch(() => undefined);
      lock = null;
      setHeld(false);
    };
  }, [want]);
  return held;
}

export function KeepAwakeHelp({ platform, wake }: { platform: Platform; wake: WakeLock }) {
  // The Android app keeps the screen on by itself: no button, no device setting to explain.
  if (appBridge()) return null;
  if (wake.available) return <section className="remote-keep-awake">
    <h3>{t("Bildschirm")}</h3>
    <p className="muted">{t("Der Bildschirm bleibt an, solange der PC verbunden ist. Ist der PC länger als drei Minuten weg, darf sich das Gerät sperren.")}</p>
    {!wake.gone && <button className={wake.held ? "secondary-button" : "primary-button"} aria-pressed={wake.held} onClick={wake.toggle}>
      <Sun size={17} />{wake.held ? t("Wach halten beenden") : t("Bildschirm wach halten")}</button>}
  </section>;
  const apple = platform === "iphone" || platform === "ipad";
  return <section className="remote-keep-awake">
    <h3>{t("Bildschirm wach halten")}</h3>
    <p className="muted">{t("Über das WLAN ohne HTTPS kann die Seite den Bildschirm nicht selbst wach halten. So geht es am Gerät:")}</p>
    <p>{apple ? t("Einstellungen → Anzeige & Helligkeit → Automatische Sperre: Nie.")
      : platform === "android" ? t("Entwickleroptionen → „Aktiv lassen“: Der Bildschirm bleibt beim Laden an.")
      : t("In den Einstellungen des Geräts die automatische Bildschirmsperre ausschalten.")}</p>
    {apple && <p className="muted">{t("Soll es sich sperren, wenn der PC aus ist und nicht mehr lädt: Lege in Apples App „Kurzbefehle“ zwei Automationen für das Ladegerät an: „Getrennt wird“ schaltet den Stromsparmodus ein, „Verbunden wird“ schaltet ihn aus. Im Stromsparmodus sperrt iOS nach 30 Sekunden, auch bei „Nie“.")}</p>}
    {platform === "android" && <p className="muted">{t("Die EmberDeck-App hält den Bildschirm von selbst an (einrichten am PC: „Gerät koppeln“ → „Android“).")}</p>}
    {(apple || platform === "android") && <>
      <h4>{t("Zusätzlich: Gerät auf EmberDeck festhalten")}</h4>
      <p className="muted">{apple ? t("„Geführter Zugriff“: Einstellungen → Bedienungshilfen → Geführter Zugriff, dann in EmberDeck dreimal die Seitentaste drücken. Der Bildschirm geht damit trotzdem aus.")
        : t("„App fixieren“: Einstellungen → Sicherheit → App fixieren. Der Bildschirm geht damit trotzdem aus.")}</p>
    </>}
  </section>;
}
