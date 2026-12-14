// The phone page's link (remoteLink.ts) for React: provided once by RemoteApp, read with useSyncExternalStore.
import { createContext, useContext, useSyncExternalStore } from "react";
import type { LinkState, RemoteLink } from "./remoteLink";

export const RemoteLinkContext = createContext<RemoteLink | null>(null);

const never = () => () => undefined;
const nothing = () => null;

/** The link's state, rendering again when it changes (null outside the phone page). */
export function useLinkState(): LinkState | null {
  const link = useContext(RemoteLinkContext);
  return useSyncExternalStore(link?.subscribe ?? never, link?.get ?? nothing);
}
export const useLink = () => useContext(RemoteLinkContext);

/** This device's name as the PC stores it (the ready frame's `name`, in the preview the shown device's; ruling R43),
 * for texts that name the device ("am PC unter Geräte & Layouts → „iPhone“ → …"). A rename on the PC signs the device
 * in again, so this follows it. Null outside the phone page or while the PC has not said it; grants.ts `deviceLabel`
 * words both cases. */
export function useDeviceName(): string | null {
  return useLinkState()?.name ?? null;
}
