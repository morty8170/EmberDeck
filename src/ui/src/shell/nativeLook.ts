// The questions EmberDeck asks in Windows windows of its own – before a phone is paired, before a program from a profile
// starts – are drawn by the host (Services/NativeDialog.cs), so no page can answer them. They follow the theme on screen all
// the same: this names the four colours the interface's own dialogs are made of. The host mixes the rest from them, keeps
// every text readable itself and stays with EmberDeck's dark look until it has heard of a theme.
import { useEffect, useRef, type RefObject } from "react";
import { call, nativeAvailable } from "../bridge";
import { computedHex } from "../color";

/** The colours as `#rrggbb`: the ground of a dialog, its main and its secondary text, the accent. */
export interface NativeLook { page: string; ink: string; muted: string; accent: string }

/** Where the colours stand: the ground of a dialog (a window colour of the person's own comes first, additions.css), its
 * main and secondary text, the accent (design/dashboard.css). */
const sources: Record<keyof NativeLook, string> = {
  page: "var(--user-window, var(--u-base))", ink: "var(--u-ink)", muted: "var(--u-dim)", accent: "var(--accent)",
};

/** The colours as they come out on screen at this place of the page; null where the browser does not say them. */
export function readLook(place: HTMLElement): NativeLook | null {
  // A custom property answers with its text, a real colour with its value: so each one is worn for a moment.
  const probe = document.createElement("i");
  probe.hidden = true;
  place.append(probe);
  try {
    const read = (source: string) => { probe.style.color = source; return computedHex(getComputedStyle(probe).color); };
    const page = read(sources.page), ink = read(sources.ink), muted = read(sources.muted), accent = read(sources.accent);
    return page && ink && muted && accent ? { page, ink, muted, accent } : null;
  } finally {
    probe.remove();
  }
}

/** Tells the host the look whenever `theme` (whatever the colours depend on) changes them. `place` lies inside the app
 * element, where they are defined. */
export function useNativeLook(place: RefObject<HTMLElement | null>, active: boolean, theme: string) {
  const told = useRef("");
  useEffect(() => {
    if (!active || !place.current || !nativeAvailable()) return;
    const look = readLook(place.current), text = JSON.stringify(look);
    if (!look || text === told.current) return;
    told.current = text;
    // Not told: the next change tries again, until then the host keeps the look it has.
    call("window.look", look).catch(() => { told.current = ""; });
  }, [place, active, theme]);
}
