// The way to one place of "Handy & Tablet" from anywhere in the PC window: a step of the tour, or a link such as
// "Handy & Tablet → Gerät → Einstellungen → Rechte". The wish waits for the area's window, so it also reaches one that is
// only just opening and still loading. Nothing here knows the window's state (store.ts): App and the settings use it
// without loading the studio.
import { useEffectEvent, useLayoutEffect } from "react";
import { openDeviceCenter } from "../openDeviceCenter";

export interface StudioPlace {
  half: "design" | "settings";
  /** The group of the device's settings to open; without one they stay as they are. */
  group?: "look" | "standby" | "rights" | "layout" | "device";
  /** The paired device it is about; without one the device shown stays. */
  deviceId?: string;
}

const wishEvent = "emberdeck:studio-place";
let waiting: StudioPlace | null = null;

/** The place alone, for someone who opens the window without giving it the focus (the tour keeps it on its card). */
export function wishStudioAt(place: StudioPlace) {
  waiting = place;
  window.dispatchEvent(new Event(wishEvent));
}

/** Opens "Handy & Tablet" at a place, whatever the usage: as the main view or as its dialog. */
export function openStudioAt(place: StudioPlace) {
  wishStudioAt(place);
  openDeviceCenter();
}

/** For the area's window: gets every wish once, the newest one also when it was made before the window was there. */
export function useStudioWish(take: (place: StudioPlace) => void) {
  const onWish = useEffectEvent(() => {
    const place = waiting;
    waiting = null;
    if (place) take(place);
  });
  // Before the first paint: a window that opens for a wish never shows another half first.
  useLayoutEffect(() => {
    onWish();
    window.addEventListener(wishEvent, onWish);
    return () => window.removeEventListener(wishEvent, onWish);
  }, []);
}
