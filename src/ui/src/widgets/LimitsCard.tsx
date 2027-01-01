// The usage limits' card, the same on the PC, a phone and a tablet: per agent its name and per window its name, how much is used, a
// bar and when it starts anew, as in the agents' own card; as many words and as large as the card allows (direct/limitsGrid.ts).
//
// - Old values stay, dimmed and with their time where it fits. A window without a value keeps its place with a dash; an agent
//   without limits says why in a strip and leaves the other one its room.
// - A pace warning ("Voll in ~2 Std.") stands with every bar that has room for it; every gauge's name says it anyway.
// - On the PC a strip leads to the next step of an agent that is not set up, and while Claude's limits do not refresh by themselves a
//   line says so and leads to the switch (each refresh costs a little of the Claude plan).
// - On a device a tap opens the details; where an agent has less room than a finger the card is one button for all of them. Nothing
//   here sets anything on the PC, and a device never gets an agent's plan (RemoteProjection).
import { useRef, useState, type CSSProperties } from "react";
import { Clock3, Gauge, RotateCcw } from "lucide-react";
import { claudeLimitsNote, codexPlan, forecastText, gaugeWords, limitColumns, limitsFreshness, limitsMissing, limitWindows, type GaugeWords } from "../agentLimits";
import { agentMark, agentReady, type AgentTone } from "../agentStatus";
import { useHour12 } from "../clock/useHour12";
import { useProfile, useSnapshotOf } from "../DeckContext";
import { useDemand, useMinuteTick } from "../featureHooks";
import { percentSign, t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import { lazyPart } from "../lazyPart";
import "../locales/en-limits-device";
import { hostRole } from "../transport";
import type { Widget } from "../types";
import { limitsGrid, SIGN, SPACE, type LimitsGrid } from "./direct/limitsGrid";
import { ruler, useRoom } from "./direct/room";
import { pendingSheetFrame } from "./InfoCover";
import { Nothing } from "./Nothing";
import { resetText } from "./RateLimit";
import "./direct/cardOpen.css";
import "./limitsCard.css";

const LimitsDetails = lazyPart(() => import("./LimitsDetails").then((m) => m.LimitsDetails), { frame: pendingSheetFrame });

type Window = ReturnType<typeof limitWindows>[number] & { words: GaugeWords; /** "Reset um 16:54". */ reset: string | null };
/** `why`: an agent has no limits, in a word or two and in full, and the button to the settings where they have the next step; `old`:
 * when its values were read, if that was long ago. */
interface Agent { key: "codex" | "claude"; name: string; title: string; why: { short: string; long: string; way: string | null } | null; old: string | null; windows: Window[] }
type Em = (text: string) => number;

/** Something to do, or something to look at (a failure, a sign-in that runs). */
const wayOut = (tone: AgentTone) => (tone === "bad" || tone === "busy" ? t("Ansehen") : t("Einrichten"));
const px = (value: number) => `${Math.round(value * 100) / 100}px`, toSettings = () => openSettingsTab("agents");
/** A warning in short: without the forecast's doubt (old values are dimmed anyway), a number never parted from its unit. */
const warning = ({ forecast }: GaugeWords) => forecast && forecast.kind !== "ok" ? forecastText({ ...forecast, uncertain: false })!.replace(/(\d) /g, "$1\u00a0") : null;

export function LimitsCard({ widget }: { widget: Widget }) {
  const snapshot = useSnapshotOf("codex", "claude"), auto = useProfile().settings.claudeLimitsAuto === true, panel = hostRole() === "panel", hour12 = useHour12();
  useDemand("agents");
  // A window that passes its reset shows "Zurückgesetzt" within a minute, even while the host reports nothing new.
  useMinuteTick();
  const agents = ([["codex", "Codex"], ["claude", "Claude"]] as const).filter(([key]) => !widget.config.limitsAgent || widget.config.limitsAgent === key).map(([key, name]): Agent => {
    const state = snapshot[key], missing = limitsMissing(key, state), { stale, at } = limitsFreshness(key, state.limitsAt, hour12), plan = panel && key === "codex" ? codexPlan(state) : undefined;
    return { key, name, title: [t("{name} Nutzungslimits", { name }), plan].filter(Boolean).join(" · "), why: missing && { short: missing.text, long: (!missing.setup && missing.detail) || missing.text, way: panel && missing.setup ? wayOut(agentMark(state).tone) : null }, old: !missing && stale && at ? at : null,
      windows: missing ? [] : limitWindows(key, state).map((row) => { const words = gaugeWords(row.window, row.label, state.limitsAt, hour12); return { ...row, words, reset: words.when && resetText(row.window, hour12) }; }) };
  });
  const note = panel && agents.some(({ key }) => key === "claude") && !snapshot.claude.limitsBlocked && snapshot.claude.installed && agentReady(snapshot.claude) ? claudeLimitsNote(snapshot.claude.limitsAt, auto, hour12) : null;
  if (agents.some(({ why }) => !why)) return !note ? <LimitsFace agents={agents} /> : <div className="quota-noted"><LimitsFace agents={agents} />
    <button type="button" className="text-button limits-auto-note" aria-label={`${t("Automatik aus")}: ${t("{note}. In den Einstellungen einschalten", { note })}`} title={note} onClick={toSettings}><span className="limits-note-long">{note}</span><span className="limits-note-short" aria-hidden="true">{t("Automatik aus")}</span></button></div>;
  const way = agents.map(({ why }) => why!.way).find(Boolean), toDo = way ? { action: toSettings, actionLabel: way } : note ? { action: toSettings, actionLabel: t("Limits aktivieren") } : {};
  return agents.length === 1 ? <Nothing icon={Gauge} title={agents[0].title} detail={agents[0].why!.long} {...toDo} />
    : <Nothing icon={Gauge} title={t("Keine Limitdaten")} detail={agents.map(({ name, why }) => `${name}: ${why!.short}`).join(", ")} {...toDo} />;
}

function LimitsFace({ agents }: { agents: Agent[] }) {
  const box = useRef<HTMLDivElement>(null), opener = useRef<HTMLButtonElement | null>(null), panel = hostRole() === "panel";
  // Which agent's details are open, "all": the whole card is one button.
  const [open, setOpen] = useState<string | null>(null);
  const room = useRoom(box), em = ruler(room.font);
  const known = agents.filter(({ why }) => !why), { columns, names } = limitColumns(known.map(({ windows }) => windows));
  const grid = limitsGrid(room, agents.map(({ name, why, windows }) => ({ name, gauges: why ? null : windows.map(({ label, words, reset }) => ({ label, when: words.when, reset })), why: why ? [why.short, t("Keine Daten")] : undefined })),
    { heads: names, scale: room.scale, text: room.text, em, aged: Math.max(0, ...agents.map(({ old }) => old ? em(old) + SIGN : 0)),
      warnings: known.flatMap(({ windows }) => windows.flatMap(({ words }) => warning(words) ?? [])) });
  const table = grid.label === "heads" && names, { rest } = grid;
  const place = (windows: Window[], index: number): CSSProperties => {
    // The same window stands in the same place for every agent; an agent's only one has the room of all.
    if (windows.length < grid.places && !table) return { gridArea: "1 / 1 / -1 / -1" };
    const { kind } = windows[index], at = kind && windows.every((other, i) => i === index || other.kind !== kind) ? columns.indexOf(kind) + 1 : index + 1;
    return grid.windows === "rows" ? { gridRow: at } : { gridColumn: at };
  };
  const button = (id: string, title: string) => !panel && <button type="button" className="card-open" aria-haspopup="dialog" aria-label={t("{name} – Details", { name: title })}
    onClick={(event) => { opener.current = event.currentTarget; setOpen(id); }} />;
  const seen = agents.filter(({ key }) => open === "all" || open === key), title = agents.length === 1 ? agents[0].title : t("Nutzungslimits");
  return <>
    <div ref={box} className="quota-card" data-rest={rest?.at} style={{ "--share": rest && px(rest.size), "--edge": px(grid.edge) } as CSSProperties}>
      <div className="quota-face" data-agents={grid.agents} data-windows={grid.windows} data-head={grid.head || undefined} data-label={grid.label || undefined} data-when={grid.when || undefined}
        style={{ "--agents": known.length, "--places": grid.places, "--name": px(grid.name), "--note": px(grid.note), "--value": px(grid.value), "--bar": px(grid.bar),
          "--gap": px(grid.gap), "--lead": px(grid.lead), "--apart": px(grid.apart), "--under": px(grid.under), "--between": px(grid.between), "--margin": px(grid.margin), "--air": px(grid.air), "--row": px(grid.row) } as CSSProperties}>
        {table && <div className="quota-heads" aria-hidden="true"><span /><div className="quota-windows">{table.map((label) => <span key={label}>{label}</span>)}</div></div>}
        {known.map(({ key, name, title, old, windows }) => <section key={key} className="quota-agent" data-old={!!old || undefined} aria-label={old ? `${title} · ${t("Stand {time}", { time: old })}` : title}>
          {grid.head && <h4 className="quota-name"><span>{name}</span>{old && grid.aged && <Reading time={old} name={name} grid={grid} em={em} />}</h4>}
          <div className="quota-windows">
            {windows.map((one, index) => <div key={one.key} className="quota-place" style={place(windows, index)}>
              <WindowGauge {...one} grid={grid} em={em} />
            </div>)}
          </div>
          {grid.each && button(key, title)}
        </section>)}
      </div>
      {rest && agents.map(({ key, name, title, why }) => why && <section key={key} className="quota-rest" data-lines={rest.lines} aria-label={`${title} · ${why.long}`} style={{ "--name": px(rest.name), "--note": px(rest.note) } as CSSProperties}>
        <h4 className="quota-name">{name}</h4><p>{rest.text}</p>
        {why.way && <button type="button" className="card-open" aria-label={`${name}: ${why.short}. ${why.way}`} title={why.way} onClick={toSettings} />}
      </section>)}
      {!grid.each && button("all", title)}
    </div>
    {seen.length > 0 && <LimitsDetails agents={seen} title={title} opener={opener} onClose={() => setOpen(null)} />}
  </>;
}

/** When old values were read, behind the agent's name or below it: in words, else with a clock. */
function Reading({ time, name, grid, em }: { time: string; name: string; grid: LimitsGrid; em: Em }) {
  const free = grid.head === "above" ? grid.part.width - em(name) * grid.name - grid.note * SPACE : grid.lead, words = t("Stand {time}", { time });
  return <small aria-hidden="true">{em(words) * grid.note <= free ? words : <><Clock3 strokeWidth={2.2} />{time}</>}</small>;
}

/** The places of a gauge: the window's name, when it starts again, the value, the bar and a warning. */
function areas({ label, when, warn }: LimitsGrid): string {
  const aside = when === "line", head = label === "line" ? [aside ? "l w v" : "l v"] : label === "top" ? [aside ? "l w" : "l", aside ? "v v" : "v"] : [aside ? "v w" : "v"];
  const row = (area: string) => head[0].replace(/\S+/g, area);
  return [...head, row("b"), ...(when === "below" ? [row("w")] : []), ...(warn ? [row("s")] : [])].map((line) => `"${line}"`).join(" ");
}

function WindowGauge({ label, words, reset, grid, em }: Window & { grid: LimitsGrid; em: Em }) {
  const { used, level, when, expired, name } = words, says = grid.warn > 0 && warning(words);
  // Why there is no time, where that fits below the dash.
  const why = expired ? t("Zurückgesetzt") : t("Keine Daten"), free = grid.when === "line" ? 0 : grid.cell.width;
  return <div className="quota-gauge" role="group" aria-label={name} title={name} data-level={level || undefined} data-full={(used !== null && Math.round(used) >= 100) || undefined} style={{ gridTemplateAreas: areas(grid) }}>
    {(grid.label === "line" || grid.label === "top") && <span className="quota-label" aria-hidden="true">{label}</span>}
    {grid.when && <span className="quota-when" aria-hidden="true">{when ? grid.sign === "words" ? reset : <>{grid.sign && <RotateCcw strokeWidth={2.2} />}{when}</> : used === null && em(why) * grid.note <= free ? why : null}</span>}
    <strong aria-hidden="true">{used === null ? "—" : Math.round(used)}{used !== null && <small>{percentSign()}</small>}</strong>
    <span className="quota-bar" aria-hidden="true"><i style={{ width: `${used ?? 0}%` }} /></span>
    {says && <span className="quota-warning" aria-hidden="true" data-full={words.forecast?.kind === "full" || undefined}>{says}</span>}
  </div>;
}
