// The way of an iPhone or iPad to EmberDeck on its Home Screen, step by step: the page on the device shows it for its own
// browser (HomeScreenGuide.tsx), the pairing dialog on the PC for a present Safari (devices/pair/appleViews.tsx).
//
// This is the one place with the names of Apple's buttons. They change with the system, so look at them with each new one:
// - iOS 17 and 18: Share in the bar at the bottom, "Add to Home Screen", "Add".
// - iOS 26 and 27: "…" beside the address first (unless the person has the larger bar: then Share is there at once), the same
//   entries, and "Open as Web App", which has to stay on: without it the icon only opens a tab. iOS 27 folds the entries away
//   behind "View More" (seen on 27.0.1; e2e/iphone.spec.ts follows these steps on a real iOS and fails when a name is gone).
// - iPad, and an iPhone with iOS 17 or 18 held sideways: Share at the top.
import "../locales/en-webapp";
import type { ReactNode } from "react";
import { CircleEllipsis, Share, SquarePlus, ToggleRight } from "lucide-react";
import { Marked } from "../dialogs/Marked";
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

/** `sign`: what the last button named in the text and in the note looks like, where the row shows another one. */
export interface HomeStep { icon: ReactNode; text: string; note?: string; sign?: ReactNode }
const SIZE = 22;

export function homeSteps({ way, webApp, turned }: HomeBrowser): HomeStep[] {
  const share: HomeStep = way === "menu"
    ? { icon: <CircleEllipsis size={SIZE} />, text: turned ? t("Tippe auf **…** und dann auf **Teilen**.") : t("Tippe unten auf **…** und dann auf **Teilen**."), note: t("Kein **…** da? Dann tippe gleich auf **Teilen**."),
      // Safari shows it without its name.
      sign: <Share size="1.1em" aria-hidden="true" /> }
    : { icon: <Share size={SIZE} />, text: way === "bar" ? t("Tippe unten auf **Teilen**.") : way === "top" ? t("Tippe oben auf **Teilen**.") : t("Tippe auf **Teilen**, meist neben der Adresse.") };
  return [
    share,
    webApp ? { icon: <SquarePlus size={SIZE} />, text: t("Tippe auf **Mehr anzeigen**, dann auf **Zum Home-Bildschirm**."), note: t("Kein **Mehr anzeigen** da? Dann scrolle nach unten.") }
      : { icon: <SquarePlus size={SIZE} />, text: t("Scrolle nach unten und wähle **Zum Home-Bildschirm**."), note: t("Fehlt der Eintrag? Tippe ganz unten auf **Aktionen bearbeiten**.") },
    webApp ? { icon: <ToggleRight size={SIZE} />, text: t("Lass **Als Web-App öffnen** an und tippe auf **Hinzufügen**.") }
      : { icon: <SquarePlus size={SIZE} />, text: t("Tippe auf **Hinzufügen**."), ...(way === "other" ? { note: t("Steht dort **Als Web-App öffnen**, lass es an.") } : {}) },
    { icon: <BrandMark size={SIZE + 1} />, text: t("Öffne **EmberDeck** auf dem Home-Bildschirm.") },
  ];
}

/** The steps as rows of a list: on the device and in the PC's dialog the same. */
export const HomeStepRows = ({ browser }: { browser: HomeBrowser }) => <>{homeSteps(browser).map(({ icon, text, note, sign }) => <li key={text}>
  <span aria-hidden="true">{icon}</span>
  <span><Marked text={text} sign={sign} />{note && <small><Marked text={note} sign={sign} /></small>}</span>
</li>)}</>;
