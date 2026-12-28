// The whole height of the screen for the Home Screen app on an iPhone, where iOS 26 can count the status bar twice
// (screenReport.ts statusBarTwice): the page gives the second one back (--safe-top, remote.css) and gives the strip iOS may
// leave below it the colour of the dashboard. Anywhere else, and as soon as the numbers no longer fit, nothing is touched.
import { useEffect } from "react";
import type { DeviceInfo } from "./device";
import { freeEdges, SIZE_SETTLE_MS, statusBarTwice } from "./screenReport";

export function applyFullHeight(top = () => freeEdges().top, root = document.documentElement) {
  const twice = statusBarTwice(window.innerWidth, window.innerHeight, window.screen, top());
  const app = twice ? document.querySelector(".app, .remote-pair") : null;
  if (twice) root.style.setProperty("--safe-top", "0px"); else root.style.removeProperty("--safe-top");
  root.style.backgroundColor = app ? getComputedStyle(app).backgroundColor : "";
}

export function useFullHeight({ platform, standalone }: DeviceInfo) {
  const watches = platform === "iphone" && standalone;
  useEffect(() => {
    if (!watches) return;
    let timer = 0;
    // The size and the edges of a turn come one after the other.
    const later = () => { window.clearTimeout(timer); timer = window.setTimeout(() => applyFullHeight(), SIZE_SETTLE_MS); };
    applyFullHeight();
    // The dashboard's colour is there a moment after its page.
    later();
    window.addEventListener("resize", later);
    window.addEventListener("orientationchange", later);
    return () => { window.clearTimeout(timer); window.removeEventListener("resize", later); window.removeEventListener("orientationchange", later); };
  }, [watches]);
}
