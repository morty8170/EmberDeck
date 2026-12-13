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
