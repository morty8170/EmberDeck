// The PC's monitors for the PC controls (display.list, RemoteCommands.PcControl.cs; lane L8a of the Android app plan): on a
// phone or tablet handles instead of Windows' ids, "Display 2" as the label, which one is the main monitor and which one
// EmberDeck itself is on, whether the OLED cover is on and – naming an OLED widget – the monitor that widget would cover
// (its saved monitor stays on the PC). The panel has the same from its own state (monitors, dashboardDeviceName,
// oledActive). Read while such a tile is shown, every few seconds, and right after a change.
import { useEffect, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { startPolling } from "../polling";
import type { Monitor } from "../types";
import { useWidgetArgs } from "../widgetContext";

/** The last six only when asked for with { hdr: true }: the words of the HDR card (hdr/hdrStates.ts). */
export interface DisplayEntry { id: string; label: string; primary: boolean; panel: boolean; hdr?: string; reason?: string; busy?: boolean; place?: string; number?: number; main?: boolean }
export interface DisplayList { monitors: DisplayEntry[]; oledActive: boolean; oledTarget: string | null }

const entry = (value: unknown): value is DisplayEntry => {
  const v = value as Partial<DisplayEntry> | null;
  return !!v && typeof v.id === "string" && typeof v.label === "string" && typeof v.primary === "boolean" && typeof v.panel === "boolean";
};
/** A host answer of display.list, or null. */
export function displayList(value: unknown): DisplayList | null {
  const v = value as Partial<DisplayList> | null;
  if (!v || !Array.isArray(v.monitors) || typeof v.oledActive !== "boolean") return null;
  return { monitors: v.monitors.filter(entry), oledActive: v.oledActive, oledTarget: typeof v.oledTarget === "string" ? v.oledTarget : null };
}

/** "Display 2" for "\\.\DISPLAY2", as the host words it for a device (and the OLED tile on the panel). */
export const displayLabel = (deviceName: string, index: number) => {
  const number = /DISPLAY(\d{1,3})$/i.exec(deviceName)?.[1];
  return `Display ${number ?? index + 1}`;
};
/** The panel's monitors in the same shape. */
export const panelDisplays = (monitors: readonly Monitor[], dashboard: string | undefined): DisplayEntry[] =>
  monitors.map((m, i) => ({ id: m.id, label: displayLabel(m.deviceName, i), primary: m.primary, panel: !!dashboard && m.deviceName === dashboard }));

/** The monitor a brightness control shows first: the main monitor unless EmberDeck is on it, then any other, then the
 * one EmberDeck is on. */
export const firstDisplay = (monitors: readonly DisplayEntry[]) =>
  monitors.find((m) => m.primary && !m.panel) ?? monitors.find((m) => !m.panel) ?? monitors[0];

/** The monitors as the host tells this device (or the preview), for the widget the hook runs in; null until known. `on`
 * false: not read at all. The second value reads again at once. */
export function useDisplays(on: boolean): [DisplayList | null, () => void] {
  const { run } = useDeckActions();
  const args = useWidgetArgs();
  const [list, setList] = useState<DisplayList | null>(null);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const load = () => void Promise.resolve(run("display.list", args({}), { quiet: true })).then((answer) => {
      const next = displayList(answer);
      if (live && next) setList(next);
    });
    const stop = startPolling(load, 5000);
    return () => { live = false; stop(); };
  }, [on, run, args, again]);
  return [list, () => setAgain((n) => n + 1)];
}
