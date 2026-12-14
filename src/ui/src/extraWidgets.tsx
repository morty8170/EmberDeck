import { useEffect, useRef, useState } from "react";
import {
  AppWindow, ArrowDownToLine, ArrowUpToLine, BellOff, Blinds, CalendarDays, Clapperboard, Fan, LayoutGrid, Lightbulb, LoaderCircle, MonitorUp,
  Pause, Play, Plus, RotateCcw, Router, Speaker, Thermometer, ToggleRight, Wifi, WifiOff, Workflow, type LucideIcon,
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
import { loadTimer, saveTimer, subscribeTimers, type TimerState } from "./timerAlarm";
import { fineControls, opensOnTap, type HaControl } from "./haControls";
import { Dialog } from "./dialogs";
import { overflowSplit, useGridCapacity } from "./gridCapacity";
import { useAudioPages } from "./remote/audioPages";
import { remoteHaDomains } from "./remote/haDomains";
import { hostRole } from "./transport";
import { useWidgetArgs } from "./widgetContext";

/* ---------- Audio device switcher ---------- */
export function AudioDevicesWidget(_props: { widget: Widget }) {
  // Microphones only on tall cards; measured on the card (not the stored raster size), so resizing shows the result.
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const card = useCardSize(root);
  // A phone or tablet shows whole entries only, in pages ("+N weitere", remote/audioPages.ts); the panel's list scrolls.
  const device = hostRole() !== "panel";
  const pages = useAudioPages(root, list, device);
  const content = <>
    <AudioDevices flow="Render" />
    {card.height >= 360 && <><h4>{t("Mikrofon")}</h4><AudioDevices flow="Capture" /></>}
  </>;
  if (!device) return <div ref={root} className="audio-devices-widget">{content}</div>;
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
const domainIcons: Record<string, LucideIcon> = { light: Lightbulb, switch: ToggleRight, input_boolean: ToggleRight, fan: Fan, scene: Clapperboard, script: Workflow, cover: Blinds, climate: Thermometer, media_player: Speaker };
/** State line of a tile: covers, thermostats and players say what they do; switches say on or off. */
function controlState(c: HaControl): string {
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
export function HomeControlsWidget({ widget }: { widget: Widget }) {
  const { run } = useDeckActions();
  const snapshot = useSnapshotOf("haControls", "haStatus");
  const [pending, setPending] = useState<Record<string, number>>({});
  const [open, setOpen] = useState<string | null>(null);
  // As many tiles as fit (rows of at least 60 px); the rest behind "+N", which lists every chosen switch.
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);
  const capacity = useGridCapacity(grid, 60);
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
  const { shown, more } = overflowSplit(selected, capacity);
  return <div ref={setGrid} className="home-controls">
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
  return <div className="net-view">
    <div className="net-rates">
      <div className="net-rate down" aria-label={`Download ${rate(net.downBytes, unit)} ${rateUnit}`}>
        <RateGraph values={history.current.down} />
        <span className="net-rate-label"><ArrowDownToLine size={16} />{t("Download")}</span>
        <strong aria-hidden="true">{rate(net.downBytes, unit)}</strong><small aria-hidden="true">{rateUnit}</small>
      </div>
      <div className="net-rate up" aria-label={`Upload ${rate(net.upBytes, unit)} ${rateUnit}`}>
        <RateGraph values={history.current.up} />
        <span className="net-rate-label"><ArrowUpToLine size={16} />{t("Upload")}</span>
        <strong aria-hidden="true">{rate(net.upBytes, unit)}</strong><small aria-hidden="true">{rateUnit}</small>
      </div>
    </div>
    <div className={`net-ping-row ${quality}`}>
      <span className="net-dot" aria-hidden="true" />
      {net.wireless ? <Wifi size={16} /> : <Router size={16} />}
      <span>{t("Ping")}{" "}<strong>{ping == null ? "—" : `${Math.round(ping)} ms`}</strong></span>
      {!!net.lossPercent && <span className="net-loss">{net.lossPercent} {" "}{t("% Verlust")}</span>}
    </div>
  </div>;
}

/* ---------- Timer (countdown with presets) ---------- */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** Shows and sets the timer; the alarm when it runs out comes from useTimerAlarms (timerAlarm.ts), shown or not. */
export function TimerWidget({ widget }: { widget: Widget }) {
  const { update } = useDeckActions();
  const profile = useProfile();
  const [state, setState] = useState<TimerState>(() => loadTimer(widget.id));
  // The alarm resets a timer that ran out: show that at once.
  useEffect(() => subscribeTimers((id) => { if (id === widget.id) setState(loadTimer(id)); }), [widget.id]);
  const [now, setNow] = useState(Date.now());
  const save = (next: TimerState) => { setState(next); saveTimer(widget.id, next); };
  const running = state.end !== null;
  const left = running ? Math.max(0, Math.ceil((state.end! - now) / 1000)) : state.remaining;
  useEffect(() => {
    if (state.end === null) return;
    // Wakes when the shown second changes (until 0.26 four times a second).
    const end = state.end;
    let timer = 0;
    const plan = () => {
      const rest = end - Date.now();
      if (rest > 0) timer = window.setTimeout(() => { setNow(Date.now()); plan(); }, (rest % 1000 || 1000) + 5);
    };
    plan();
    return () => window.clearTimeout(timer);
  }, [state.end]);
  const start = () => {
    const dnd = (widget.config.timerDnd ?? false) && !profile.settings.dnd;
    if (dnd) update((p) => { p.settings.dnd = true; });
    setNow(Date.now());
    save({ ...state, end: Date.now() + left * 1000, dndSet: dnd || state.dndSet });
  };
  const pause = () => save({ ...state, end: null, remaining: left });
  const reset = () => { if (state.dndSet) update((p) => { p.settings.dnd = false; }); save({ ...state, end: null, remaining: state.duration, dndSet: false }); };
  const preset = (minutes: number) => { if (state.dndSet) update((p) => { p.settings.dnd = false; }); save({ duration: minutes * 60, end: null, remaining: minutes * 60, dndSet: false }); };
  const progress = 1 - left / Math.max(1, state.duration);
  return <div className="timer-widget">
    <div className="timer-face" style={{ ["--progress" as string]: `${Math.round(progress * 360)}deg` }}>
      <strong aria-live="off">{clock(left)}</strong>
      <small>{running ? (state.dndSet ? t("Läuft · Nicht stören") : t("Läuft")) : left < state.duration ? t("Pausiert") : t("{value} Minuten", { value: Math.round(state.duration / 60) })}</small>
    </div>
    <div className="timer-actions">
      {running ? <button className="play-button" aria-label={t("Pause")} onClick={pause}><Pause size={26} /></button>
        : <button className="play-button" aria-label={t("Start")} onClick={start}><Play size={26} /></button>}
      <button className="icon-button timer-plus" aria-label={t("Eine Minute mehr")} onClick={() => running ? save({ ...state, end: state.end! + 60_000, duration: state.duration + 60 }) : save({ ...state, remaining: left + 60, duration: state.duration + 60 })}><Plus size={22} /></button>
      <button className="icon-button" aria-label={t("Zurücksetzen")} onClick={reset}><RotateCcw size={22} /></button>
      {state.dndSet && <BellOff size={18} className="timer-dnd" aria-label={t("Nicht stören aktiv")} />}
    </div>
    <div className="timer-presets">{[5, 15, 25, 45].map((m) => <button key={m} className={state.duration === m * 60 && !running ? "active" : ""} onClick={() => preset(m)} disabled={running}>{m} {" "}{t("min")}</button>)}</div>
  </div>;
}

/* ---------- Calendar (Home Assistant) ---------- */
export type CalendarEvent = { calendar: string; title: string; start: string; end: string; allDay: boolean; location?: string };
export type CalendarResult = { events: CalendarEvent[]; failed: string[] };
const dayLabel = (date: Date) => {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(date).setHours(0, 0, 0, 0) - today.getTime()) / 86_400_000);
  return diff === 0 ? t("Heute") : diff === 1 ? t("Morgen") : date.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "short" });
};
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
  return <div className="calendar-widget">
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
export function WindowsWidget() {
  const { run, toast } = useDeckActions();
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
  const other = snapshot.monitors.find((m) => m.deviceName !== snapshot.dashboardDeviceName && m.primary) ?? snapshot.monitors.find((m) => m.deviceName !== snapshot.dashboardDeviceName);
  if (windows === null) return failed
    ? <Empty icon={AppWindow} title={t("Fensterliste nicht verfügbar")} detail={t("Windows hat die offenen Fenster nicht geliefert. Neuer Versuch läuft.")} />
    : <Empty icon={LoaderCircle} title={t("Fenster werden gesucht …")} />;
  if (!windows.length) return <Empty icon={AppWindow} title={failed ? t("Fensterliste nicht verfügbar") : t("Keine offenen Fenster")} />;
  return <div className="windows-widget">
    {windows.map((w) => <div key={w.id} className={`window-tile ${w.minimized ? "minimized" : ""}`}>
      <button className="window-focus" onClick={() => void run("windows.focus", { id: w.id })} aria-label={t("{title} nach vorne holen", { title: w.title })}>
        <span className="window-icon">{w.icon ? <img src={w.icon} alt="" /> : <AppWindow size={22} />}</span>
        <span className="window-text"><strong>{w.title}</strong><small>{w.minimized ? t("{process} · minimiert", { process: w.process }) : w.process}</small></span>
      </button>
      {other && <button className="icon-button window-move" aria-label={other.primary ? t("{title} auf Hauptmonitor maximieren", { title: w.title }) : t("{title} auf anderem Monitor maximieren", { title: w.title })}
        onClick={async () => { if (await run("windows.move", { id: w.id, monitorId: other.id })) toast(other.primary ? t("{process} auf Hauptmonitor verschoben.", { process: w.process }) : t("{process} auf anderen Monitor verschoben.", { process: w.process })); }}><MonitorUp size={20} /></button>}
    </div>)}
    {failed && <small className="widget-stale-note" role="status">{t("Liste nicht aktualisiert")}</small>}
  </div>;
}
