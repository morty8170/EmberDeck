// What arrives from the host while the dashboard runs: approval requests of the AI agents, new notifications and the
// "Handy & Tablet" entries of the notification area.
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { openDeviceCenter, openPairing } from "../devices/openDeviceCenter";
import { onRemoteOpen } from "../remote/remoteApi";
import type { Notification, PendingRequest, Profile } from "../types";

/** The notification area's "Gerät koppeln…", "Geräte & Layouts…" and the settings (host event remote.open): pairing and
 * device centre open through their window events (devices/openDeviceCenter.ts), the settings on "Handy & Tablet". */
export function useRemoteOpen(openSettings: (tab: string) => void) {
  const onOpen = useEffectEvent(({ target }: { target: "pair" | "center" | "settings" }) => {
    if (target === "pair") openPairing();
    else if (target === "center") openDeviceCenter();
    else if (target === "settings") openSettings("remote");
  });
  useEffect(() => onRemoteOpen(onOpen), []);
}

/** Approval requests: a new one opens by itself unless it was closed before; a closed one stays one tap away (the
 * pill at the top, `pending`). The open request goes away when the host no longer lists it. */
export function useRequestQueue(requests: PendingRequest[]) {
  const [requestKey, setRequestKey] = useState("");
  const dismissed = useRef(new Set<string>());
  useEffect(() => {
    const next = requests.find(
      (request) => !request.stale && !dismissed.current.has(request.key),
    );
    if (next && !requestKey) setRequestKey(next.key);
    if (requestKey && !requests.some((r) => r.key === requestKey))
      setRequestKey("");
  }, [requests, requestKey]);
  const closeRequest = () => {
    if (requestKey) dismissed.current.add(requestKey);
    setRequestKey("");
  };
  return {
    requestKey,
    setRequestKey,
    closeRequest,
    activeRequest: requests.find((r) => r.key === requestKey),
    pending: requests.filter((r) => !r.stale).length,
  };
}

/** Whether a new notification may appear as a banner: "Nicht stören" holds back everything but timers and urgent
 * household alerts from Home Assistant; sources switched off in the settings never appear (timers always do). Price
 * alerts ("Kurse") were set up in the Markets widget itself and appear like an enabled source (not with "Nicht stören"). */
export function mayPopUp(item: Notification, settings: Profile["settings"]): boolean {
  if (settings.dnd && !(item.source === "Home Assistant" && item.priority === "high") && item.source !== "Timer") return false;
  return item.source === "Timer" || item.source === "Kurse" || settings.notificationSources.includes(item.source);
}

/** The banner for a new notification (with its sound if switched on). Only ids never seen before count as new:
 * the notifications present at the start do not appear, and deleting the newest entry does not announce the next
 * older one again. */
export function useNotificationPopup(ready: boolean, notifications: Notification[], settings: Profile["settings"]) {
  const { run } = useDeckActions();
  const [popup, setPopup] = useState<Notification | null>(null);
  const seenNotifications = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!ready) return;
    if (seenNotifications.current === null) {
      seenNotifications.current = new Set(notifications.map((n) => n.id));
      return;
    }
    const seen = seenNotifications.current;
    const item = notifications.find((n) => !seen.has(n.id));
    notifications.forEach((n) => seen.add(n.id));
    if (!item || !mayPopUp(item, settings)) return;
    setPopup(item);
    if (settings.sound) void run("notification.sound");
  }, [notifications, ready, settings, run]);
  return [popup, setPopup] as const;
}
