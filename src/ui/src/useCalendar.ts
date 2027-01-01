// The appointments of the Home Assistant calendars for what shows them: the calendar's card (extraWidgets.tsx) and the Standby
// page (standby/OneThing.tsx). Read when it appears and every five minutes; a phone or tablet names the card it asks for.
import { useEffect, useState } from "react";
import { eventTime } from "./calendarTime";
import { useDeckActions, useSnapshotOf } from "./DeckContext";
import type { CalendarEvent } from "./extraWidgets";
import { startPolling } from "./polling";
import type { Appointment } from "./standby/standbyRules";
import { useWidgetArgs } from "./widgetContext";

export const calendarEvery = 300_000;
export interface CalendarNow {
  connected: boolean;
  /** How many calendars Home Assistant has. */
  calendars: number;
  /** null until a list came. */
  events: CalendarEvent[] | null;
  /** The calendars that could not be read. */
  failed: string[];
  /** The last refresh failed: `events` is the list from before, of `loadedAt`. */
  stale: boolean;
  loadedAt: number;
}
/** The list for the Standby places; null while no calendar is there or none was read, which never means that nothing is on. */
export const appointmentsOf = ({ connected, calendars, events }: CalendarNow): Appointment[] | null => connected && calendars > 0 && events
  ? events.map(({ title, start, end, allDay }) => ({ title, start: eventTime(start, allDay), end: eventTime(end, allDay), allDay })) : null;
/** `card`: the card a device names, outside a widget. */
export function useCalendar(active = true, card?: string): CalendarNow {
  const { run } = useDeckActions();
  // On a phone the host fixes the days itself and only for a calendar on the device's dashboard.
  const deviceArgs = useWidgetArgs(card);
  const snapshot = useSnapshotOf("haControls", "haStatus");
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  // A refresh that failed keeps the last list (or, before any list, says the dates could not be fetched): a failure
  // must never read as "Keine Termine". `loadedAt` is when the shown list came through.
  const [stale, setStale] = useState(false);
  const [loadedAt, setLoadedAt] = useState(0);
  const connected = snapshot.haStatus === "Verbunden";
  const calendars = (snapshot.haControls ?? []).filter((c) => c.domain === "calendar").length;
  useEffect(() => {
    if (!connected || !active) return;
    let live = true;
    // Quiet: the card shows the failure itself instead of a message every five minutes.
    const load = () => void run("ha.events", deviceArgs({ days: 7 }), { quiet: true }).then((result) => {
      if (!live) return;
      const list = Array.isArray(result) ? result : result?.events;
      const names = !Array.isArray(result) && Array.isArray(result?.failed) ? result.failed : [];
      setFailed(names);
      // No answer, or no dates while calendars failed (all of them, or the only ones with dates): not "nothing on".
      if (!Array.isArray(list) || (!list.length && names.length)) { setStale(true); return; }
      setEvents(list);
      setStale(false);
      setLoadedAt(Date.now());
    });
    const stop = startPolling(load, calendarEvery);
    return () => { live = false; stop(); };
  }, [connected, calendars, active, run, deviceArgs]);
  return { connected, calendars, events, failed, stale, loadedAt };
}
