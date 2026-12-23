// The one row of notes in the strip above the cards (appNotice.css), shared by AppUpdateNotice, HandoverNotice and
// AndroidAppNote: while a note is shown the strip is as tall as the row, which is measured here and handed to CSS
// (--app-notice-h), so its text may grow with the device's text size without covering a card.
import { useLayoutEffect, useRef } from "react";

export function useNoticeRow(shown: boolean) {
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = row.current;
    if (!shown || !element) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--app-notice-h", `${Math.ceil(element.getBoundingClientRect().height) + 2}px`);
    measure();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    return () => { observer?.disconnect(); root.style.removeProperty("--app-notice-h"); };
  }, [shown]);
  return row;
}
