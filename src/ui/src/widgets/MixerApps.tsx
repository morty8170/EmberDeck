// "Apps im Mixer": which programs a mixer card shows. One tile per program: a tap pins one that is not there or hides one that
// is, the next tap goes back to automatic. In a panel beside the card, so one sees it change, and in the card's settings on the
// PC, also for the cards of a phone or tablet. Every tap counts at once.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { AudioLines, Check, EyeOff, Pin, X } from "lucide-react";
import { freeHeight } from "../freeHeight";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { labels, msg, t } from "../i18n";
import { choiceOf, closedApps, inOrder, isShown, programs, stateOf, tap, why, type MixerChoice, type Program, type Why } from "../mixer";
import { isTopOverlay, keepTabInside, leaveLayersEvent, registerOverlay } from "../overlayStack";
import { useRadioGroup } from "../radioGroup";
import { confirmArmMs } from "../twoStep";
import type { Widget, WidgetConfig } from "../types";
import { seatsOf, spokenName } from "./mixerChannels";
import { ProgramSign } from "./ProgramSign";
import "../locales/en-mixer-apps";
import "./mixerApps.css";

const reasons: Record<Why | "closed", string> = labels({ closed: msg("Nicht geöffnet"), kept: msg("Angeheftet"), hidden: msg("Bleibt weg"), muted: msg("Stummgeschaltet"), game: msg("Dein Spiel"), call: msg("Nutzt Mikro"),
  now: msg("Spielt gerade"), recent: msg("Eben gehört"), silent: msg("Kein Ton") });
const modes = ["smart", "all"] as const;

/** A card's config with another choice; what says nothing is left out, as in every config. */
export function withChoice(config: WidgetConfig, { mode, pinned, hidden }: MixerChoice): WidgetConfig {
  const next = { ...config };
  delete next.mixerMode; delete next.mixerPinned; delete next.mixerHidden;
  return { ...next, ...(mode === "all" ? { mixerMode: mode } : {}), ...(pinned?.length ? { mixerPinned: pinned } : {}), ...(hidden?.length ? { mixerHidden: hidden } : {}) };
}

/** The choice, one sentence what it does, the programs and the way back. `card`: the mixer card whose order comes first. */
export function MixerApps({ choice, onChange, card }: { choice: MixerChoice; onChange: (next: MixerChoice) => void; card: string }) {
  const { toast } = useDeckActions(), audio = useSnapshot((s) => s.audio), radios = useRadioGroup(modes, choice.mode ?? "smart");
  const open = useMemo(() => programs(audio?.sessions ?? [], audio?.levels === true), [audio]);
  const latest = useRef(onChange);
  latest.current = onChange;
  // What was listed stays where it is until the list is closed: what is on the card first, in its order, then the rest by name,
  // the chosen ones that are not open last. A program that comes meanwhile is added at the end.
  const known = useRef(new Map<string, Program>());
  if (!known.current.size) {
    const seats = seatsOf(card), on = inOrder(open.filter((p) => isShown(p, choice)), choice), at = (p: Program) => { const i = seats.indexOf(p.key); return i < 0 ? seats.length : i; };
    for (const p of [...on.sort((a, b) => at(a) - at(b)), ...inOrder(open.filter((p) => !isShown(p, choice)), {})]) known.current.set(p.key, p);
  }
  for (const p of [...inOrder(open, {}), ...closedApps(open, choice)]) if (!known.current.has(p.key)) known.current.set(p.key, p);
  const list = [...known.current].map(([key, seen]) => open.find((p) => p.key === key) ?? { ...seen, sessions: [], heard: undefined, mute: false, game: false, mic: false });
  const chosen = list.some((p) => stateOf(p, choice) !== "automatic");
  const reset = () => {
    const before = choice;
    onChange({ mode: choice.mode });
    toast(t("Auswahl zurückgesetzt."), { label: t("Rückgängig"), run: () => latest.current(before) });
  };
  return <div className="mixer-apps">
    <div className="mixer-apps-modes" role="radiogroup" aria-label={t("Auswahl")} onKeyDown={radios.onKeyDown}>
      {modes.map((mode, i) => <button type="button" key={mode} role="radio" aria-checked={(choice.mode ?? "smart") === mode} tabIndex={radios.tabIndex(i)} onClick={() => onChange({ ...choice, mode })}>
        {mode === "smart" ? t("Nur Wichtiges") : t("Alle Apps")}</button>)}
    </div>
    <p>{!list.length ? t("Gerade kann keine App Ton machen.") : choice.mode === "all" ? t("Zeigt jede App, die Ton machen kann.") : t("Zeigt dein Spiel, was du gerade hörst und was du hier anheftest.")}</p>
    {list.length > 0 && <div className="mixer-apps-list">{list.map((p) => {
      const state = stateOf(p, choice), on = isShown(p, choice), name = spokenName(p), reason = reasons[p.sessions.length ? why(p, choice) : "closed"];
      return <button type="button" key={p.key} aria-pressed={on} data-state={state} title={name} onClick={() => onChange(tap(p, choice))}
        aria-label={on ? t("{name}, {why}, im Mixer", { name, why: reason }) : t("{name}, {why}, nicht im Mixer", { name, why: reason })}>
        <ProgramSign program={p} />
        <span><strong>{name}</strong><small>{p.heard === "now" && !p.mute && <AudioLines size={14} aria-hidden="true" />}{reason}</small></span>
        <i aria-hidden="true">{state === "kept" ? <Pin /> : state === "hidden" ? <EyeOff /> : on ? <Check /> : null}</i>
      </button>;
    })}</div>}
    <button type="button" className="mixer-apps-reset" disabled={!chosen} onClick={reset}>{t("Alles wieder automatisch")}</button>
  </div>;
}

/** Room beside the card: the panel's width, the gap to the card and to the window's edge (px). */
const WIDTH = 480, GAP = 12;
/** Beside the card on the side with more room, else over it with the right edges in line; never out of the window. */
export function panelPlace(card: Pick<DOMRect, "left" | "right" | "top">, height: number, view: { width: number; height: number }): { left: number; top: number; width: number } {
  const width = Math.min(WIDTH, view.width - 2 * GAP), right = view.width - card.right, need = width + GAP;
  const left = Math.max(right, card.left) < need ? card.right - width : right >= card.left ? Math.min(card.right + GAP, view.width - need) : Math.max(card.left - GAP - width, GAP);
  const within = (value: number, size: number, room: number) => Math.max(GAP, Math.min(value, room - GAP - size));
  return { left: within(left, width, view.width), top: within(card.top, height, view.height), width };
}

/** The list for the mixer card `id`, beside `anchor` (its card, or the window of the large mixer). */
export function MixerAppsPanel({ id, anchor, onClose }: { id: string; anchor: () => Element | null; onClose: () => void }) {
  const { update } = useDeckActions(), profile = useProfile();
  const widget = useMemo(() => allPages(profile).flatMap((page) => page.widgets).find((w) => w.id === id), [profile, id]);
  const root = useRef<HTMLDivElement>(null), close = useRef(onClose), [opened] = useState(() => performance.now());
  close.current = onClose;
  const [place, setPlace] = useState<CSSProperties>({ visibility: "hidden" });
  const beside = useRef(anchor);
  useLayoutEffect(() => {
    const measure = () => {
      const card = beside.current()?.getBoundingClientRect(), el = root.current;
      if (card && el) setPlace(panelPlace(card, el.offsetHeight, { width: window.innerWidth, height: freeHeight() }));
    };
    measure();
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    if (root.current) observer?.observe(root.current);
    return () => { window.removeEventListener("resize", measure); observer?.disconnect(); };
  }, []);
  useEffect(() => {
    const el = root.current!, from = document.activeElement as HTMLElement | null, unregister = registerOverlay(el);
    el.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (!isTopOverlay(el)) return;
      if (event.key === "Escape") { event.stopImmediatePropagation(); close.current(); }
      if (event.key === "Tab") keepTabInside(el, event);
    };
    const leave = () => close.current();
    document.addEventListener("keydown", key);
    window.addEventListener(leaveLayersEvent, leave);
    return () => { document.removeEventListener("keydown", key); window.removeEventListener(leaveLayersEvent, leave); unregister(); if (from?.isConnected) from.focus({ preventScroll: true }); };
  }, []);
  // The card was removed meanwhile (another window, a profile switched).
  useEffect(() => { if (!widget) close.current(); }, [widget]);
  if (!widget) return null;
  const change = (next: MixerChoice) => update((p) => { for (const page of allPages(p)) for (const w of page.widgets as Widget[]) if (w.id === id) w.config = withChoice(w.config, next); });
  // Nothing gets darker, so the card is seen; a tap beside the panel closes it and does nothing else.
  return createPortal(<div className="mixer-apps-layer" onMouseDown={(event) => { if (event.target === event.currentTarget && performance.now() - opened >= confirmArmMs) onClose(); }}>
    <div ref={root} className="mixer-apps-panel" role="dialog" aria-modal="true" aria-label={t("Apps im Mixer")} tabIndex={-1} style={place}>
      <header><strong>{t("Apps im Mixer")}</strong><button type="button" className="icon-button" aria-label={t("Schließen")} onClick={onClose}><X size={20} /></button></header>
      <MixerApps card={id} choice={choiceOf(widget.config)} onChange={change} />
    </div>
  </div>, document.querySelector(".app") ?? document.body);
}
