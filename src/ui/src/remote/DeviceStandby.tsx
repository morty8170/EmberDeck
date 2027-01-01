// Standby on a phone or tablet: the PC's page "Klassisch" (standby/OneThing.tsx) with what this device may know. Each of its
// lines is a card of the fixed page (deviceViewCards.standby in DeviceViews.tsx): the PC answers for that card alone and by the
// device's data areas and rights, and what it does not share is simply not there. Of an agent it says only that it waits; of a
// timer that is on none of its pages when it ends; of a notification its headline, never its text: a new one stands first and
// highlighted for a moment, an urgent alert of the home until it is read or gone (standby/freshNews.ts). The screen saver after
// some minutes is something of its own (Standby.tsx).
import { useEffect, useState } from "react";
import { BellRing, Bot, Music2 } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { hostNow, learnHostTime } from "../hostClock";
import { t } from "../i18n";
import "../locales/en-pccontrol";
import "../locales/en-standby37";
import { startPolling } from "../polling";
import { shallowEqual } from "../snapshotStore";
import { useFresh } from "../standby/freshNews";
import { OledButton } from "../standby/OledButton";
import { OneThing, type AgentWay } from "../standby/OneThing";
import { callNow, callRow, type News } from "../standby/standbyParts";
import type { StandbyNav } from "../standby/standbyNav";
import type { RunningTimer, WaitingAgent } from "../standby/standbyRules";
import { useAgentWaits } from "../standby/useAgentWaits";
import type { AgentState, Widget } from "../types";
import { appointmentsOf, useCalendar } from "../useCalendar";
import { deviceArgs, useRefusal } from "../widgetContext";
import { agentCounts } from "./deviceData";
import { useMayControl } from "./deviceControl";
import { notificationsEvery, useDeviceNotifications } from "./deviceInbox";
import { useDisplays } from "./displays";
import { approvalsGranted } from "./DeviceApprovals";
import { widgetShown } from "./grants";
import { useLinkState } from "./useLink";

/** The PC shares this card with the device: its data areas and rights, and it was not refused. */
function useShared(card: Widget): boolean {
  const link = useLinkState(), refusal = useRefusal(card.id);
  return widgetShown(card, link, refusal).kind === "live";
}

/** The timers that run: every one on the PC with the data area "Meldungen", else those of this device's own pages. */
function useRunning(all: boolean, card: string): RunningTimer[] {
  const { run } = useDeckActions();
  const [timers, setTimers] = useState<RunningTimer[]>([]);
  useEffect(() => {
    let live = true;
    const load = () => void run("timer.read", all ? { ...deviceArgs(card, {}), running: true } : {}, { quiet: true }).then((answer) => {
      if (!live || !answer) return;
      learnHostTime(answer.now);
      const own = Object.entries(answer.timers ?? {}).flatMap(([id, { end }]) => (end !== null ? [{ id, end }] : []));
      setTimers(answer.running ? answer.running.map(({ end }) => ({ id: String(end), end })) : own);
    });
    const stop = startPolling(load, notificationsEvery);
    return () => { live = false; stop(); };
  }, [run, all, card]);
  const now = hostNow();
  return timers.filter(({ end }) => end > now);
}

export function DeviceStandby({ cards, nav }: { cards: Record<"weather" | "calendar" | "notifications" | "oled", Widget>; nav: StandbyNav }) {
  const { run, worked } = useDeckActions(), profile = useProfile(), link = useLinkState();
  const mayControl = useMayControl(), mayAnswer = approvalsGranted(link);
  const weather = useShared(cards.weather), dates = useShared(cards.calendar), notices = useShared(cards.notifications), oled = useShared(cards.oled);
  const calendar = useCalendar(dates, cards.calendar.id), list = useDeviceNotifications(notices, cards.notifications.id), timers = useRunning(notices, cards.notifications.id);
  const waiting = (state: AgentState | undefined) => !!state && agentCounts(state).waiting > 0;
  const claude = useSnapshot((s) => waiting(s.claude)), codex = useSnapshot((s) => waiting(s.codex));
  // Since when is known for the rule of the ten minutes only.
  const waited = useAgentWaits(claude || codex);
  const agents = !waited ? [] : ([["Claude", claude], ["Codex", codex]] as const).filter(([, waits]) => waits).map(([name]): WaitingAgent => ({ name, asked: waited[name].at(-1) }));
  const music = useSnapshot((s) => s.media?.available && s.media.title && s.media.playing ? { title: s.media.title, artist: s.media.artist, cover: s.media.cover, source: s.media.source } : null, shallowEqual);
  const call = useSnapshot(callNow, shallowEqual);
  const answer = () => nav.go("development");
  const way = ({ name: agent }: WaitingAgent): AgentWay => ({ says: t("{agent} wartet auf dich", { agent }), press: answer, ...(mayAnswer ? { label: t("Freigabe ansehen") } : { note: t("Antworte am PC.") }) });
  const center = nav.card(({ kind }) => kind === "notifications");
  const { dnd, popupSeconds } = profile.settings, came = useFresh(list?.map(({ id, time }) => ({ key: id, at: Date.parse(time ?? "") || undefined })), popupSeconds);
  const notes = (list ?? []).filter(({ read, source, priority }) => !read && !(priority === "high" && agents.some(({ name }) => source?.startsWith(name))))
    .map((one): News => ({ key: one.id, icon: one.source === "Codex" || one.source === "Claude Code" ? Bot : BellRing, text: one.title ? t(one.title) : t("Meldung am PC"), at: Date.parse(one.time ?? "") || undefined, press: center,
      fresh: one.source === "Home Assistant" && one.priority === "high" ? "urgent" : came.has(one.id) && !dnd ? "new" : undefined }));
  const news: News[] = [
    ...notes.filter(({ fresh }) => fresh === "urgent"), ...notes.filter(({ fresh }) => fresh !== "urgent"),
    ...(call ? [callRow(call, nav)] : []),
    ...(music ? [{ key: "music", icon: Music2, text: music.title, sub: music.artist, cover: music.cover, press: () => nav.go("media"),
      ...(mayControl ? { play: { playing: true, toggle: () => void run("media.control", { action: "toggle", source: music.source }) } } : {}) }] : []),
  ];
  // The PC decides which monitor it covers; without one there is nothing to offer.
  const [displays, again] = useDisplays(oled, cards.oled.id), active = displays?.oledActive ?? false;
  const toggle = () => void run("oled.toggle", deviceArgs(cards.oled.id, {})).then((on) => {
    if (typeof on !== "boolean") return;
    worked(on ? t("OLED-Schutz am PC eingeschaltet.") : t("OLED-Schutz am PC beendet."));
    again();
  });
  return <OneThing nav={nav} timers={timers} agents={agents} way={way} news={news} weather={weather && profile.settings.weather.enabled}
    events={dates ? appointmentsOf(calendar) : null}
    sure={!calendar.stale && !calendar.failed.length} oled={oled && displays && (active || displays.oledTarget) ? <OledButton active={active} onPress={toggle} /> : undefined} />;
}
