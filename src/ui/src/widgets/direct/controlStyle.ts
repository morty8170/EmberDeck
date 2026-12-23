// Normal controls or direct controls? (lane L9a "Das Ding selbst ist der Knopf", rulings R24/R25)
//
// The PC's panel (role "panel") never changes: it always shows a widget's normal controls, the mouse is at home there.
// On a phone or tablet (role "remote": iPhone/iPad web app, Android browser, Android app) and in the device centre's
// preview of one (role "preview", which shows what the device shows) the decision is:
//
//   setting („Bedienung“ of the device's layout)  phone                          tablet
//   "auto" (default, „Automatisch (nach Gerät)“)  direct; normal on a card that   normal while it fits, else direct
//                                                 holds the normal controls 1.5×
//   "direct" („Direkt (für kleine Bildschirme)“)  direct                          direct
//   "buttons" („Knöpfe wie am PC“)                normal while it fits, else direct (the safety net)
//
// A widget whose direct view is the whole widget at every size (the lists of direct/FitList.tsx, the picture frame) says
// so with `asked: true` in its minNormalSize: "auto" is direct on phone and tablet, the normal look comes only when the
// person asks for it with "buttons".
//
// "Fits" compares the card's measured size with what the widget's normal controls need (its own constant, in CSS px at
// --font-scale 1, multiplied by the card's --font-scale). A card not measured yet counts as fitting: the device's start
// value shows until the first measurement, which follows before the first paint (useLayoutEffect).
//
// API
//   controlStyle(role, deviceForm, setting, cardSize, needsForNormal): "normal" | "direct"   pure decision
//   controlModeOf(layout): ControlMode                       the layout's setting, unknown values read as "auto"
//   useControlStyle(widgetKind, ref, minNormalSize): "normal" | "direct"
//   useControlStyleInfo(widgetKind, ref, minNormalSize): { style, size }    size: the measured card box or null
//     ref: any element inside the widget's card, rendered by the component that calls the hook (it may appear later:
//     the hook looks for it after every render); the card is its .grid-stack-item-content (or .mode-card). The hook
//     measures that card (ResizeObserver), listens to window resize/orientationchange and to the text size (--font-scale
//     in the style of the page's root, .app), reads the device's form and setting from the shown device layout
//     (deviceLayouts.ts shownDeviceLayout; without a layout of its own: the form of its screen and "auto", see ownForm)
//     and decides again on every change – no reload. On the panel it measures
//     nothing and returns "normal". On a device it marks the card with data-control-style="normal|direct" and
//     data-control-kind="<widgetKind>" (for stylesheets, the phone fit bench and tests).
//   Size unit: the card box as clientWidth × clientHeight of the card (its padding and title line included), in CSS px
//     at --font-scale 1. On a device --font-scale = layout text size × automatic text scale × 1.06 (shell/theme.ts); the
//     hook multiplies minNormalSize by the card's --font-scale, so a value measured at scale s is entered divided by s.
//
// Example (widgets/direct/README.md):
//   const discordNormalSize = { width: 300, height: 170 };
//   const style = useControlStyle("discord", rootRef, discordNormalSize);
//   return style === "direct" ? <DirectDiscord … /> : <NormalDiscord … />;
import { createContext, useContext, useLayoutEffect, useState, type RefObject } from "react";
import { useProfile } from "../../DeckContext";
import { controlModes, shownDeviceLayout } from "../../deviceLayouts";
import { currentDevice, viewportForm } from "../../remote/device";
import { hostRole, type HostRole } from "../../transport";
import type { ControlMode, DeviceLayout, WidgetKind } from "../../types";

export type ControlStyle = "normal" | "direct";
export type DeviceForm = DeviceLayout["form"];
/** A card's inner size, or what a widget's normal controls need, in CSS pixels. */
export interface CardSize { width: number; height: number }
/** What a widget's normal controls need. `asked`: "auto" never shows them, only "buttons" does. */
export interface NormalSize extends CardSize { asked?: boolean }

/** How much larger than its normal controls need a phone card must be, in both directions, before "auto" shows the
 * normal controls on a phone (the brief's "a very large phone card may be normal"). */
export const ROOMY_PHONE_CARD = 1.5;

/** The zoom a smaller level of a device card's body draws `el` with (remote.css: .widget-body[data-fit="z70"] and so
 * on), else 1. A widget that counts what fits (PlusChip.tsx contentBox, the mixer's strips) counts in screen px with it,
 * so every level shows the same count: in its own larger CSS px a level that shows more entries fits and stays the
 * level, though the full level would fit with fewer (phone fit bench, fit fix FF4). */
export function levelZoom(el: HTMLElement): number {
  if (!el.closest('.widget-body[data-fit^="z"]')) return 1;
  const screen = el.getBoundingClientRect().width;
  return el.offsetWidth > 0 && screen > 0 ? screen / el.offsetWidth : 1;
}

/** The layout's „Bedienung“; anything unknown (a device's profile is the host's projection, never repaired there) is
 * "auto". */
export function controlModeOf(layout: { controlMode?: unknown } | null | undefined): ControlMode {
  const mode = layout?.controlMode;
  return (controlModes as readonly unknown[]).includes(mode) ? mode as ControlMode : "auto";
}

/** The decision (table above). `cardSize` null or 0 × 0: not measured yet. */
export function controlStyle(role: HostRole, deviceForm: DeviceForm, setting: ControlMode | undefined, cardSize: CardSize | null,
  needsForNormal: NormalSize): ControlStyle {
  if (role === "panel") return "normal";
  const mode = controlModeOf({ controlMode: setting });
  if (mode === "direct" || (mode === "auto" && needsForNormal.asked)) return "direct";
  const known = !!cardSize && cardSize.width > 0 && cardSize.height > 0;
  const holds = (factor: number) => !known || (cardSize!.width >= needsForNormal.width * factor && cardSize!.height >= needsForNormal.height * factor);
  if (mode === "buttons" || deviceForm === "tablet") return holds(1) ? "normal" : "direct";
  // A phone on "auto": direct, unless the card is very large (and measured).
  return known && holds(ROOMY_PHONE_CARD) ? "normal" : "direct";
}

/** The form when the device has no layout of its own (R24). With a layout the form is the layout's, which the PC made for
 * the form it stored for the device (pairing, "Welches Gerät?" in the setup). Without one the page only knows its own
 * screen: on the device the form of the screen now (remote/device.ts currentDevice – iPhone and iPad by the browser,
 * Android by the short side, 600 CSS px and more a tablet; the same rule the page used when it paired, but it may differ
 * from what the PC stored), in the preview the shown size. */
const ownForm = (role: HostRole): DeviceForm =>
  role === "remote" ? currentDevice().form : viewportForm(window.innerWidth, window.innerHeight);

/** The card of an element: the grid's content box of the widget (or a view's card). */
const cardOf = (el: HTMLElement | null): HTMLElement | null =>
  el?.closest<HTMLElement>(".grid-stack-item-content, .mode-card") ?? el?.parentElement ?? el;

interface Measured extends CardSize { scale: number }

/** Whether a widget's hook marks its card (data-control-style / data-control-kind). Only the card's own widget does: a
 * widget nested in another one's card (the weather on the media card's other side, Media.tsx) renders inside
 * `<ControlStyleMark.Provider value={false}>` – it decides its own style but leaves the card's mark to the card's widget. */
export const ControlStyleMark = createContext(true);

/** The style and the measured card box (CSS px, clientWidth × clientHeight of the card: its padding and title included;
 * null on the panel and before the first measurement), e.g. for a widget that also counts what fits ("+N"). */
export function useControlStyleInfo(widgetKind: WidgetKind, ref: RefObject<HTMLElement | null>, minNormalSize: NormalSize): { style: ControlStyle; size: CardSize | null } {
  const role = hostRole();
  const profile = useProfile();
  // The assigned layout carries the form; only a device without one asks its own (no media query on every render).
  const layout = role === "panel" ? null : profile.deviceLayouts?.[0] ?? shownDeviceLayout(profile, ownForm(role));
  const [measured, setMeasured] = useState<Measured | null>(null);
  // The text size of the device's layout and of the panel's settings: a change measures again (the card stays).
  const textKey = `${layout?.fontScale ?? ""}|${profile.settings.fontScale}`;
  // The card of the element given: looked for after every render, so an element that appears later (a body shown once
  // its data is there) is found as soon as this component renders it.
  const [card, setCard] = useState<HTMLElement | null>(null);
  // After every render on purpose (no dependency list): setCard changes nothing while the card stays the same.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (role === "panel") return;
    const found = cardOf(ref.current);
    setCard((before) => (before === found ? before : found));
  });

  useLayoutEffect(() => {
    if (role === "panel" || !card) return;
    const measure = () => {
      const scale = parseFloat(getComputedStyle(card).getPropertyValue("--font-scale")) || 1;
      const next = { width: card.clientWidth, height: card.clientHeight, scale };
      setMeasured((old) => (old && old.width === next.width && old.height === next.height && old.scale === next.scale ? old : next));
    };
    measure();
    const cleanups: (() => void)[] = [];
    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(measure);
      observer.observe(card);
      cleanups.push(() => observer.disconnect());
    }
    // Turning the device or the browser's bars change the page; the card's observer may not see a text size change.
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    cleanups.push(() => { window.removeEventListener("resize", measure); window.removeEventListener("orientationchange", measure); });
    // The text size: --font-scale is set in the style of the page's root (shell/useThemeVars.ts).
    const app = card.closest(".app");
    if (app && typeof MutationObserver === "function") {
      const text = new MutationObserver(measure);
      text.observe(app, { attributes: true, attributeFilter: ["style"] });
      cleanups.push(() => text.disconnect());
    }
    return () => { for (const clean of cleanups) clean(); };
  }, [role, card, textKey]);

  const scale = measured?.scale ?? 1;
  // The phone fit bench measures the normal controls' size (Test-Fit.ps1 -Target phone -NormalSizes): with
  // data-control-normal on the page's root a device shows them on every card, also below the constant.
  const benchNormal = role !== "panel" && document.documentElement.hasAttribute("data-control-normal");
  const style = role === "panel" || benchNormal ? "normal"
    : controlStyle(role, layout!.form, layout!.controlMode, measured, { ...minNormalSize, width: minNormalSize.width * scale, height: minNormalSize.height * scale });

  // The card says which style it shows (stylesheets, the phone fit bench, tests); never on the panel, and only from the
  // card's own widget (ControlStyleMark).
  const mark = useContext(ControlStyleMark);
  useLayoutEffect(() => {
    if (role === "panel" || !card || !mark) return;
    card.dataset.controlStyle = style;
    card.dataset.controlKind = widgetKind;
    return () => {
      if (card.dataset.controlStyle === style) delete card.dataset.controlStyle;
      if (card.dataset.controlKind === widgetKind) delete card.dataset.controlKind;
    };
  }, [role, card, style, widgetKind, mark]);

  return { style, size: role === "panel" || !card || !measured ? null : { width: measured.width, height: measured.height } };
}

export function useControlStyle(widgetKind: WidgetKind, ref: RefObject<HTMLElement | null>, minNormalSize: NormalSize): ControlStyle {
  return useControlStyleInfo(widgetKind, ref, minNormalSize).style;
}
