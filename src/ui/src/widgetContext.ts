// What a widget's parts may need to know about the widget they belong to (WidgetContent provides it) and about the page
// they run on: on a phone or tablet a gate may show a calm surface instead of the widget (remote/RemoteWidgets.tsx), and
// the widget's data commands name the widget instead of sending their arguments. The host takes those from the saved
// profile (RemoteCommands: feeds, quotes, GitHub, weather) and refuses a widget that is not on the device's dashboard.
import { createContext, createElement, useCallback, useContext, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { msg, t } from "./i18n";
import { hostRole } from "./transport";
import type { Widget } from "./types";

/** The id of the widget a component is drawn in (null outside a widget, e.g. a view page). */
export const WidgetIdContext = createContext<string | null>(null);

/** True in the widget library's list: a small picture of a card, which asks the host for nothing. It shows what the live
 * data has anyway; the readers (useDemand, usePingDemand) and Spotify stay off. */
export const StillPreviewContext = createContext(false);

/** True in the editor of an own widget: a curve that has no values yet shows a quiet drawing of one in their place, so a
 * ready-made widget looks as it will. Never on the dashboard. A text: a shortcuts card as it is while this program is in front. */
export const SketchContext = createContext<boolean | string>(false);

/** Phone and tablet: decides per widget whether it is shown or a calm surface instead (children = the widget). */
export type WidgetGate = ComponentType<{ widget: Widget; children: ReactNode }>;
export const WidgetGateContext = createContext<WidgetGate | null>(null);
/** Phone and tablet: the device has the tier Launch (over USB and Wi-Fi, R44), so its tiles may start (the gate says). */
export const DeviceLaunchContext = createContext(false);
/** Phone and tablet: the whole refusal of a command the host refused for this device, with the way to the switch on the
 * PC ("Für dieses Gerät nicht freigegeben – am PC unter Handy & Tablet → …", R43). RemoteApp provides it from
 * remote/grants.ts, so the panel never loads that; null on the panel. */
export const RefusalTextContext = createContext<((method: string) => string) | null>(null);

/** Around a widget's content (Grid.tsx): names the widget for its parts and lets a phone's gate stand in for it. */
export function WidgetFrame({ widget, children }: { widget: Widget; children: ReactNode }) {
  const Gate = useContext(WidgetGateContext);
  return createElement(WidgetIdContext.Provider, { value: widget.id }, Gate ? createElement(Gate, { widget, children }) : children);
}

/**
 * Arguments of a widget's data command: unchanged on the PC and in the preview; on a phone or tablet only the widget's
 * id and the fields named in `keep` (the GitHub repository and list, a picture source, a Spotify part), since the host
 * takes everything else from the saved profile.
 */
export function deviceArgs<A extends object>(widgetId: string | null, args: A, keep: readonly (keyof A)[] = []): A {
  if (hostRole() !== "remote") return args;
  const out: Record<string, unknown> = widgetId ? { widget: widgetId } : {};
  for (const key of keep) if (args[key] !== undefined) out[key as string] = args[key];
  return out as A;
}

/** deviceArgs for the widget the component is drawn in, or for the card `own` of a fixed page (the Standby page's lines). */
export function useWidgetArgs(own?: string) {
  const around = useContext(WidgetIdContext), id = own ?? around;
  return useCallback(<A extends object>(args: A, keep: readonly (keyof A)[] = []) => deviceArgs(id, args, keep), [id]);
}

// ---- Refused widgets on a device ----
/** The host's two refusals for a device (RemoteRefused). */
export type Refusal = "pc-only" | "not-shared";
const refusals: [Refusal, string][] = [["pc-only", msg("Nur am PC möglich.")], ["not-shared", msg("Für dieses Gerät nicht freigegeben.")]];

/** Which refusal an error text is (the host's German, or its English), or null for any other error. */
export function refusalOf(message: string): Refusal | null {
  return refusals.find(([, text]) => message === text || message === t(text))?.[0] ?? null;
}

let refused = new Map<string, Refusal>();
const listeners = new Set<() => void>();
const subscribeRefused = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const changed = () => { for (const listener of [...listeners]) listener(); };

/** A widget's data command was refused: the widget gives way to a calm surface and stops asking. */
export function markRefused(widgetId: string, refusal: Refusal) {
  if (refused.get(widgetId) === refusal) return;
  refused = new Map(refused).set(widgetId, refusal);
  changed();
}
/** A new session (other rights, another layout): every widget may try again. */
export function clearRefused() {
  if (!refused.size) return;
  refused = new Map();
  changed();
}
export function useRefusal(widgetId: string): Refusal | null {
  return useSyncExternalStore(subscribeRefused, () => refused.get(widgetId) ?? null);
}
