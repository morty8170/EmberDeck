import { useCallback, useEffect, useEffectEvent, useRef, useState, type CSSProperties } from "react";
import {
  AppWindow, ArrowDownToLine, ArrowUpToLine, BellOff, Blinds, CalendarDays, Clapperboard, Fan, LayoutGrid, Lightbulb, LoaderCircle, MonitorUp,
  Pause, Play, Plus, RotateCcw, Router, Speaker, Square, Thermometer, Timer, ToggleRight, Wifi, WifiOff, Workflow, type LucideIcon,
} from "lucide-react";
import { useDeckActions, useProfile, useSnapshotOf } from "./DeckContext";
import { AudioDevices, Empty } from "./widgets";
import type { Widget } from "./types";
import { rate, rateUnitLabel } from "./network";
import { locale, t } from "./i18n";
import { openGuidePage } from "./GuidePage";
import { usePingDemand } from "./pingDemand";
import { useCardSize, useDemand } from "./featureHooks";
import { eventTime } from "./calendarTime";
import { startPolling } from "./polling";
import { HaFineControlSheet, useHold } from "./HaFineControl";
import { hostNow, secondsLeft, takeTimers, useKitchenTimer } from "./kitchenTimer";
import "./widgets/pcControl.css";
import { fineControls, opensOnTap, type HaControl } from "./haControls";
import { Dialog } from "./dialogs";
import { overflowSplit, useGridCapacity } from "./gridCapacity";
import { useAudioPages } from "./remote/audioPages";
import { remoteHaDomains } from "./remote/haDomains";
import { hostRole } from "./transport";
import { useWidgetArgs } from "./widgetContext";
import { OWN_MAX_SECONDS, ownWords } from "./ownLength";
import { OwnTimeButton } from "./OwnTimeButton";
import { repeatAlarm } from "./repeatAlarm";
import { useLinkState } from "./remote/useLink";
import { lazyPart } from "./lazyPart";
import { AudioDevicesDirect, audioDevicesNormalSize } from "./widgets/audioDirectParts";
import { useControlStyle } from "./widgets/direct/controlStyle";
import { InfoCover } from "./widgets/InfoCover";
import { infoNormalSize, NetworkSheet } from "./widgets/readOnlyDirectParts";

/* ---------- Audio device switcher ---------- */
export function AudioDevicesWidget(_props: { widget: Widget }) {
  // Microphones only on tall cards; measured on the card (not the stored raster size), so resizing shows the result.
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const card = useCardSize(root);
  // Panel, phone and tablet alike show whole entries only: compact rows first, then pages ("+N weitere",
  // remote/audioPages.ts). The card never scrolls, so no row is cut off at its edge.
  const device = hostRole() !== "panel";
  // A card too small for the list: a tap on a device makes it the default, "+N" opens all of them (AudioDirect.tsx).
  const direct = useControlStyle("audiodevices", root, audioDevicesNormalSize) === "direct";
  const pages = useAudioPages(root, list, !(device && direct));
  const content = <>
    <AudioDevices flow="Render" />
    {card.height >= 360 && <><h4>{t("Mikrofon")}</h4><AudioDevices flow="Capture" /></>}
  </>;
  if (device && direct) return <div ref={root} className="audio-devices-widget audio-direct"><AudioDevicesDirect /></div>;
  return <div ref={root} className="audio-devices-widget" data-paged={pages.paged || undefined}>
    <div ref={list} className="audio-devices-list" style={pages.page ? { height: pages.page.height } : undefined}>{content}</div>
    {pages.paged && <button className="audio-devices-more" onClick={pages.next}
      aria-label={pages.more ? t("Weitere Audiogeräte ({n})", { n: pages.more }) : t("Wieder die ersten Audiogeräte")}>
      {pages.more ? t("+{n} weitere", { n: pages.more }) : t("Zum Anfang")}</button>}
  </div>;
}

/* ---------- Home Assistant switches and scenes ---------- */
/** What a phone or tablet may switch: remoteHaDomains (remote/haDomains.ts, compared with RemoteCommands in the host;
 * scenes and scripts only with the device's grant). */
export const domainIcons: Record<string, LucideIcon> = { light: Lightbulb, switch: ToggleRight, input_boolean: ToggleRight, fan: Fan, scene: Clapperboard, script: Workflow, cover: Blinds, climate: Thermometer, media_player: Speaker };
/** State line of a tile: covers, thermostats and players say what they do; switches say on or off. */
export function controlState(c: HaControl): string {
  if (c.state === "unavailable") return t("Nicht erreichbar");
  if (c.domain === "scene") return t("Starten");
  if (c.domain === "script") return t("Ausführen");
  if (c.domain === "cover") return c.attributes?.current_position !== undefined ? t("{percent} % offen", { percent: c.attributes.current_position }) : c.state === "closed" ? t("Geschlossen") : c.state === "opening" ? t("Öffnet …") : c.state === "closing" ? t("Schließt …") : t("Offen");
  if (c.domain === "climate") return c.attributes?.temperature !== undefined ? t("Ziel {value} °C", { value: c.attributes.temperature.toLocaleString(locale()) }) : c.state === "off" ? t("Aus") : t("An");
  if (c.domain === "media_player") return c.state === "playing" ? t("Spielt") : c.state === "paused" ? t("Pausiert") : c.state === "off" ? t("Aus") : t("Bereit");
  return c.state === "on" ? t("An") : t("Aus");
}
/** One switch tile: a tap switches (or opens the finer controls for covers, thermostats and players), a long press opens
 * the finer controls where Home Assistant reports any. */
function HomeControlTile({ control, pending, onToggle, onOpen }: { control: HaControl; pending: boolean; onToggle: () => void; onOpen: () => void }) {
  const Icon = domainIcons[control.domain] ?? ToggleRight;
  const action = control.domain === "scene" || control.domain === "script";
  const on = control.state === "on" || control.state === "open" || control.state === "playing" || (control.domain === "climate" && control.state !== "off");
  // A phone switches only lights, switches, fans, covers and players (scenes and scripts with the device's grant, the
  // host decides); everything else it shows read-only – the preview too, as it shows the device.
  const readOnly = hostRole() !== "panel" && !remoteHaDomains.has(control.domain);
  const fine = !readOnly && (!!fineControls(control) || opensOnTap(control.domain));
  const hold = useHold(() => { if (fine) onOpen(); });
  return <button className={`home-control ${on ? "on" : ""} ${pending ? "pending" : ""}`} aria-pressed={action || opensOnTap(control.domain) ? undefined : control.state === "on"}
    aria-haspopup={fine ? "dialog" : undefined} aria-description={fine && !opensOnTap(control.domain) ? t("Lange drücken für Feinsteuerung") : undefined}
    disabled={control.state === "unavailable" || readOnly} {...(fine ? hold.handlers : {})}
    onClick={() => { if (hold.fired.current) { hold.fired.current = false; return; } if (opensOnTap(control.domain)) onOpen(); else onToggle(); }}>
    <Icon size={24} />
    <span>{control.name}</span>
    <small>{controlState(control)}</small>
  </button>;
}
/** What the switch tiles need in a card (lane L9h; CSS px at --font-scale 1, the card box with its title): two tiles of
 * 150 px side by side and two rows of 60 px (new-widgets.css). Smaller cards on a phone or tablet get the direct
 * controls (widgets/HomeDirect.tsx, loaded only there). */
export const homeNormalSize = { width: 229, height: 161 } as const;
const HomeDirect = lazyPart(() => import("./widgets/HomeDirect").then((m) => m.HomeDirect), { frame: () => null });
export function HomeControlsWidget({ widget }: { widget: Widget }) {
  const { run } = useDeckActions();
  const snapshot = useSnapshotOf("haControls", "haStatus");
  const [pending, setPending] = useState<Record<string, number>>({});
  const [open, setOpen] = useState<string | null>(null);
  // As many tiles as fit (rows of at least 60 px); the rest behind "+N", which lists every chosen switch.
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);
  const capacity = useGridCapacity(grid, 60);
  // Normal tiles or the direct controls (never measured on the panel, which always keeps the tiles).
  const root = useRef<HTMLDivElement | null>(null);
  const direct = useControlStyle("homecontrols", root, homeNormalSize) === "direct";
  const gridRef = useCallback((el: HTMLDivElement | null) => { root.current = el; setGrid(el); }, []);
  const [all, setAll] = useState(false);
  const selected = widget.config.haEntities ?? [];
  const controls = (snapshot.haControls ?? []).filter((c) => selected.includes(c.id));
  if (snapshot.haStatus !== "Verbunden") return <Empty icon={Lightbulb} title={t("Home Assistant nicht verbunden")} detail={t("Optional. Die Anleitung führt Schritt für Schritt durch die Verbindung.")}
    action={hostRole() === "panel" ? () => openGuidePage("ha") : undefined} />;
  if (!selected.length) return <Empty icon={Lightbulb} title={t("Noch keine Schalter")} detail={t("Im Bearbeiten-Modus über das Zahnrad Lichter, Schalter oder Szenen wählen.")} />;
  const toggle = async (id: string) => {
    setPending((p) => ({ ...p, [id]: Date.now() }));
    const done = () => setPending((p) => { const next = { ...p }; delete next[id]; return next; });
    // Home Assistant answers each command: a refusal shows its reason (toast) and the tile is released at once.
    if (await run("ha.toggle", { entity: id })) window.setTimeout(done, 2500); else done();
  };
  const sheet = open ? controls.find((c) => c.id === open) : undefined;
  const tile = (id: string) => {
    const control = controls.find((c) => c.id === id);
    if (!control) return <div key={id} className="home-control missing"><span>{id}</span><small>{t("Nicht gefunden")}</small></div>;
    return <HomeControlTile key={id} control={control} pending={!!pending[id]} onToggle={() => void toggle(id)} onOpen={() => setOpen(id)} />;
  };
  if (direct) return <div ref={root} className="home-direct"><HomeDirect controls={controls} selected={selected} /></div>;
  const { shown, more } = overflowSplit(selected, capacity);
  return <div ref={gridRef} className="home-controls">
    {shown.map(tile)}
    {more > 0 && <button className="home-control home-more" onClick={() => setAll(true)} aria-haspopup="dialog"
      aria-label={t("Alle {count} Schalter zeigen, {more} weitere", { count: selected.length, more })}>
      <LayoutGrid size={24} /><span>+{more}</span><small>{t("Alle zeigen")}</small>
    </button>}
    {all && <Dialog icon={<Lightbulb size={24} />} title={t("Home-Schalter")} onClose={() => setAll(false)}>
      <div className="home-controls home-controls-all">{selected.map(tile)}</div>
    </Dialog>}
    {sheet && <HaFineControlSheet control={sheet} onClose={() => setOpen(null)} />}
  </div>;
}

/* ---------- Network ---------- */
/** Small area graph of the last values (scaled to its own maximum). */
export function RateGraph({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${40 - (v / max) * 36}`).join(" ");
  return <svg className="net-graph" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
    <polygon points={`0,40 ${points} 100,40`} /><polyline points={points} />
  </svg>;
}
/** Download and upload large with their recent history; ping (and loss, if any) below. */
export function NetworkWidget() {
  const profile = useProfile();
  const snapshot = useSnapshotOf("network");
  const net = snapshot.network;
  usePingDemand();
  useDemand("network");
  // Last 30 readings (one per 2-second update) for the graphs.
  const history = useRef<{ down: number[]; up: number[] }>({ down: [], up: [] });
  const [, redraw] = useState(0);
  // On a phone (or a tablet card too small) download, upload and ping are buttons over the normal look: a tap opens the
  // large history or the connection's details (lane L9i1).
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("network", root, infoNormalSize.network) === "direct";
  const [sheet, setSheet] = useState<"down" | "up" | "ping" | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  // Loaded ahead, so a tap opens the sheet at once.
  useEffect(() => { if (direct) NetworkSheet.preload(); }, [direct]);
  useEffect(() => {
    if (!net?.connected) return;
    const h = history.current;
    h.down = [...h.down, net.downBytes ?? 0].slice(-30);
    h.up = [...h.up, net.upBytes ?? 0].slice(-30);
    redraw((n) => n + 1);
  }, [net?.connected, net?.downBytes, net?.upBytes]);
  if (!net) return <Empty icon={LoaderCircle} title={t("Netzwerk wird gemessen …")} />;
  if (!net.connected) return <Empty icon={WifiOff} title={t("Keine Verbindung")} detail={t("Kein aktiver Netzwerkadapter mit Router.")} />;
  const ping = net.pingInternet;
  const unit = profile.settings.rateUnit ?? "mbit";
  const rateUnit = rateUnitLabel(unit);
  const quality = ping == null ? "bad" : ping > 80 || (net.lossPercent ?? 0) > 5 ? "high" : "good";
  // The chevron in the middle of the right edge, in the room remote.css keeps for it (a rate's label in its top row can
  // reach the edge with large text).
  const cover = (which: "down" | "up" | "ping", what: string, value: string, state?: string) => direct && <InfoCover tile={which} cue="end"
    name={state ? t("{what}: {value}, {state} – Details zeigen", { what, value, state }) : t("{what}: {value} – Details zeigen", { what, value })}
    onOpen={(button) => { opener.current = button; setSheet((open) => open === which ? null : which); }} />;
  // On a device the longer value's characters go to remote.css, which makes value and unit smaller in a narrow card
  // instead of reaching under the chevron (fit fix FF4).
  const chars = Math.max(rate(net.downBytes, unit).length, rate(net.upBytes, unit).length);
  return <div ref={root} className="net-view">
    <div className={direct ? "net-rates direct" : "net-rates"} style={direct ? { "--rate-chars": chars } as CSSProperties : undefined}>
      <div className="net-rate down" aria-label={`Download ${rate(net.downBytes, unit)} ${rateUnit}`}>
        <RateGraph values={history.current.down} />
        <span className="net-rate-label"><ArrowDownToLine size={16} />{t("Download")}</span>
        <strong aria-hidden="true">{rate(net.downBytes, unit)}</strong><small aria-hidden="true">{rateUnit}</small>
        {cover("down", t("Download"), `${rate(net.downBytes, unit)} ${rateUnit}`)}
      </div>
      <div className="net-rate up" aria-label={`Upload ${rate(net.upBytes, unit)} ${rateUnit}`}>
        <RateGraph values={history.current.up} />
        <span className="net-rate-label"><ArrowUpToLine size={16} />{t("Upload")}</span>
        <strong aria-hidden="true">{rate(net.upBytes, unit)}</strong><small aria-hidden="true">{rateUnit}</small>
        {cover("up", t("Upload"), `${rate(net.upBytes, unit)} ${rateUnit}`)}
      </div>
    </div>
    <div className={`net-ping-row ${quality}`} style={direct ? { position: "relative" } : undefined}>
      <span className="net-dot" aria-hidden="true" />
      {net.wireless ? <Wifi size={16} /> : <Router size={16} />}
      <span>{t("Ping")}{" "}<strong>{ping == null ? "—" : `${Math.round(ping)} ms`}</strong></span>
      {!!net.lossPercent && <span className="net-loss">{net.lossPercent} {" "}{t("% Verlust")}</span>}
      {/* The dot's colour in words for the button's name: a slow or lossy line is a warning, no answer is missing. */}
      {cover("ping", t("Ping"), ping == null ? t("Nicht verfügbar") : `${Math.round(ping)} ms`, quality === "high" ? t("Warnung") : undefined)}
    </div>
    {direct && sheet && <NetworkSheet which={sheet} net={net} history={history.current} unit={unit} returnFocus={opener} onClose={() => setSheet(null)} />}
  </div>;
}

/* ---------- Kitchen timer (countdown with presets) ---------- */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** How often a phone, a tablet or the preview reads the timers while one is shown (the panel gets every change). */
const DEVICE_TIMER_READ_MS = 3000;
/** A device's alarm stays this long unless touched. */
const RINGING_MS = 60_000;
/** The whole card the timer's normal controls need on a device (ring, start, +1, reset), CSS px at text size 1; a
 * smaller card (and a phone by default) shows the ring as a dial instead (lane L9t, widgets/direct/README.md). */
export const timerNormalSize = { width: 289, height: 433 } as const;
/** The dial (widgets/TimerDirect.tsx): loaded only on a device that uses it, never on the panel. */
/** The picker for an own length (OwnDuration.tsx): loaded when first opened. */
const OwnDuration = lazyPart(() => import("./OwnDuration").then((m) => m.OwnDuration));
const TimerDial = lazyPart(() => import("./widgets/TimerDirect").then((m) => m.TimerDial), { frame: () => null });
/**
 * Shows and sets the kitchen timer the host keeps (TimerService, kitchenTimer.ts): the same timer on the panel and on
 * every phone or tablet, running on while a page reloads. It rings on the PC (the host's notice "Timer abgelaufen", as
 * before); a phone or tablet that shows it rings as well – the timer's ring pulses, a message says so and, where the
 * browser allows it after a touch, a short tone plays (never only a tone: Safari may refuse it). A device names the widget
 * only; the PC takes the timer and its "Nicht stören" from its own profile (RemoteCommands.PcControl.cs).
 */
export function TimerWidget({ widget }: { widget: Widget }) {
  const { run, toast } = useDeckActions();
  const args = useWidgetArgs();
  const profile = useProfile();
  const [role] = useState(hostRole);
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("timer", root, timerNormalSize) === "direct";
  const state = useKitchenTimer(widget.id);
  const [now, setNow] = useState(hostNow);
  const running = state.end !== null;
  const left = secondsLeft(state, now);
  /** When this widget first heard from the PC, on the PC's clock (the device's own may be off): a ring before that is
   * old news. Null until the first answer. */
  const shownSince = useRef<number | null>(null);
  // A phone, a tablet and the preview read the timers of their dashboard while one is shown.
  useEffect(() => {
    if (role === "panel") return;
    let live = true;
    const load = () => void Promise.resolve(run("timer.read", {}, { quiet: true })).then((answer) => {
      if (!live || !answer) return;
      const pcNow = (answer as { now?: unknown }).now;
      shownSince.current ??= typeof pcNow === "number" && Number.isFinite(pcNow) ? pcNow : hostNow();
      takeTimers(answer, true);
    });
    const stop = startPolling(load, DEVICE_TIMER_READ_MS);
    return () => { live = false; stop(); };
  }, [role, run]);
  useEffect(() => {
    // Wakes when the shown second changes (until 0.26 four times a second).
    setNow(hostNow());
    if (state.end === null) return;
    const end = state.end;
    let timer = 0;
    const plan = () => {
      const rest = end - hostNow();
      if (rest > 0) timer = window.setTimeout(() => { setNow(hostNow()); plan(); }, (rest % 1000 || 1000) + 5);
    };
    plan();
    return () => window.clearTimeout(timer);
  }, [state.end]);
  // ---- the device's own alarm (a real phone or tablet only; the PC and the preview do not ring here) ----
  const [ringing, setRinging] = useState(false);
  const rung = useRef<number | null>(null);
  // The tone (alarmSound.ts) loads on a device only, ahead of the first touch: Safari prepares sound only in that touch.
  const sound = useRef<typeof import("./alarmSound") | null>(null);
  useEffect(() => {
    // Without it the alarm stays visual.
    if (role === "remote") void import("./alarmSound").then((m) => { sound.current = m; }, () => undefined);
  }, [role]);
  const ring = useEffectEvent((at: number) => {
    if (role !== "remote" || (rung.current !== null && Math.abs(at - rung.current) < 5000)) return;
    rung.current = at;
    setRinging(true);
    toast(t("Timer abgelaufen"));
    sound.current?.soundAlarm();
  });
  useEffect(() => { if (running && left === 0 && state.end !== null) ring(state.end); }, [running, left, state.end]);
  // It rang on the PC while this page showed it (the next read brings it): once, also when the countdown here missed it.
  useEffect(() => {
    const since = shownSince.current;
    if (state.rang && since !== null && state.rang >= since - 2000) ring(state.rang);
  }, [state.rang]);
  useEffect(() => {
    if (!ringing) return;
    const timer = window.setTimeout(() => setRinging(false), RINGING_MS);
    return () => window.clearTimeout(timer);
  }, [ringing]);
  // ---- the repeating alarm ("Alarm wiederholen, bis ich ihn beende"): the host says since when it rings (state.ringing) ----
  // The PC's sound is the host's; a phone or tablet repeats its tone until the alarm is ended (here or anywhere) or 30
  // minutes have passed. `silenced`: the alarm this widget ended itself (a device without the right to end it for the others).
  const link = useLinkState();
  const [silenced, setSilenced] = useState<number | null>(null);
  const alarmSince = state.ringing ?? null;
  const repeating = alarmSince !== null && silenced !== alarmSince;
  useEffect(() => {
    if (role !== "remote" || !repeating || alarmSince === null) return;
    return repeatAlarm(() => { sound.current?.soundAlarm(); }, alarmSince, hostNow);
  }, [role, repeating, alarmSince]);
  /** Whether this widget may tell the host to end the alarm: the panel always, a device with „Bedienen“ and „PC-Steuerung“;
   * the device centre's preview shows the device and never sends. */
  const mayEnd = role === "panel" || (role === "remote" && (link?.tier === "control" || link?.tier === "launch") && link.pcControl === true);
  const take = (answer: unknown) => { if (answer) { takeTimers(answer); setNow(hostNow()); } };
  /** A touch on the timer: it ends a device's alarm and lets a tone play later (browsers allow sound after a touch). */
  const touch = () => { setRinging(false); if (role === "remote") sound.current?.prepareAlarmSound(); };
  const send = (answer: Promise<unknown> | unknown) => void Promise.resolve(answer).then(take);
  /** "Alarm beenden": ends the repeating alarm here at once and, where allowed, everywhere (the PC's sound, other devices). */
  const stopAlarm = () => {
    touch();
    if (alarmSince === null) return;
    setSilenced(alarmSince);
    if (mayEnd) send(run("timer.dismiss", args({ id: widget.id })));
  };
  // The picker for an own length ("Eigene Zeit"): it sets the length in seconds and starts the timer.
  const [own, setOwn] = useState(false);
  const startOwn = async (seconds: number) => {
    setOwn(false); touch();
    if (role === "preview") return; // the device centre's preview shows the picker and never sends
    const set = await run("timer.set", args({ id: widget.id, seconds }, ["seconds"]));
    if (!set) return;
    take(set);
    send(run("timer.start", args({ id: widget.id, dnd: widget.config.timerDnd ?? false, dndOn: profile.settings.dnd })));
  };
  const picker = own && <OwnDuration title={t("Eigene Zeit")} subtitle={t("Stelle eine beliebige Dauer ein, bis auf die Sekunde.")} max={OWN_MAX_SECONDS}
    initial={state.duration} recent={state.recent ?? []} startLabel={t("Starten")} onStart={(seconds) => void startOwn(seconds)} onClose={() => setOwn(false)} />;
  // The panel says its live "Nicht stören" (as before 0.31: a switch not saved yet counts); a device names the widget only.
  const start = () => { touch(); send(run("timer.start", args({ id: widget.id, dnd: widget.config.timerDnd ?? false, dndOn: profile.settings.dnd }))); };
  const pause = () => { touch(); send(run("timer.pause", args({ id: widget.id }))); };
  const more = () => { touch(); send(run("timer.extend", args({ id: widget.id, minutes: 1 }, ["minutes"]))); };
  const reset = () => { touch(); send(run("timer.reset", args({ id: widget.id }))); };
  const preset = (minutes: number) => { touch(); send(run("timer.set", args({ id: widget.id, minutes }, ["minutes"]))); };
  const progress = 1 - left / Math.max(1, state.duration);
  const alarm = ringing || repeating;
  // An own length with seconds says so ("1 Min 30 s"), a whole number of minutes as it always did.
  const lengthText = state.duration % 60 === 0 ? t("{value} Minuten", { value: state.duration / 60 }) : ownWords(state.duration);
  // Inside the ring only a short word fits at every size; the action ("Alarm beenden") is its own button.
  const status = repeating || ringing ? t("Abgelaufen") : running ? (state.dndSet ? t("Läuft · Nicht stören") : t("Läuft")) : left < state.duration ? t("Pausiert") : lengthText;
  // The dial: its minutes; up to two hours, or one hour more than the timer's own length when the PC set more (the host
  // allows a day), so its value is always in range and never jumps. Idle it shows the set minutes (one turn an hour, as
  // the sleep timer), started or paused the time left.
  const minutes = Math.max(1, Math.round(state.duration / 60));
  const dialMax = minutes > 120 ? Math.min(24 * 60, minutes + 60) : 120;
  const idle = !running && left >= state.duration;
  // A repeating alarm is ended with its own button (a tap anywhere would also press what lies under the finger); the older
  // single ring still ends with any touch.
  const single = ringing && !repeating;
  if (direct) return <div ref={root} className="timer-direct" data-ringing={alarm || undefined} onPointerDown={single ? () => setRinging(false) : undefined}>
    <TimerDial time={clock(left)} status={status} fill={idle ? minutes / 60 : left / Math.max(1, state.duration)} minutes={minutes} min={1} max={dialMax}
      dialLabel={t("Timer-Minuten")} running={running} toggleLabel={repeating ? t("Alarm beenden") : running ? t("Pause") : t("Start")} pauseIcon={running} resetLabel={t("Zurücksetzen")}
      ringing={alarm} need="pcControl" method="timer.start" onMinutes={preset} onToggle={repeating ? stopAlarm : running ? pause : start} onReset={reset}
      ownLabel={t("Eigene Zeit")} onOwn={() => setOwn(true)} />
    {picker}
  </div>;
  return <div ref={root} className="timer-widget" data-ringing={alarm || undefined} data-repeating={repeating || undefined} onPointerDown={single ? () => setRinging(false) : undefined}>
    <div className="timer-face" style={{ ["--progress" as string]: `${Math.round(progress * 360)}deg` }}>
      <strong aria-live="off" data-long={clock(left).length > 5 || undefined}>{clock(left)}</strong>
      <small role={alarm ? "alert" : undefined}>{status}</small>
    </div>
    <div className="timer-actions">
      {repeating ? <button className="play-button timer-stop" aria-label={t("Alarm beenden")} onClick={stopAlarm}><Square size={24} /></button>
        : running ? <button className="play-button" aria-label={t("Pause")} onClick={pause}><Pause size={26} /></button>
          : <button className="play-button" aria-label={t("Start")} onClick={start}><Play size={26} /></button>}
      <button className="icon-button timer-plus" aria-label={t("Eine Minute mehr")} onClick={more}><Plus size={22} /></button>
      <button className="icon-button" aria-label={t("Zurücksetzen")} onClick={reset}><RotateCcw size={22} /></button>
      <button className="icon-button timer-own-icon" aria-label={t("Eigene Zeit")} aria-haspopup="dialog" disabled={running} onClick={() => setOwn(true)}><Timer size={22} /></button>
      {state.dndSet && <BellOff size={18} className="timer-dnd" aria-label={t("Nicht stören aktiv")} />}
    </div>
    {/* While the alarm repeats, the presets make room for the one thing to do: a large "Alarm beenden". */}
    {repeating ? <div className="timer-presets timer-ringing-action">
      <button type="button" className="timer-end" onClick={stopAlarm}><BellOff size={22} aria-hidden="true" />{t("Alarm beenden")}</button></div>
      : <div className="timer-presets">{[5, 15, 25, 45].map((m) => <button key={m} className={state.duration === m * 60 && !running ? "active" : ""} onClick={() => preset(m)} disabled={running}>{m} {" "}{t("min")}</button>)}
        <OwnTimeButton disabled={running} onOpen={() => setOwn(true)} /></div>}
    {picker}
  </div>;
}

/* ---------- Calendar (Home Assistant) ---------- */
export type CalendarEvent = { calendar: string; title: string; start: string; end: string; allDay: boolean; location?: string };
export type CalendarResult = { events: CalendarEvent[]; failed: string[] };
export const dayLabel = (date: Date) => {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(date).setHours(0, 0, 0, 0) - today.getTime()) / 86_400_000);
  return diff === 0 ? t("Heute") : diff === 1 ? t("Morgen") : date.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "short" });
};
/** What the calendar's normal list needs in a card on a device (CSS px at text size 1, widgets/direct/README.md): the
 * next appointment and a few entries. A first value, to be measured with the phone fit bench. */
export const calendarNormalSize = { width: 112, height: 384 } as const;
/** The direct controls of the calendar and the window switcher on a phone or tablet (widgets/listDirect.tsx, lane L9l):
 * loaded only where a card uses them, never on the panel. */
const CalendarDirect = lazyPart(() => import("./widgets/listDirect").then((m) => m.CalendarDirect));
const WindowsDirect = lazyPart(() => import("./widgets/listDirect").then((m) => m.WindowsDirect));
export function CalendarWidget() {
  const { run } = useDeckActions();
  // On a phone the host fixes the days itself and only for a calendar on the device's dashboard.
  const deviceArgs = useWidgetArgs();
  const snapshot = useSnapshotOf("haControls", "haStatus");
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  // A refresh that failed keeps the last list (or, before any list, says the dates could not be fetched): a failure
  // must never read as "Keine Termine". `loadedAt` is when the shown list came through.
  const [stale, setStale] = useState(false);
  const [loadedAt, setLoadedAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const connected = snapshot.haStatus === "Verbunden";
  const calendars = (snapshot.haControls ?? []).filter((c) => c.domain === "calendar").length;
  useEffect(() => {
    if (!connected) return;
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
    const stop = startPolling(() => { load(); setNow(Date.now()); }, 300_000);
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => { live = false; stop(); clearInterval(tick); };
  }, [connected, calendars, run, deviceArgs]);
  // On a phone or tablet whose card is too small for the list: every appointment a button with its details (lane L9l).
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("calendar", root, calendarNormalSize) === "direct";
  if (!connected) return <Empty icon={CalendarDays} title={t("Home Assistant nicht verbunden")} detail={t("Termine kommen aus den Kalendern in Home Assistant.")}
    action={hostRole() === "panel" ? () => openGuidePage("ha") : undefined} />;
  if (!calendars) return <Empty icon={CalendarDays} title={t("Kein Kalender in Home Assistant")} detail={t("Einen Kalender (z. B. Google, CalDAV) in Home Assistant hinzufügen.")} />;
  const notLoaded = failed.length ? t("Nicht geladen: {names}", { names: failed.join(", ") }) : "";
  if (events === null) return stale
    ? <Empty icon={CalendarDays} title={t("Termine nicht abrufbar")} detail={notLoaded || t("Home Assistant hat keine Termine geliefert. Neuer Versuch in 5 Minuten.")} />
    : <Empty icon={LoaderCircle} title={t("Termine werden geladen …")} />;
  const staleNote = stale ? t("Stand {time} · nicht aktualisiert", { time: new Date(loadedAt).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) }) : "";
  const note = [staleNote, notLoaded].filter(Boolean).join(" · ");
  const missing = note && <small className="calendar-failed" role="status">{note}</small>;
  const upcoming = events.filter((e) => eventTime(e.end, e.allDay) > now);
  if (!upcoming.length) return <Empty icon={CalendarDays} title={t("Keine Termine")} detail={note || t("In den nächsten 7 Tagen steht nichts an.")} />;
  const next = upcoming.find((e) => !e.allDay);
  const minutes = next ? Math.round((eventTime(next.start, false) - now) / 60_000) : null;
  const groups = new Map<string, CalendarEvent[]>();
  for (const e of upcoming.slice(0, 12)) { const key = dayLabel(new Date(eventTime(e.start, e.allDay))); groups.set(key, [...(groups.get(key) ?? []), e]); }
  if (direct) return <div ref={root} className="direct-list-card"><CalendarDirect events={upcoming} />{missing}</div>;
  return <div ref={root} className="calendar-widget">
    {next && minutes !== null && <div className={`calendar-next ${minutes <= 15 ? "soon" : ""}`}>
      <small>{minutes <= 0 ? t("Läuft gerade") : minutes < 60 ? t("In {minutes} Min.", { minutes }) : minutes < 1440 ? t("In {hours} Std. {minutes} Min.", { hours: Math.floor(minutes / 60), minutes: minutes % 60 }) : dayLabel(new Date(eventTime(next.start, false)))}</small>
      <strong>{next.title || t("Termin")}</strong>
    </div>}
    <div className="calendar-list">
      {[...groups].map(([day, list]) => <section key={day}><h4>{day}</h4>
        {list.map((e, i) => <div key={i} className="calendar-item">
          <span className="calendar-time">{e.allDay ? t("Ganztägig") : new Date(eventTime(e.start, false)).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}</span>
          <span className="calendar-title"><strong>{e.title || t("Termin")}</strong><small>{[e.location, e.calendar].filter(Boolean).join(" · ")}</small></span>
        </div>)}
      </section>)}
    </div>
    {missing}
  </div>;
}

/* ---------- Window switcher ---------- */
export type WindowEntry = { id: string; title: string; process: string; minimized: boolean; icon?: string | null };
/** What the window switcher's normal list needs in a card on a device (CSS px at text size 1): about three windows. A
 * first value, to be measured with the phone fit bench. */
export const windowsNormalSize = { width: 74, height: 157 } as const;
/** The open windows of the PC; a touch brings one to the front. On a phone or tablet (right "PC-Steuerung", data area
 * "Fenster") the windows come as handles of its session and the PC shows who brought one forward; moving a window to
 * another monitor stays on the PC. */
export function WindowsWidget() {
  const { run, toast } = useDeckActions();
  const args = useWidgetArgs();
  const [panel] = useState(() => hostRole() === "panel");
  const snapshot = useSnapshotOf("dashboardDeviceName", "monitors");
  const [windows, setWindows] = useState<WindowEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    // Every 4 seconds, quiet: a failure keeps the last list instead of a message every 4 seconds, and never reads as
    // "Keine offenen Fenster".
    const load = () => void run("windows.list", {}, { quiet: true }).then((list) => {
      if (!live) return;
      setFailed(!Array.isArray(list));
      if (Array.isArray(list)) setWindows(list);
    });
    const stop = startPolling(load, 4000);
    return () => { live = false; stop(); };
  }, [run]);
  const monitors = panel ? snapshot.monitors ?? [] : [];
  const other = monitors.find((m) => m.deviceName !== snapshot.dashboardDeviceName && m.primary) ?? monitors.find((m) => m.deviceName !== snapshot.dashboardDeviceName);
  // True when the PC brought it forward (the direct controls' "+N" sheet closes only then).
  const focus = (w: WindowEntry) => Promise.resolve(run("windows.focus", args({ id: w.id }, ["id"]))).then((done) => {
    if (done === true && !panel) toast(t("„{title}“ am PC nach vorne geholt.", { title: w.title }));
    return done === true;
  });
  // A phone or tablet shows the windows that fit and the rest behind "+N" (its cards never scroll inside); the panel's
  // list scrolls as before.
  const [list, setList] = useState<HTMLDivElement | null>(null);
  const capacity = useGridCapacity(panel ? null : list, 58);
  const [all, setAll] = useState(false);
  // On a phone or tablet whose card is too small for the list: tap a window = to the front, the rest behind "+N" with a
  // sheet (lane L9l).
  const direct = useControlStyle("windows", { current: list }, windowsNormalSize) === "direct";
  if (windows === null) return failed
    ? <Empty icon={AppWindow} title={t("Fensterliste nicht verfügbar")} detail={t("Windows hat die offenen Fenster nicht geliefert. Neuer Versuch läuft.")} />
    : <Empty icon={LoaderCircle} title={t("Fenster werden gesucht …")} />;
  if (!windows.length) return <Empty icon={AppWindow} title={failed ? t("Fensterliste nicht verfügbar") : t("Keine offenen Fenster")} />;
  if (direct) return <div ref={setList} className="direct-list-card"><WindowsDirect windows={windows} focus={focus} />
    {failed && <small className="widget-stale-note" role="status">{t("Liste nicht aktualisiert")}</small>}</div>;
  const tile =(w: WindowEntry) => <div key={w.id} className={`window-tile ${w.minimized ? "minimized" : ""}`}>
    <button className="window-focus" onClick={() => { setAll(false); focus(w); }} aria-label={t("{title} nach vorne holen", { title: w.title })}>
      <span className="window-icon">{w.icon ? <img src={w.icon} alt="" /> : <AppWindow size={22} />}</span>
      <span className="window-text"><strong>{w.title}</strong><small>{w.minimized ? t("{process} · minimiert", { process: w.process }) : w.process}</small></span>
    </button>
    {panel && other && <button className="icon-button window-move" aria-label={other.primary ? t("{title} auf Hauptmonitor maximieren", { title: w.title }) : t("{title} auf anderem Monitor maximieren", { title: w.title })}
      onClick={async () => { if (await run("windows.move", { id: w.id, monitorId: other.id })) toast(other.primary ? t("{process} auf Hauptmonitor verschoben.", { process: w.process }) : t("{process} auf anderen Monitor verschoben.", { process: w.process })); }}><MonitorUp size={20} /></button>}
  </div>;
  const { shown, more } = panel ? { shown: windows, more: 0 } : overflowSplit(windows, capacity);
  return <div ref={setList} className="windows-widget" data-paged={more > 0 || undefined}>
    {shown.map(tile)}
    {more > 0 && <div className="window-tile"><button className="window-focus window-more" onClick={() => setAll(true)} aria-haspopup="dialog"
      aria-label={t("Alle {count} Fenster zeigen, {more} weitere", { count: windows.length, more })}>
      <span className="window-icon"><LayoutGrid size={22} /></span><span className="window-text"><strong>{t("+{n} weitere", { n: more })}</strong></span>
    </button></div>}
    {failed && <small className="widget-stale-note" role="status">{t("Liste nicht aktualisiert")}</small>}
    {all && <Dialog icon={<AppWindow size={24} />} title={t("Fenster")} onClose={() => setAll(false)}>
      <div className="windows-widget windows-all">{windows.map(tile)}</div>
    </Dialog>}
  </div>;
}
