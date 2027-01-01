// Small hooks the newer widgets share: changing their own configuration from the card, the card's size, a per-PC
// remembered choice (open note, open list) and host data that is only collected while it is shown.
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { call, nativeAvailable, onLinkReady } from "./bridge";
import { useDeckActions, useSnapshot } from "./DeckContext";
import { allPages } from "./deviceLayouts";
import { t } from "./i18n";
import { LayoutTargetContext, withWidgetConfig } from "./layoutTarget";
import { createLease,onPageVisibility, pageVisibleNow, type Lease } from "./lease";
import { useFlushOnExit } from "./exitFlush";
import { hostRole } from "./transport";
import { StillPreviewContext } from "./widgetContext";
import type { Widget } from "./types";

/** Whether the page is shown (false while the window is minimised or hidden, as the embedded browser reports it). */
export function usePageVisible() {
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
}

/** Running on battery (laptop unplugged); false where the browser cannot tell or the PC has no battery. */
export function useOnBattery() {
  const [battery, setBattery] = useState(false);
  useEffect(() => {
    type Manager = EventTarget & { charging: boolean };
    const nav = navigator as Navigator & { getBattery?: () => Promise<Manager> };
    let manager: Manager | null = null, live = true;
    const update = () => { if (manager && live) setBattery(!manager.charging); };
    // Refused (no battery API in this context): counts as "cannot tell", see above.
    nav.getBattery?.().then((m) => { if (!live) return; manager = m; update(); m.addEventListener("chargingchange", update); }).catch(() => undefined);
    return () => { live = false; manager?.removeEventListener("chargingchange", update); };
  }, []);
  return battery;
}

/** Minutes without mouse or keyboard input at the PC after which the theme's motion pauses by itself. */
export const DECOR_IDLE_MINUTES = 5;
/** The theme's motion pauses by itself when nobody is looking or power is short: on battery and after a few minutes
 * without input at the PC (Windows idle time). It comes back with the next input or the charger. */
export function useDecorAutoPause() {
  const idle = useSnapshot((s) => (s.activity?.idleSeconds ?? 0) >= DECOR_IDLE_MINUTES * 60);
  const battery = useOnBattery();
  return idle || battery;
}

/** Changes this widget's configuration: through the layout target the widgets are given (LayoutTargetContext, e.g. a
 * device's own pages), else in the profile wherever it is (any view, any page; also its portrait copy). The one way a card
 * changes what is written in it (`entries`, sharedEntries.ts). A phone, a tablet or the preview never changes a widget (set
 * up at the PC, decision A6): it says so instead. */
export function useWidgetEdit(widgetId: string) {
  const { update, toast } = useDeckActions();
  const target = useContext(LayoutTargetContext);
  return useCallback((change: (config: Widget["config"]) => void) => {
    if (hostRole() !== "panel") { toast(t("Am PC einrichten.")); return; }
    if (target) return target.write((pages) => withWidgetConfig(pages, widgetId, change), { entries: true });
    update((p) => { for (const page of allPages(p)) for (const w of page.widgets) if (w.id === widgetId) change(w.config); }, { entries: true });
  }, [update, toast, widgetId, target]);
}

/** A card's own copy of what is written in it (its notes, its lists), ahead of the profile while something is typed. What
 * changes elsewhere – a task from a phone, "Rückgängig" – takes its place while nothing is being written here; with `busy`
 * only that change goes into the copy (`merge`: sharedEntries.ts), so the next key does not write over it. */
export function useOwnCopy<T>(saved: T, busy: boolean, merge: (mine: T, before: T, after: T) => T) {
  const [copy, setCopy] = useState(saved), [known, setKnown] = useState(saved);
  if (JSON.stringify(saved) !== JSON.stringify(known)) {
    setKnown(saved);
    setCopy(busy ? merge(copy, known, saved) : saved);
  }
  return [copy, setCopy] as const;
}

/** Whether it was ever true while this part is shown. */
export function useOnce(now: boolean): boolean {
  const [was, setWas] = useState(now);
  if (now && !was) setWas(true);
  return was || now;
}
/** Width and height of an element in CSS pixels (follows resizing). */
export function useElementSize<T extends HTMLElement>(ref: RefObject<T | null>, limitToScreenHeight = false) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const { clientWidth: width, clientHeight } = element;
      const rendered = limitToScreenHeight ? element.getBoundingClientRect().height : 0;
      const height = rendered > 0 ? Math.min(clientHeight, Math.floor(rendered)) : clientHeight;
      setSize((old) => old.width === width && old.height === height ? old : { width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, limitToScreenHeight]);
  return size;
}

/** The person's font size as far as this card grants it (--card-text, design/cardText.css: a number or min(number, limit)),
 * for widgets that count how many rows or strips fit. */
export const cardTextScale = (element: HTMLElement) =>
  Math.min(...(getComputedStyle(element).getPropertyValue("--card-text").match(/[\d.]+/g) ?? ["1"]).map(Number));

/** Size of the card the element sits in (the card content, the container of the size rules). It follows resizing,
 * also while a corner is dragged in edit mode, unlike the widget's stored raster size, which changes on release. */
export function useCardSize<T extends HTMLElement>(ref: RefObject<T | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const card = ref.current?.closest<HTMLElement>(".grid-stack-item-content, .mode-card") ?? ref.current?.parentElement;
    if (!card) return;
    const measure = () => setSize((old) => old.width === card.clientWidth && old.height === card.clientHeight ? old : { width: card.clientWidth, height: card.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

/** A small value kept in this browser only (which note or list is open); never needed for anything important. */
export function useStoredState<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try { const saved = localStorage.getItem(key); return saved === null ? initial : JSON.parse(saved) as T; } catch { return initial; }
  });
  const set = useCallback((next: T) => { setValue(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage unavailable */ } }, [key]);
  return [value, set];
}

/** Renders the caller once a minute: for "vor 5 Min." texts, which until 0.25 followed every 2-second host update and
 * now render only with their own data (that may be loaded every 15 or 30 minutes). */
export function useMinuteTick() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);
}

/** Runs `effect` after `delay` ms without further calls; `flush` runs a pending one at once (blur, closing). */
export function useDebounced<T>(effect: (value: T) => void, delay: number) {
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<{ value: T } | null>(null);
  const latest = useRef(effect);
  latest.current = effect;
  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const next = pending.current;
    pending.current = null;
    if (next) latest.current(next.value);
  }, []);
  const schedule = useCallback((value: T) => {
    pending.current = { value };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, delay);
  }, [delay, flush]);
  useEffect(() => flush, [flush]);
  // Closing EmberDeck right after typing: the waiting value is written before the last save (exitFlush.ts).
  useFlushOnExit(flush);
  return { schedule, flush };
}

/* ---------------- host data on demand ---------------- */
// Drives, wireless batteries, power plans, network values and the regular agent checks ("agents": agent and limits
// widgets, KI-Center) only run in the host while something on screen shows them. "sensors" makes the sensors follow
// every update (otherwise every 15 s for the warnings), "discord" keeps Discord's voice state checked (otherwise only
// its events). Each topic is renewed every 10 s; the host stops by itself 25 s after the last renewal, so a closed or
// reloaded interface never leaves a reader running. While the window is hidden the readers are off and come back at
// once (lease.ts).
// "processes": the top programs, only while a hardware detail view is open (widgets/hardware/). "hdr": HDR of the screens.
// "files": what phones sent (phone/), with small pictures of it.
export type DemandTopic = "storage" | "batteries" | "power" | "network" | "agents" | "sensors" | "discord" | "processes" | "hdr" | "files";
const demandLease = (topic: DemandTopic) =>
  // A failed renewal needs no handling: the next one follows in 10 s and the host logs a failed command itself.
  createLease((enabled) => void call("demand.set", { topic, enabled }).catch(() => undefined), 10_000, 1500, nativeAvailable, pageVisibleNow());
const leases: Record<DemandTopic, Lease> = { storage: demandLease("storage"), batteries: demandLease("batteries"), power: demandLease("power"), network: demandLease("network"), agents: demandLease("agents"), sensors: demandLease("sensors"), discord: demandLease("discord"), processes: demandLease("processes"), hdr: demandLease("hdr"), files: demandLease("files") };
onPageVisibility((visible) => { for (const lease of Object.values(leases)) lease.setVisible(visible); });
let renewingWithSessions = false;
/** On a phone or tablet a new session on the PC (after a drop, a switch between socket and HTTP) knows none of the
 * readers: the ones in use are renewed at once instead of after up to 10 s. Registered with the first use (the page's
 * role is set by then); the panel's link never changes session. */
function renewWithNewSessions() {
  if (renewingWithSessions || hostRole() !== "remote") return;
  renewingWithSessions = true;
  onLinkReady(() => { for (const lease of Object.values(leases)) lease.renewNow(); });
}
/** Keeps the host reading `topic` while the calling component is shown and `active` is true (never for the widget
 * library's small pictures). */
export function useDemand(topic: DemandTopic, active = true) {
  const still = useContext(StillPreviewContext);
  useEffect(() => {
    if (!active || still) return;
    renewWithNewSessions();
    leases[topic].acquire();
    return () => leases[topic].release();
  }, [topic, active, still]);
}
