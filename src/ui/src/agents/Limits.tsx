import "../locales/en-center";
// How much of the plan is used: one calm line below the dock, and behind it everything about it – when each window starts
// anew, how old the numbers are, and the button that reads them again. For Claude that costs a little of the plan: the time,
// the button and the switch that says so are the same ones as in the settings (ClaudeOptions.tsx).
import { useRef, useState, type CSSProperties } from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { gaugeWords, limitsFreshness, limitsMissing, limitWindows } from "../agentLimits";
import { useHour12 } from "../clock/useHour12";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { t } from "../i18n";
import { percent } from "../numberFormat";
import type { RateWindow } from "../types";
import { RateLimit } from "../widgets/RateLimit";
import { ClaudeLimitsAutoToggle, ClaudeLimitsStatus } from "./ClaudeOptions";
import { Pop } from "./parts";
import { agentName, type Agent } from "./tasks";

const windowName = (window: RateWindow | undefined, label: string) => {
  const minutes = window?.windowDurationMins;
  return minutes === 10080 ? t("Wochenlimit") : minutes && minutes % 60 === 0 ? t("{n}-Stunden-Limit", { n: minutes / 60 }) : label;
};

export function LimitsLine({ agent }: { agent: Agent }) {
  const state = useSnapshot((s) => s[agent]), hour12 = useHour12(), opener = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false);
  const missing = limitsMissing(agent, state), title = t("Limits deines {agent}-Abos", { agent: agentName[agent] });
  const rows = missing ? [] : limitWindows(agent, state).map(({ key, window, label }) => { const title = windowName(window, label); return { ...gaugeWords(window, title, state.limitsAt, hour12), key, title }; });
  const old = limitsFreshness(agent, state.limitsAt, hour12);
  return <>
    <button ref={opener} type="button" className="ki-limits" aria-haspopup="dialog" aria-expanded={open} aria-label={`${title}. ${missing ? missing.text : rows.map((row) => row.name).join(". ")}`} onClick={() => setOpen(true)}>
      {missing ? <span>{t("Limits: {text}", { text: missing.text })}</span> : rows.map((row) => <span key={row.key} data-level={row.level || undefined}>{row.title}
        <i style={{ "--v": `${row.used ?? 0}%` } as CSSProperties} aria-hidden="true" /><b>{row.used === null ? "—" : percent(row.used, 0)}</b>{row.when && <small>{t("bis {time}", { time: row.when })}</small>}</span>)}
      {!missing && old.stale && old.at && <small>{t("Stand {time}", { time: old.at })}</small>}
    </button>
    <Pop open={open} anchor={opener} placement="top" label={title} onClose={() => setOpen(false)}><h3>{title}</h3><LimitsPanel agent={agent} /></Pop>
  </>;
}

/** Everything about the limits (behind the line, and on the agent's page). */
export function LimitsPanel({ agent }: { agent: Agent }) {
  const { run } = useDeckActions(), state = useSnapshot((s) => s[agent]), hour12 = useHour12(), [asking, setAsking] = useState(false);
  const missing = limitsMissing(agent, state), { at } = limitsFreshness(agent, state.limitsAt, hour12);
  const refresh = async () => {
    if (asking) return;
    setAsking(true);
    try { await run("codex.connect"); } finally { setAsking(false); }
  };
  return <div className="ki-limits-panel">
    {missing ? agent === "codex" && <p className="ki-hint">{missing.text}</p>
      : <div className="ki-limit-blocks">{limitWindows(agent, state).map(({ key, window, label }) => <RateLimit key={key} window={window} at={state.limitsAt} label={label} />)}</div>}
    {agent === "claude" ? <><ClaudeLimitsStatus /><ClaudeLimitsAutoToggle /></> : <div className="ki-limits-foot">
      <p className="ki-hint">{at ? t("Stand {time}", { time: at }) : ""}</p>
      {!state.limitsBlocked && <button type="button" className="ki-btn" aria-disabled={asking || undefined} onClick={() => void refresh()}>{asking ? <LoaderCircle size={18} className="spin" aria-hidden="true" /> : <RefreshCw size={18} aria-hidden="true" />}{t("Aktualisieren")}</button>}
    </div>}
  </div>;
}
