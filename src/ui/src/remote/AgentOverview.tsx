// What the agents' card says about an agent on a phone or tablet: who it is and how it is connected, how its approvals
// stand (only the card with the right "KI-Freigaben", DeviceApprovals.tsx), its sessions as numbers and its usage limits
// as bars. The card has no title row, its first line names the agent. It shows as much as it has room for, then as large as
// that allows (fitLevel.ts fitContent, agentOverview.css), so nothing is cut, nothing scrolls and a larger card never shows
// less. A device gets status, counts and limits only, never a session's title, text or folder (RemoteProjection).
import { useRef } from "react";
import { Bot, LoaderCircle } from "lucide-react";
import { limitsFreshness, limitsMissing, limitWindows } from "../agentLimits";
import { useMinuteTick } from "../featureHooks";
import { t } from "../i18n";
import type { AgentState } from "../types";
import { RateLimit } from "../widgets/Agents";
import { agentCounts, type AgentCounts } from "./deviceData";
import { tooNarrow, tooWide, useFitLevel } from "./fitLevel";
import "./agentOverview.css";

export type AgentOnDevice = AgentState & Partial<AgentCounts>;

/** What the card shows, the most complete first: the limits with reset time and forecast; without the forecast; one bar
 * per window, with the sessions in one line where they leave no room for it; the agent and its sessions alone, large or in
 * one line. The agent's name, its connection and the approvals' sentence stay at every level. */
export const overviewLevels = ["full", "reset", "bars", "bars line", "counts", "counts line"] as const;
const noLevels: readonly string[] = [];
/** The levels, "Warten auf dich" whole and then "short", each in the looks that show the same (fitContent). The calmest has
 * the agent's line and the sentence below it on one line each; "apart" the agent's name and its connection each have a line,
 * "broken" a sentence may take two. The arrangement for the card's shape comes first: the limits below the sessions, "beside"
 * them (never the one line that says why there are none), or everything in one "row". */
function overviewLooks(el: HTMLElement) {
  const { clientWidth: width, clientHeight: height } = el, least = { "": 0, " beside": el.querySelector(".limit-block") ? 270 : Infinity, " row": 450 };
  const ways = (width > 4.2 * height ? [" row", " beside", ""] as const : width > 1.6 * height ? [" beside", "", " row"] as const : ["", " beside", " row"] as const)
    .filter((way) => width >= least[way]);
  const words = el.querySelector(".agent-counts [data-short]") ? ["", " short"] : [""];
  return overviewLevels.flatMap((level) => words.map((word) => ["", " apart", " broken"].flatMap((lines) =>
    (level.startsWith("counts") ? [""] : ways).map((way) => level + way + word + lines))));
}
/** Both notes of a limit ("Reset um 17:28", "Reicht bis Reset") on one line, or each on its own ("below") where there is no
 * room for that: in all of the limits alike. Whether everything then has the width it needs. */
export function notesFit(el: HTMLElement): boolean {
  const limits = [...el.querySelectorAll(".limit-block")], wide = () => tooNarrow(el) || limits.some(tooWide);
  delete el.dataset.below;
  if (!wide()) return true;
  el.dataset.below = "";
  return !wide();
}

/** `name`: none below an open request, whose card names the agent itself and picks the level (DeviceApprovals.tsx).
 * `say`: how the approvals stand (`busy`: still loading). `waiting`: with the sessions that wait for an answer (the card
 * that cannot show their requests). */
export function AgentOverview({ provider, name, state, say, busy, waiting }: {
  provider: "codex" | "claude"; name?: string; state: AgentOnDevice; say?: string; busy?: boolean; waiting?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  useMinuteTick();
  const counts = agentCounts(state), missing = limitsMissing(provider, state), fresh = limitsFreshness(provider, state.limitsAt);
  const windows = missing ? [] : limitWindows(provider, state);
  // (The number stands before its word, so one is one: "1 Sitzung", "1 Wartet auf dich".)
  const one = counts.waiting === 1;
  const cells: { value: number; word: string; short?: string; on?: boolean }[] = [
    { value: counts.sessions, word: counts.sessions === 1 ? t("Sitzung") : t("Sitzungen") }, { value: counts.active, word: t("Aktiv"), on: counts.active > 0 },
    ...(waiting ? [{ value: counts.waiting, word: one ? t("Wartet auf dich") : t("Warten auf dich"), short: one ? t("Wartet") : t("Warten"), on: counts.waiting > 0 }] : [])];
  const status = state.status ? t(state.status) : "";
  useFitLevel(box, name ? overviewLooks : noLevels, [name, status, say, ...cells.map((c) => `${c.value} ${c.word}`), missing?.text, fresh.stale && fresh.at,
    ...windows.map((w) => `${w.label} ${w.window?.usedPercent} ${w.window?.resetsAt}`)].join("|"), notesFit);
  return <div ref={box} className="agent-overview" data-cells={cells.length}>
    {name && <div className="agent-top">
      <div className="agent-line"><Bot aria-hidden="true" data-on={counts.active > 0 || undefined} /><strong>{name}</strong>{status && <span title={status}>{status}</span>}</div>
      {say && <p className="agent-say">{busy && <LoaderCircle size={14} className="spin" aria-hidden="true" />}{say}</p>}
    </div>}
    <ul className="agent-counts">
      {cells.map(({ value, word, short, on }, i) => <li key={i}><strong data-on={on || undefined} data-none={value === 0 || undefined}>{value}</strong> <span data-short={short}>{word}</span></li>)}
    </ul>
    {missing ? <p className="agent-windows agent-no-limits">{t("Nutzungslimits")}: {missing.text}</p>
      : <div className={`agent-windows${fresh.stale ? " stale" : ""}`}>
        {windows.map(({ key, window, label }) => <RateLimit key={key} window={window} at={state.limitsAt} label={label} />)}
        {fresh.stale && fresh.at && <small className="limits-age">{t("Stand {time}", { time: fresh.at })}</small>}
      </div>}
  </div>;
}
