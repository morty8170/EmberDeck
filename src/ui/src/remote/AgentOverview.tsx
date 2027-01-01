import "../locales/en-development";
// What the agents' card says about an agent on a phone or tablet, in the language of the PC's card and the view "Development": who it
// is, whether it works, waits or rests and since when, and its usage limits as bars; large where the card is. The card has no title
// row, its first line names the agent. It shows as much as it has room for, then as large as that allows (fitLevel.ts fitContent,
// agentOverview.css), so nothing is cut, nothing scrolls and a larger card never shows less. A device gets status, counts, times and
// limits only, never a session's title, text or folder (RemoteProjection); how many sessions there are stands in the details.
import { useMemo, useRef } from "react";
import { LoaderCircle } from "lucide-react";
import { limitsFreshness, limitsMissing, limitWindows } from "../agentLimits";
import { agentMark, agentSetup } from "../agentStatus";
import { StateMark } from "../agents/AgentState";
import { agentIcon } from "../development/icons";
import { nowOnDevice, shortName } from "../development/now";
import { useActivity } from "../development/useDevData";
import { lastWordsOf, restWords, sinceShort, sinceWords, unseenWords } from "../development/words";
import { useHour12 } from "../clock/useHour12";
import { useMinuteTick } from "../featureHooks";
import { t } from "../i18n";
import type { AgentState } from "../types";
import { DeviceEmpty } from "../widgets/direct/DeviceEmpty";
import { RateLimit } from "../widgets/RateLimit";
import { agentCounts, type AgentCounts } from "./deviceData";
import { tooNarrow, tooWide, useFitLevel } from "./fitLevel";
import "./agentOverview.css";

export type AgentOnDevice = AgentState & Partial<AgentCounts>;

/** Nobody can use it now, and nothing is known of it but that: no limits, nothing that runs or waits. */
export function agentUnset(provider: "codex" | "claude", state: AgentOnDevice): boolean {
  const { active, waiting } = agentCounts(state);
  return agentSetup(state) !== "ready" && !active && !waiting && !!limitsMissing(provider, state);
}
/** The card of such an agent: its sign, how it stands, what it is and that the way there is on the PC. As every card of a device with
 * nothing to show (DeviceEmpty.tsx), so it is never an empty box at any size. */
export function AgentUnset({ provider, state }: { provider: "codex" | "claude"; state: AgentOnDevice }) {
  const setup = agentSetup(state);
  const detail = setup === "missing" ? (provider === "codex" ? t("Ein Programmierhelfer von OpenAI. Einrichten kannst du ihn am PC.") : t("Ein Programmierhelfer von Anthropic. Einrichten kannst du ihn am PC."))
    : setup === "signedOut" || setup === "otherAccount" ? t("Anmelden kannst du dich am PC.") : setup === "installing" || setup === "signingIn" ? t("Das läuft gerade am PC.")
    : setup === "checking" ? undefined : t("Was los ist, steht am PC im KI-Center.");
  return <DeviceEmpty icon={agentIcon[provider]} title={`${shortName[provider]}: ${agentMark(state).word}`} detail={detail} />;
}

/** What the card shows, the most complete first: everything, with the present once more in large letters; without those; the limits
 * without a warning; their bars alone; the agent alone. Its name, how it is doing and the approvals' sentence stay at every level. */
export const overviewLevels = ["large", "full", "reset", "bars", "name"] as const;
const noLevels: readonly string[] = [];
/** The levels, each in the looks that show the same (fitContent): the limits below the agent or "beside" it (never the one line that says
 * why there are none), whichever suits the card's shape first; the agent's sign in a "tile" beside two lines on a card with room for
 * it, else all in one line, and "broken" a sentence may take two. */
export function overviewLooks(el: HTMLElement) {
  const { clientWidth: width, clientHeight: height } = el, beside = width >= 270 && !!el.querySelector(".limit-block");
  const ways = !beside ? [""] : width > 1.6 * height ? [" beside", ""] : ["", " beside"], heads = height >= 125 && width >= 190 ? [" tile", ""] : ["", " tile"];
  const large = height >= 210 && width >= 190, looks = overviewLevels.filter((level) => level !== "large" || large)
    .map((level) => [...heads, " broken"].flatMap((lines) => (level === "name" ? [""] : ways).map((way) => level + way + lines)));
  // Below the present in large letters, first of all: the sentence about what is not known here.
  return large && el.querySelector(".agent-told") ? [looks[0].map((look) => `${look} told`), ...looks] : looks;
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

/** `alone`: only the limits, below an open request, whose card names the agent itself and picks the level (DeviceApprovals.tsx).
 * `say`: how the approvals stand (`busy`: still loading). `card`: the widget that asks the PC. */
export function AgentOverview({ provider, state, card, say, busy, alone = false }: {
  provider: "codex" | "claude"; state: AgentOnDevice; card?: string; say?: string; busy?: boolean; alone?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null), hour12 = useHour12();
  useMinuteTick();
  const { turns, now: at } = useActivity({ active: !alone, card }), { active, waiting } = agentCounts(state);
  const now = useMemo(() => nowOnDevice(provider, { ...state, activeCount: active, waitingCount: waiting }, turns), [provider, state, active, waiting, turns]);
  const missing = limitsMissing(provider, state), fresh = limitsFreshness(provider, state.limitsAt, hour12), windows = missing ? [] : limitWindows(provider, state);
  const works = now.mood === "works" || now.mood === "asks", ready = agentSetup(state) === "ready" || works, Icon = agentIcon[provider];
  // Large, below the first line: the same in a sentence.
  const since = works && now.since !== null ? sinceWords(now.since, at) : "", more = now.more > 0 ? t("+{n} weitere", { n: now.more }) : "";
  const note = works ? [since, more].filter(Boolean).join(", ") : now.last ? lastWordsOf(now.last, at, hour12) : "", brief = works ? sinceShort(now.since, at) : "";
  const told = now.mood !== "rests" || !now.unseen ? "" : now.unseen === "off" ? `${unseenWords(provider)} ${t("Einschalten kannst du das am PC.")}` : unseenWords(provider);
  const large = now.mood === "rests" ? restWords(now) : now.word, reason = missing && ready ? `${t("Nutzungslimits")}: ${missing.text}` : "";
  useFitLevel(box, alone ? noLevels : overviewLooks, [now.word, large, note, told, brief, say, reason, fresh.stale && fresh.at, hour12,
    ...windows.map((w) => `${w.label} ${w.window?.usedPercent} ${w.window?.resetsAt}`)].join("|"), notesFit);
  return <div ref={box} className="agent-overview" data-windows={windows.length || undefined}>
    {!alone && <div className="agent-top">
      <div className="agent-line"><span className="agent-sign" aria-hidden="true"><Icon /></span><strong>{shortName[provider]}</strong><StateMark tone={now.tone} word={now.word} />{brief && <time>{brief}</time>}</div>
      {ready && <div className="agent-now" aria-hidden={note || told ? undefined : true}><strong>{large}</strong>{note && <span>{note}</span>}{told && <span className="agent-told">{told}</span>}</div>}
      {say && <p className="agent-say">{busy && <LoaderCircle size={14} className="spin" aria-hidden="true" />}{say}</p>}
    </div>}
    {reason ? <p className="agent-windows agent-no-limits">{reason}</p>
      : windows.length > 0 && <div className={`agent-windows${fresh.stale ? " stale" : ""}`}>
        {windows.map(({ key, window, label }) => <RateLimit key={key} window={window} at={state.limitsAt} label={label} />)}
        {fresh.stale && fresh.at && <small className="limits-age">{t("Stand {time}", { time: fresh.at })}</small>}
      </div>}
  </div>;
}
