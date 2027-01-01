// The PC's Standby (0.37): what the page "Klassisch" (OneThing.tsx) shows of this PC, and for every other template the same
// notice and the same way back over its page (StandbyFoot). Its four switches (settings.pages) keep their meaning: the seconds
// of the clock, the weather, the appointments, and the status – agents that wait, notifications, music, the call. A banner would lie
// on the clock: what it says elsewhere stands here in the line, highlighted for its time (freshNews.ts), also with the status switched
// off, and so does the alarm of a timer. Who wrote is named, never what: a person's words stay in their own window. Loaded with the
// first Standby, on the PC only (lazyStandby.ts).
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { BellRing, Bot, Music2 } from "lucide-react";
import { wishCenterAt } from "../agents/centerPlace";
import { useClockTick } from "../clock/useClockTick";
import { useDeckActions, useInbox, useProfile, useSnapshot, useSnapshotOf } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { hostNow } from "../hostClock";
import { t } from "../i18n";
import { useKnownTimers } from "../kitchenTimer";
import "../locales/en-standby37";
import { oledTarget } from "../oled";
import { openPhoneSheet } from "../phone/openPhoneSheet";
import { mayPopUp } from "../shell/useHostEvents";
import { noticeIcon } from "../phone/phoneWords";
import type { PhoneNotice } from "../phone/phoneState";
import { shallowEqual } from "../snapshotStore";
import { useTimerAlarm } from "../TimerAlarmBanner";
import type { AgentState } from "../types";
import { appointmentsOf, useCalendar } from "../useCalendar";
import { OledButton } from "./OledButton";
import { clockBoxes, roomFor, useFresh, type Room } from "./freshNews";
import { OneThing, useTouched, type AgentWay } from "./OneThing";
import { agentRow, Announce, BackButton, callNow, callRow, moreSaid, MoreWords, Row, type News } from "./standbyParts";
import type { StandbyNav } from "./standbyNav";
import type { WaitingAgent } from "./standbyRules";
import { useAgentWaits } from "./useAgentWaits";
import "./panelStandby.css";
export { StandbyStage } from "./StandbyStage";

export interface PanelStandbyProps {
  nav: StandbyNav;
  /** Opens a window of the PC ("notifications", "agents", "claude"). */
  onOpen: (panel: string) => void;
  /** Opens the approval dialog of this request. */
  onRequest: (key: string) => void;
  /** "Nicht stören" or a game: a phone's message raises nothing (phone/PhoneDesk.tsx). */
  quiet?: boolean;
}

/** The conversation of this agent that waits. */
const waits = (state: AgentState) => state.sessions.find(({ status }) => status === "waiting")?.id;

/** Claude and Codex while they wait for an answer, the one that waits longest first, and the way to it: the open request, or
 * its conversation in the KI-Center when the question stands there. */
function useWaitingAgents(on: boolean, { onOpen, onRequest }: Pick<PanelStandbyProps, "onOpen" | "onRequest">): [WaitingAgent[], (agent: WaitingAgent) => AgentWay] {
  const { requests } = useInbox();
  const claude = useSnapshot((s) => waits(s.claude)), codex = useSnapshot((s) => waits(s.codex));
  const waited = useAgentWaits(on && !!(claude ?? codex));
  const agents = ([["Claude", "Claude Code", claude], ["Codex", "Codex", codex]] as const).flatMap(([name, agent, session]): WaitingAgent[] => {
    const open = requests.filter((one) => !one.stale && one.agent === agent), [request] = open;
    // Without a request here only the record knows since when; until it answered there is nothing to say yet.
    if (!on || (!request && !(session && waited))) return [];
    const asked = open.map(({ createdAt }) => Date.parse(createdAt)).filter(Number.isFinite), known = [...(session && waited?.[name] || []), ...asked];
    const since = asked.length ? Math.min(...asked) : known[0];
    return [{ name, ...(known.length ? { since, asked: Math.max(...known) } : {}), ...(request ? { request: request.key, asks: !request.choices.includes("accept") } : {}) }];
  }).sort((a, b) => (a.since ?? Infinity) - (b.since ?? Infinity));
  return [agents, ({ name: agent, request, asks }) => request
    ? { says: asks ? t("{agent} wartet auf deine Antwort", { agent }) : t("{agent} wartet auf deine Freigabe", { agent }), label: asks ? t("Frage ansehen") : t("Freigabe ansehen"), press: () => onRequest(request) }
    : { says: t("{agent} wartet auf dich", { agent }), label: t("KI-Center öffnen"), press: () => { wishCenterAt(agent === "Claude" ? { agent: "claude", session: claude } : { agent: "codex", session: codex }); onOpen(agent === "Claude" ? "claude" : "agents"); } }];
}

/** Who wrote on the phone. Only a message, a mail and a missed call carry a person's name in their title. */
function phoneSays({ kind, title, app }: PhoneNotice): string {
  const name = title ?? "";
  return !name ? t("Mitteilung von {name}", { name: app }) : kind === "message" ? t("Nachricht von {name}", { name }) : kind === "mail" ? t("E-Mail von {name}", { name })
    : kind === "missed" ? t("Verpasster Anruf von {name}", { name }) : t("Mitteilung von {name}", { name: app });
}

/** What a banner says elsewhere, the urgent ones first, then the newest; with `on` every unread message behind them, calm. An urgent alert
 * of the home stays highlighted until it is read or gone, a timer's alarm until somebody ends it. */
function useMessages(on: boolean, agents: readonly WaitingAgent[], { onOpen, quiet }: PanelStandbyProps): News[] {
  const { settings } = useProfile(), { notifications } = useInbox(), phone = useSnapshot((s) => s.phone), alarm = useTimerAlarm();
  const [held, setHeld] = useState<string | null>(null);
  const letters = phone?.items?.map((one) => ({ one, key: `p:${one.id}:${one.alert}`, at: Date.parse(one.at), order: one.alert }));
  const notes = notifications.map((one) => ({ one, key: `n:${one.id}`, at: Date.parse(one.time) }));
  const newNotes = useFresh(notes, settings.popupSeconds, held), newLetters = useFresh(phone && (letters ?? []), settings.popupSeconds, held);
  const came = [
    // That an agent waits stands there already, and so does the alarm.
    ...notes.filter(({ one: { read, source, priority } }) => !read && !(priority === "high" && agents.some(({ name }) => source.startsWith(name))) && !(alarm && source === "Timer"))
      .map(({ one, key, at }): News => {
        const pops = mayPopUp(one, settings), fresh = pops && one.source === "Home Assistant" && one.priority === "high" ? "urgent" : pops && newNotes.has(key) ? "new" : undefined;
        return { key, icon: one.source === "Codex" || one.source === "Claude Code" ? Bot : BellRing, text: one.title ? t(one.title) : t("Meldung am PC"), at, press: () => onOpen("notifications"),
          // (Discord's are a person's words.)
          ...(fresh ? { fresh, hold: (on) => setHeld(on ? key : null), ...(one.message && one.source !== "Discord" ? { said: t(one.message) } : {}) } : {}) };
      }),
    ...(letters ?? []).filter(({ one }) => !one.read).map(({ one, key, at }): News => ({ key, icon: noticeIcon(one.kind), text: phoneSays(one), at, press: () => openPhoneSheet(one.id),
      ...(!quiet && newLetters.has(key) ? { fresh: "new", hold: (on) => setHeld(on ? key : null) } : {}) })),
  ].sort((a, b) => rank(a) - rank(b) || (b.at || 0) - (a.at || 0));
  // The same headline once; two new ones that say different things are two.
  const seen = new Set<string>(), twice = ({ text, said, fresh }: News) => { const words = fresh ? `${text}\n${said}` : text, known = seen.has(words); seen.add(words).add(text); return known; };
  return [
    ...(alarm ? [{ key: "alarm", icon: BellRing, text: t("Timer abgelaufen"), fresh: "urgent" as const, act: { label: t("Alarm beenden"), run: alarm } }] : []),
    ...came.filter((one) => (on || one.fresh) && !twice(one)),
  ];
}
const rank = ({ fresh }: News) => (fresh === "urgent" ? 0 : fresh ? 1 : 2);

/** The messages, the call and the music, each once. */
function useNews(on: boolean, agents: readonly WaitingAgent[], props: PanelStandbyProps): News[] {
  const { nav } = props, { run } = useDeckActions(), messages = useMessages(on, agents, props);
  const music = useSnapshot((s) => s.media?.available ? { title: s.media.title, artist: s.media.artist, cover: s.media.cover, source: s.media.source, playing: !!s.media.playing } : null, shallowEqual);
  const call = useSnapshot(callNow, shallowEqual);
  // Stopped from here the music keeps its line, so it can go on from here.
  const [stopped, setStopped] = useState<string>();
  if (!on) return messages;
  return [
    ...messages,
    ...(call ? [callRow(call, nav)] : []),
    ...(music?.title && (music.playing || stopped === music.title) ? [{ key: "music", icon: Music2, text: music.title, sub: music.artist, cover: music.cover, press: () => nav.go("media"),
      play: { playing: music.playing, toggle: () => { setStopped(music.title); void run("media.control", { action: "toggle", source: music.source }); } } }] : []),
  ];
}

/** OLED protection as its tile has it: the monitor and key of the first OLED tile, else the only other monitor. */
function PanelOled() {
  const { run } = useDeckActions(), profile = useProfile();
  const state = useSnapshotOf("dashboardDeviceName", "monitors", "oledActive"), { target, tile } = oledTarget(profile, state);
  if (!state.oledActive && state.monitors.length < 2) return null;
  return <OledButton active={state.oledActive} missing={target ? undefined : t("Ziel wählen")}
    onPress={() => void run("oled.toggle", { id: target?.id, key: tile?.config.hotkey ?? 79, exitOnInput: tile?.config.exitOnInput ?? false })} />;
}

export function PanelStandby(props: PanelStandbyProps) {
  const profile = useProfile(), pages = profile.settings.pages ?? {};
  const status = pages.standbyStatus ?? true, appointments = pages.standbyCalendar ?? true;
  const calendar = useCalendar(appointments);
  const known = useKnownTimers();
  const [agents, way] = useWaitingAgents(status, props), news = useNews(status, agents, props);
  const title = (id: string) => allPages(profile).flatMap((page) => page.widgets).find((widget) => widget.id === id)?.config.title;
  const now = hostNow();
  return <OneThing nav={props.nav} agents={agents} way={way} news={news} weather={(pages.standbyWeather ?? true) && profile.settings.weather.enabled} seconds={pages.standbySeconds}
    timers={Object.entries(known).flatMap(([id, { end }]) => (end !== null && end > now ? [{ id, end, name: title(id) }] : []))}
    events={appointments ? appointmentsOf(calendar) : null}
    sure={!calendar.stale && !calendar.failed.length} oled={<PanelOled />} />;
}

/** The way back stays for so long after a touch. */
const footMs = 6000;
/** Over a template of widgets: what is new and who waits, as on the page "Klassisch", and after a touch the way back and OLED protection.
 * `oled`: the protection is on and no card here ends it, so its button stays. */
export function StandbyFoot({ oled, ...props }: PanelStandbyProps & { oled: boolean }) {
  const [agents, way] = useWaitingAgents(true, props), messages = useMessages(false, agents, props);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    let timer = 0;
    const show = () => { setTouched(true); window.clearTimeout(timer); timer = window.setTimeout(() => setTouched(false), footMs); };
    window.addEventListener("pointerdown", show);
    return () => { window.removeEventListener("pointerdown", show); window.clearTimeout(timer); };
  }, []);
  const hour12 = useProfile().settings.clock24 === false, now = useClockTick("minute", undefined, hostNow).getTime();
  const all = [...messages, ...agents.map((agent) => agentRow(agent, way(agent), now, hour12))];
  // Under a finger the line stays what it is: its tap must reach what it was meant for.
  const [pressed, press] = useTouched(), held = useRef(all);
  useLayoutEffect(() => { if (!pressed) held.current = all; });
  const rows = pressed ? held.current : all, [first] = rows;
  const [frame, room] = useRoom(`${first?.key} ${now}`);
  return <div ref={frame} className="standby-foot standby-tones" data-shown={touched || oled || undefined} data-up={room.up || undefined} style={{ left: room.left, right: room.right }} onPointerDown={press}>
    <div>
      {first && <Row now={now} hour12={hour12} row={first} />}
      {rows.length > 1 && <button type="button" className="ot-more" aria-label={moreSaid(rows.length - 1)} onClick={() => props.onOpen("notifications")}><MoreWords n={rows.length - 1} /></button>}
      <div className="ot-acts"><BackButton nav={props.nav} /><PanelOled /></div>
    </div>
    <Announce rows={messages} />
  </div>;
}

/** Where the line stands so that it lies on no clock of the page, looked at again with `when`, a new size, and once the clocks have
 * loaded their design. */
function useRoom(when: string): [RefObject<HTMLDivElement | null>, Room] {
  const frame = useRef<HTMLDivElement>(null), [room, setRoom] = useState<Room>({ up: false, left: 0, right: 0, fits: true });
  useLayoutEffect(() => {
    const foot = frame.current, page = foot?.offsetParent;
    if (!foot || !page) return;
    const measure = () => {
      const box = page.getBoundingClientRect(), letters = parseFloat(getComputedStyle(foot).fontSize) || 14;
      const among = (bare: boolean) => roomFor(box.width, box.height, Math.max(56, 2.5 * letters + 8), 24 * letters, clockBoxes(page, box, bare)), besideCards = among(false), next = besideCards.fits ? besideCards : among(true);
      setRoom((was) => (was.up === next.up && was.left === next.left && was.right === next.right ? was : next));
    };
    measure();
    const later = window.setTimeout(measure, 1000), observer = new ResizeObserver(measure);
    observer.observe(page);
    return () => { window.clearTimeout(later); observer.disconnect(); };
  }, [when]);
  return [frame, room];
}
