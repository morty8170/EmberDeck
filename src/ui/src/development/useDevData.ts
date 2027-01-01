// What the Development page and the agents' cards read besides the state: when the agents worked, the processor's last hour, the
// builds of the person's own GitHub card. Calm on purpose, this page stands beside the work all day: the agents' record is asked for
// when it is shown and when the state says that it changed, the rest once a minute or less, and nothing while the page is hidden.
import { useContext, useEffect, useMemo, useState, type RefObject } from "react";
import type { RunRow } from "../GitHubWidget";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { useElementSize } from "../featureHooks";
import { hostNow } from "../hostClock";
import { msg } from "../i18n";
import { startPolling } from "../polling";
import type { AgentActivity } from "../types";
import { deviceArgs, StillPreviewContext } from "../widgetContext";
import type { HardwareHistory } from "../widgets/hardware/hardwareTypes";
import { turnsOf, type Turn } from "./hour";

const MINUTE = 60_000;

/** A page that stands upright with much height (a tall panel, a tablet): one agent's card would only be stretched there, so the focus timer
 * has a card of its own below it. */
export function useTall(page: RefObject<HTMLElement | null>): boolean {
  const { width, height } = useElementSize(page);
  return height >= 980 && width > 0 && width < .9 * height;
}

/** The time on the PC, renewed twice a minute and when `key` changes: everything that is drawn by it stays still between. */
function useSteadyNow(key: unknown): number {
  const [now, setNow] = useState(hostNow);
  useEffect(() => {
    setNow(hostNow());
    const timer = window.setInterval(() => setNow(hostNow()), 30_000);
    return () => window.clearInterval(timer);
  }, [key]);
  return now;
}

/** One question for all that show it at once (the page and two cards), and for the double effects of a development build. */
let asked: { version: unknown; at: number; answer: Promise<AgentActivity | undefined> } | null = null;
export const forgetActivity = () => { asked = null; };
/** The agents' turns of the last hour; `since`: from when on EmberDeck knows about them, null until the first answer. */
export function useActivity({ active = true, card = null }: { active?: boolean; /** The device's card that asks. */ card?: string | null } = {}): { turns: Turn[]; since: number | null; now: number } {
  // (A picture of the card in the library asks nothing.)
  const { run } = useDeckActions(), version = useSnapshot((s) => s.agentActivity), still = useContext(StillPreviewContext);
  const [activity, setActivity] = useState<AgentActivity | null>(null), [again, setAgain] = useState(0), now = useSteadyNow(activity);
  useEffect(() => {
    if (!active || still) return;
    let live = true, timer = 0;
    if (!asked || asked.version !== version || Date.now() - asked.at > 2_000) asked = { version, at: Date.now(), answer: Promise.resolve(run("agents.activity", deviceArgs(card, {}), { quiet: true })) };
    void asked.answer.then((answer) => {
      if (!live) return;
      if (answer && Array.isArray(answer.spans)) setActivity(answer);
      // Not there yet (a link that just broke, a PC that starts): once more in a while.
      else { asked = null; timer = window.setTimeout(() => setAgain((n) => n + 1), MINUTE); }
    });
    return () => { live = false; window.clearTimeout(timer); };
  }, [active, still, card, run, version, again]);
  return useMemo(() => ({ turns: turnsOf(activity?.spans, now), since: activity ? Date.parse(activity.since) : null, now }), [activity, now]);
}

/** The processor's last hour, once a minute. */
export function useCpuHour(active = true): Pick<HardwareHistory, "from" | "now" | "times"> & { values: (number | null)[] } | null {
  const { run } = useDeckActions(), [hour, setHour] = useState<ReturnType<typeof useCpuHour>>(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const stop = startPolling(() => void run("hardware.history", { group: "cpu", points: 120 }, { quiet: true }).then((answer) => {
      const values = answer?.series?.["cpu.load"]?.values;
      if (live && values) setHour({ from: answer.from, now: answer.now, times: answer.times, values });
    }), MINUTE);
    return () => { live = false; stop(); };
  }, [active, run]);
  return hour;
}
const load = (id: string) => (s: { sensors?: { id: string; value: number | null }[] }) => { const value = s.sensors?.find((sensor) => sensor.id === id)?.value; return value == null ? null : Math.round(value); };
/** Processor and memory now, in whole percent (as often as the host reads them anyway). */
export const useLoads = () => ({ cpu: useSnapshot(load("windows/cpu/load")), ram: useSnapshot(load("windows/ram/load")) });

export interface Builds { repo: string; name: string; runs: RunRow[]; commits: { at: number; text: string }[]; pulls: number | null; /** Why there is nothing to show. */ error: string | null }
/** The builds of the repository on the person's own GitHub card (the first one of the first card), null without such a card. A phone
 * or tablet names a card of its own dashboard, so nothing is read there that the card does not show. */
export function useBuilds(): Builds | null {
  const { run } = useDeckActions(), profile = useProfile();
  const card = useMemo(() => allPages(profile).flatMap((page) => page.widgets).find(({ kind, config }) => kind === "github" && config.githubRepos?.length), [profile]);
  const id = card?.id ?? null, repo = card?.config.githubRepos?.[0] ?? "", refresh = card?.config.githubRefresh ?? 15;
  const [builds, setBuilds] = useState<Builds | null>(null);
  useEffect(() => {
    if (!repo) return;
    let live = true;
    const read = async () => {
      // (The host answers both from what it has for a few minutes: without a token GitHub allows sixty questions an hour.)
      const [about, list] = await Promise.all([run("github.repos", deviceArgs(id, { repos: [repo], refresh }), { quiet: true }), run("github.details", deviceArgs(id, { repo, part: "runs" as const }, ["repo", "part"]), { quiet: true })]);
      if (!live) return;
      const summary = about?.repos.find((one) => one.repo.toLowerCase() === repo.toLowerCase()), runs = list && "items" in list && !list.error ? list.items as RunRow[] : null;
      setBuilds((before) => {
        const known = before?.repo === repo ? before : null;
        return { repo, name: summary?.name ?? known?.name ?? repo, runs: runs ?? known?.runs ?? [], pulls: summary?.ok ? summary.openPulls ?? null : known?.pulls ?? null,
          commits: summary?.ok ? (summary.commits ?? []).flatMap(({ date, message }) => (date ? [{ at: date, text: message ?? "" }] : [])) : known?.commits ?? [],
          error: runs || known?.runs.length ? null : list?.error ?? summary?.error ?? msg("GitHub ist nicht erreichbar.") };
      });
    };
    const stop = startPolling(() => void read(), 5 * MINUTE);
    return () => { live = false; stop(); };
  }, [id, repo, refresh, run]);
  return repo ? builds?.repo === repo ? builds : { repo, name: repo, runs: [], commits: [], pulls: null, error: null } : null;
}
