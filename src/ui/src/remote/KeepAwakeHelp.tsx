// Keeping the phone's screen on. The Wake Lock API exists only in secure contexts (HTTPS, or 127.0.0.1 over USB); over
// the home network's plain HTTP the page cannot do it itself (a known limit), so it explains the device's own settings.
import { useEffect, useRef, useState } from "react";
import { Sun } from "lucide-react";
import { t } from "../i18n";
import type { Platform } from "./device";

type Sentinel = { release(): Promise<void>; addEventListener(name: "release", fn: () => void): void };
type WakeLockNavigator = Navigator & { wakeLock?: { request(type: "screen"): Promise<Sentinel> } };

export const wakeLockAvailable = () =>
  typeof isSecureContext !== "undefined" && isSecureContext && typeof navigator !== "undefined" && !!(navigator as WakeLockNavigator).wakeLock;

export function KeepAwakeHelp({ platform }: { platform: Platform }) {
  const [held, setHeld] = useState(false);
  const sentinel = useRef<Sentinel | null>(null);
  const wanted = useRef(false);
  const request = async () => {
    try {
      const lock = await (navigator as WakeLockNavigator).wakeLock!.request("screen");
      sentinel.current = lock;
      setHeld(true);
      lock.addEventListener("release", () => { if (sentinel.current === lock) { sentinel.current = null; setHeld(false); } });
    } catch { setHeld(false); }
  };
  // The browser lets go of the lock when the page is hidden; it is asked again when the page is back.
  useEffect(() => {
    const back = () => { if (wanted.current && document.visibilityState === "visible" && !sentinel.current) void request(); };
    document.addEventListener("visibilitychange", back);
    return () => {
      document.removeEventListener("visibilitychange", back); wanted.current = false;
      // Already released by the browser (page hidden): nothing left to let go of.
      void sentinel.current?.release().catch(() => undefined);
    };
  }, []);
  if (wakeLockAvailable()) return <section className="remote-keep-awake">
    <h3>{t("Bildschirm wach halten")}</h3>
    <button className={held ? "secondary-button" : "primary-button"} aria-pressed={held} onClick={() => {
      wanted.current = !held;
      // A lock the browser already let go of cannot be released again; the button then shows the released state anyway.
      if (held) void sentinel.current?.release().catch(() => undefined); else void request();
    }}><Sun size={17} />{held ? t("Wach halten beenden") : t("Bildschirm wach halten")}</button>
  </section>;
  return <section className="remote-keep-awake">
    <h3>{t("Bildschirm wach halten")}</h3>
    <p className="muted">{t("Über das WLAN ohne HTTPS kann die Seite den Bildschirm nicht selbst wach halten. So geht es am Gerät:")}</p>
    {platform === "iphone" || platform === "ipad" ? <ul>
      <li>{t("Einstellungen → Anzeige & Helligkeit → Automatische Sperre: Nie.")}</li>
      <li>{t("Oder „Geführter Zugriff“: Einstellungen → Bedienungshilfen → Geführter Zugriff, dann in EmberDeck dreimal die Seitentaste drücken.")}</li>
    </ul> : platform === "android" ? <ul>
      <li>{t("Entwickleroptionen → „Aktiv lassen“: Der Bildschirm bleibt beim Laden an.")}</li>
      <li>{t("Oder „App fixieren“: Einstellungen → Sicherheit → App fixieren.")}</li>
    </ul> : <ul><li>{t("In den Einstellungen des Geräts die automatische Bildschirmsperre ausschalten.")}</li></ul>}
  </section>;
}
