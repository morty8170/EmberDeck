// The whole height of the screen for the Home Screen app on an iPhone. From iOS 26 on a freshly opened one can be shorter than
// the screen by the height of the status bar (screenReport.ts statusBarTwice), with the gap at the bottom. A page as high as the
// screen gets the strip back (remote.css, --page-high). This looks whether it did: where iOS keeps the page short, data-short
// on the root ends it above the strip, so that nothing is cut off, and the strip gets the colour of the dashboard. Anywhere
// else, and as soon as the numbers no longer fit, nothing is touched. The room for the status bar is always kept: the page
// begins at the top of the screen (seen on iOS 27; until 0.36.1 the cards slid under the clock).
import { useEffect, useRef } from "react";
import type { DeviceInfo } from "./device";
import { freeEdges, SECOND_LOOK_MS, SIZE_SETTLE_MS, statusBarTwice } from "./screenReport";

export function applyFullHeight(top = () => freeEdges().top, root = document.documentElement) {
  const short = statusBarTwice(window.innerWidth, window.innerHeight, window.screen, top());
  const app = short ? document.querySelector(".app, .remote-pair") : null;
  // Written only when it is another one: what watches the root for a new theme (below) would else hear this again and again.
  if (short !== root.hasAttribute("data-short")) root.toggleAttribute("data-short", short);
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
    // iOS gives the strip back a moment after the page is drawn. Called short before that, the page would stay short.
    const from = Date.now() + SECOND_LOOK_MS;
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
    const later = () => { window.clearTimeout(timer); timer = window.setTimeout(apply, Math.max(SIZE_SETTLE_MS, from - Date.now())); };
    looks.observe(document.documentElement, LOOK);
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
