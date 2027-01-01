// Whether the system asks for less movement: Windows' "Animationseffekte" (a phone's or tablet's own switch) reach the page as
// prefers-reduced-motion. EmberDeck's own "Bewegung reduzieren" is a setting of the profile and not part of it.
import { useSyncExternalStore } from "react";

const query = () => typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
const reduced = () => query()?.matches === true;
const subscribe = (changed: () => void) => { const media = query(); media?.addEventListener("change", changed); return () => media?.removeEventListener("change", changed); };

/** Follows the switch while the page is open. */
export const useSystemReducedMotion = () => useSyncExternalStore(subscribe, reduced);
