// What arrives from the host while the dashboard runs: approval requests of the AI agents, new notifications and the
// "Handy & Tablet" entries of the notification area.
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { openDeviceCenter, openPairing } from "../devices/openDeviceCenter";
import { onRemoteOpen } from "../remote/remoteApi";
import type { Notification, PendingRequest, Profile } from "../types";

/** The notification area's "Gerät koppeln…", "Handy & Tablet…" and the settings (host event remote.open): pairing and the
 * window "Handy & Tablet" open through their window events (devices/openDeviceCenter.ts), the settings on their page of
 * that name. */
export function useRemoteOpen(openSettings: (tab: string) => void) {
  const onOpen = useEffectEvent(({ target }: { target: "pair" | "center" | "settings" }) => {
    if (target === "pair") openPairing();
    else if (target === "center") openDeviceCenter();
    else if (target === "settings") openSettings("remote");
  });
  useEffect(() => onRemoteOpen(onOpen), []);
}

/** How long the next request waits after the open one went (longer than a double tap). */
export const nextRequestMs = 500;

/** Approval requests: a new one opens by itself unless it was closed before; a closed one stays one tap away
 * (RequestNotice.tsx, `pending`). The open request goes away when the host no longer lists it (answered, withdrawn); the next
 * one then waits a moment, so a tap meant for the one that just went never answers another. `quiet`: Standby says itself who
 * waits and opens the request at a tap; what came meanwhile opens once Standby ends. */
export function useRequestQueue(requests: PendingRequest[], quiet = false) {
  const [requestKey, setRequestKey] = useState("");
  const [pause, setPause] = useState(false);
  const dismissed = useRef(new Set<string>());
  useEffect(() => {
    if (!pause) return;
    const timer = window.setTimeout(() => setPause(false), nextRequestMs);
    return () => window.clearTimeout(timer);
  }, [pause]);
  useEffect(() => {
    if (requestKey && !requests.some((r) => r.key === requestKey)) { setRequestKey(""); setPause(true); return; }
    const next = requests.find(
      (request) => !request.stale && !dismissed.current.has(request.key),
    );
    if (next && !requestKey && !pause && !quiet) setRequestKey(next.key);
  }, [requests, requestKey, pause, quiet]);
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

/** The list "Meldungen": while it is open its entries count as read, also what arrives meanwhile. Closed, the host is told:
 * what was read from Claude and Codex then goes (AgentNotices), so nothing leaves the list while somebody reads it. */
export function useReadNotices(open: boolean, notifications: Notification[]) {
  const { run } = useDeckActions();
  const unread = open && notifications.some((item) => !item.read);
  useEffect(() => { if (unread) void run("notifications.read"); }, [unread, run]);
  useEffect(() => { if (open) return () => void run("notifications.read", { closed: true }, { quiet: true }); }, [open, run]);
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
 * older one again. `elsewhere`: Standby says it in its own line (standby/PanelStandby.tsx), so only the sound is left here, and a
 * banner that stands goes. */
export function useNotificationPopup(ready: boolean, notifications: Notification[], settings: Profile["settings"], elsewhere = false) {
  const { run } = useDeckActions();
  const [popup, setPopup] = useState<Notification | null>(null);
  if (elsewhere && popup) setPopup(null);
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
    if (!elsewhere) setPopup(item);
    if (settings.sound) void run("notification.sound");
  }, [notifications, ready, settings, run, elsewhere]);
  return [popup, setPopup] as const;
}
