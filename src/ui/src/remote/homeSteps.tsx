// The way of an iPhone or iPad to EmberDeck on its Home Screen, step by step: the page on the device shows it for its own
// browser (HomeScreenGuide.tsx), the pairing dialog on the PC for a present Safari (devices/pair/appleViews.tsx).
//
// This is the one place with the names of Apple's buttons. They change with the system, so look at them with each new one:
// - iOS 17 and 18: Share in the bar at the bottom, "Add to Home Screen", "Add".
// - iOS 26 and 27: "…" beside the address first (unless the person has the larger bar: then Share is there at once), the same
//   entries, and "Open as Web App", which has to stay on: without it the icon only opens a tab.
// - iPad, and an iPhone with iOS 17 or 18 held sideways: Share at the top.
import "../locales/en-webapp";
import type { ReactNode } from "react";
import { CircleEllipsis, Share, SquarePlus, ToggleRight } from "lucide-react";
import { t } from "../i18n";
import { BrandMark } from "../Splash";
import type { Platform } from "./device";

/** Where the first button is: "menu" behind "…" at the bottom, "bar" at the bottom, "top" at the top, "other": not Safari. */
export type HomeWay = "menu" | "bar" | "top" | "other";
/** `webApp`: this Safari asks whether the icon opens as a web app. `turned`: held sideways, so "…" is not at the bottom. */
export interface HomeBrowser { way: HomeWay; webApp: boolean; turned?: true }

/** Browsers with Safari's engine but their own buttons, also where they add Safari's "Version/". */
const notSafari = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\/|YaBrowser|Brave/;

/** From iOS 26 on Safari says "OS 18_6" for good; its own version goes on. */
export function homeBrowser(userAgent: string, platform: Platform, sideways = false): HomeBrowser {
  const version = notSafari.test(userAgent) ? undefined : /Version\/(\d+)/.exec(userAgent)?.[1];
  if (!version) return { way: "other", webApp: false };
  const webApp = Number(version) >= 26;
  if (platform === "ipad" || (sideways && !webApp)) return { way: "top", webApp };
  return webApp ? { way: "menu", webApp, ...(sideways ? { turned: true } : {}) } : { way: "bar", webApp };
}

export interface HomeStep { icon: ReactNode; text: string; note?: string }
const SIZE = 22;

export function homeSteps({ way, webApp, turned }: HomeBrowser): HomeStep[] {
  const share: HomeStep = way === "menu"
    ? { icon: <CircleEllipsis size={SIZE} />, text: turned ? t("Tippe auf **…** und dann auf **Teilen**.") : t("Tippe unten auf **…** und dann auf **Teilen**."), note: t("Kein **…** da? Dann tippe gleich auf **Teilen**.") }
    : { icon: <Share size={SIZE} />, text: way === "bar" ? t("Tippe unten auf **Teilen**.") : way === "top" ? t("Tippe oben auf **Teilen**.") : t("Tippe auf **Teilen**, meist neben der Adresse.") };
  return [
    share,
    { icon: <SquarePlus size={SIZE} />, text: t("Scrolle nach unten und wähle **Zum Home-Bildschirm**."), note: t("Fehlt der Eintrag? Tippe ganz unten auf **Aktionen bearbeiten**.") },
    webApp ? { icon: <ToggleRight size={SIZE} />, text: t("Lass **Als Web-App öffnen** an und tippe auf **Hinzufügen**.") }
      : { icon: <SquarePlus size={SIZE} />, text: t("Tippe auf **Hinzufügen**."), ...(way === "other" ? { note: t("Steht dort **Als Web-App öffnen**, lass es an.") } : {}) },
    { icon: <BrandMark size={SIZE + 1} />, text: t("Öffne **EmberDeck** auf dem Home-Bildschirm.") },
  ];
}
