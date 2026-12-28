// The whole height of the screen for the Home Screen app on an iPhone, where iOS 26 can count the status bar twice
// (screenReport.ts statusBarTwice): the page gives the second one back (--safe-top, remote.css) and gives the strip iOS may
// leave below it the colour of the dashboard. Anywhere else, and as soon as the numbers no longer fit, nothing is touched.
import { useEffect, useRef } from "react";
import type { DeviceInfo } from "./device";
import { freeEdges, SIZE_SETTLE_MS, statusBarTwice } from "./screenReport";

export function applyFullHeight(top = () => freeEdges().top, root = document.documentElement) {
  const twice = statusBarTwice(window.innerWidth, window.innerHeight, window.screen, top());
  const app = twice ? document.querySelector(".app, .remote-pair") : null;
  // Written only when it is another one: what watches the root for a new theme (below) would else hear this again and again.
  if (twice !== (root.style.getPropertyValue("--safe-top") !== "")) { if (twice) root.style.setProperty("--safe-top", "0px"); else root.style.removeProperty("--safe-top"); }
  const colour = app ? getComputedStyle(app).backgroundColor : "";
  if (colour !== written) root.style.backgroundColor = written = colour;
}
/** The colour as it was written (the browser may spell it in another way). */
let written = "";

/** What says that the colours changed: the palette on the root (shell/useThemeVars.ts) and the dashboard's own values. */
const LOOK = { attributes: true, attributeFilter: ["style", "data-ultra", "data-style", "data-scheme"] };

/** `paired`: the pairing screen has made way for the dashboard, or the other way round. */
export function useFullHeight({ platform, standalone }: DeviceInfo, paired: boolean) {
  const watches = platform === "iphone" && standalone;
  const soon = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!watches) return;
    let timer = 0, seen: Element | null = null;
    const looks = new MutationObserver(() => later());
    const apply = () => {
      applyFullHeight();
      const app = document.querySelector(".app");
      if (app === seen) return;
      looks.disconnect();
      looks.observe(document.documentElement, LOOK);
      if (app) looks.observe(app, LOOK);
      seen = app;
    };
    // The size and the edges of a turn come one after the other, and the dashboard's colour a moment after its page.
    const later = () => { window.clearTimeout(timer); timer = window.setTimeout(apply, SIZE_SETTLE_MS); };
    looks.observe(document.documentElement, LOOK);
    apply();
    later();
    soon.current = later;
    window.addEventListener("resize", later);
    window.addEventListener("orientationchange", later);
    return () => {
      soon.current = null;
      window.clearTimeout(timer);
      looks.disconnect();
      window.removeEventListener("resize", later);
      window.removeEventListener("orientationchange", later);
    };
  }, [watches]);
  useEffect(() => { soon.current?.(); }, [paired]);
}
