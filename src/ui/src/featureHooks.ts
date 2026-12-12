// Small hooks the newer widgets share: changing their own configuration from the card, the card's size, a per-PC
// remembered choice (open note, open list) and host data that is only collected while it is shown.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { call, nativeAvailable } from "./bridge";
import { useDeckActions } from "./DeckContext";
import type { Widget } from "./types";

/** Changes this widget's configuration in the profile (wherever it is: any view, any page; also its portrait copy). */
export function useWidgetEdit(widgetId: string) {
  const { update } = useDeckActions();
  return useCallback((change: (config: Widget["config"]) => void) => update((p) => {
    for (const pages of Object.values(p.layouts)) for (const page of pages) for (const w of page.widgets) if (w.id === widgetId) change(w.config);
  }), [update, widgetId]);
}

/** Width and height of an element in CSS pixels (follows resizing). */
export function useElementSize<T extends HTMLElement>(ref: RefObject<T | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setSize((old) => old.width === element.clientWidth && old.height === element.clientHeight ? old : { width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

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
  return { schedule, flush };
}

/* ---------------- host data on demand ---------------- */
// Drives, wireless batteries and power plans are only read by the host while something on screen shows them. Each
// topic is renewed every 10 s; the host stops by itself 25 s after the last renewal, so a closed or reloaded interface
// never leaves a reader running.
export type DemandTopic = "storage" | "batteries" | "power";
const users: Record<DemandTopic, number> = { storage: 0, batteries: 0, power: 0 };
const timers: Partial<Record<DemandTopic, ReturnType<typeof setInterval>>> = {};
const releases: Partial<Record<DemandTopic, ReturnType<typeof setTimeout>>> = {};
const send = (topic: DemandTopic, enabled: boolean) => void call("demand.set", { topic, enabled }).catch(() => undefined);
function acquire(topic: DemandTopic) {
  users[topic]++;
  if (releases[topic] !== undefined) { clearTimeout(releases[topic]); delete releases[topic]; }
  if (timers[topic] !== undefined || !nativeAvailable()) return;
  send(topic, true);
  timers[topic] = setInterval(() => send(topic, true), 10_000);
}
function release(topic: DemandTopic) {
  users[topic] = Math.max(0, users[topic] - 1);
  if (users[topic] > 0 || timers[topic] === undefined) return;
  releases[topic] = setTimeout(() => {
    delete releases[topic];
    if (users[topic] > 0 || timers[topic] === undefined) return;
    clearInterval(timers[topic]); delete timers[topic];
    send(topic, false);
  }, 1500);
}
/** Keeps the host reading `topic` while the calling component is shown and `active` is true. */
export function useDemand(topic: DemandTopic, active = true) {
  useEffect(() => {
    if (!active) return;
    acquire(topic);
    return () => release(topic);
  }, [topic, active]);
}
