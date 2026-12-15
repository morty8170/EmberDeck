// Notifications on a phone, a tablet and in the device centre's preview (Android app plan, lane L8c). The host sends a
// device no "notifications" events (RemoteHub keeps them on the PC) and an empty list in "init": the widget asks for the
// list itself with "notifications.list", which needs the data area "Mitteilungen" and the widget on the device's dashboard
// (RemoteCommands.Data.cs). Plain requests over the page's own connection – no app bridge, no browser-only API – so the
// same works in Safari on an iPhone or iPad. The panel keeps its own list (DeckContext, useInbox).
import { useEffect, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { startPolling } from "../polling";
import { hostRole } from "../transport";
import { useWidgetArgs } from "../widgetContext";

/** A notification as a device gets it (RemoteProjection.Notifications): its id is a handle of the session; source and
 * priority come from a fixed list; title and text are left out when they carry a path or an address. In the preview the
 * panel's own entries arrive (the same fields, never null). */
export interface DeviceNotification {
  id: string;
  source: string | null;
  title: string | null;
  message: string | null;
  priority: string;
  time: string | null;
  read: boolean;
}

/** How often a device asks again for its notifications while the page is visible. */
export const notificationsEvery = 15_000;

const isNotification = (value: unknown): value is DeviceNotification =>
  !!value && typeof value === "object" && typeof (value as DeviceNotification).id === "string";

/** The notifications of a phone, a tablet or the preview, asked for by the widget it is drawn in; null while not known
 * yet, and always null on the panel (it has its own list). Background reloads stay quiet: a refusal turns the widget into
 * its calm surface (DeckContext), anything else keeps the last list. */
export function useDeviceNotifications(): DeviceNotification[] | null {
  const { run } = useDeckActions();
  const args = useWidgetArgs();
  const device = hostRole() !== "panel";
  const [list, setList] = useState<DeviceNotification[] | null>(null);
  useEffect(() => {
    if (!device) return;
    let live = true;
    const load = () => void run("notifications.list", args({}), { quiet: true }).then((result) => {
      if (live && Array.isArray(result)) setList((result as unknown[]).filter(isNotification));
    });
    const stop = startPolling(load, notificationsEvery);
    return () => { live = false; stop(); };
  }, [device, run, args]);
  return device ? list : null;
}
