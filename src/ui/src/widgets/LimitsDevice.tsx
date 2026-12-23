// The usage limits' own card on a phone or tablet: per agent its name and a gauge per window, as many words around them
// and as large as the card allows (direct/limitsGrid.ts): value and bar on small cards, a ring around the value on larger
// ones. Loaded only there (Agents.tsx); the PC keeps its rings.
//
// - A tap opens an agent's details; where an agent has less room than a finger the card is one button for all of them.
// - Old values stay, dimmed and with their time where it fits. A window without a value keeps its place with a dash; an
//   agent without limits says why in a strip and leaves the other one its room.
// - A pace warning ("Voll in ~2 Std.") stands with every ring that has room for it; every gauge's name says it anyway.
// - Nothing here sets anything on the PC, and a device never gets an agent's plan (RemoteProjection).
import { useRef, useState, type CSSProperties } from "react";
import { Clock3, Gauge, RotateCcw } from "lucide-react";
import { forecastText, gaugeWords, limitColumns, limitsFreshness, limitsMissing, limitWindows, type GaugeWords } from "../agentLimits";
import { useSnapshotOf } from "../DeckContext";
import { useDemand, useMinuteTick } from "../featureHooks";
import { percentSign, t } from "../i18n";
import "../locales/en-limits-device";
import type { Widget } from "../types";
import { LINE, limitsGrid, SIGN, SPACE, type LimitsGrid } from "./direct/limitsGrid";
import { ruler, useRoom } from "./direct/room";
import { AgentLimits } from "./infoDirect";
import { Nothing } from "./Nothing";
import { WidgetSheet } from "./sheet/WidgetSheet";
import "./direct/cardOpen.css";
import "./limitsDevice.css";

type Window = ReturnType<typeof limitWindows>[number] & { words: GaugeWords };
/** `why`: an agent has no limits, in a word or two and in full; `old`: when its values were read, if that was long ago. */
interface Agent { key: "codex" | "claude"; name: string; title: string; why: { short: string; long: string } | null; old: string | null; windows: Window[] }
type Em = (text: string) => number;

const px = (value: number) => `${Math.round(value * 100) / 100}px`;
/** A warning in short: without the forecast's doubt (old values are dimmed anyway), a number never parted from its unit. */
const warning = ({ forecast }: GaugeWords) => forecast && forecast.kind !== "ok" ? forecastText({ ...forecast, uncertain: false })!.replace(/(\d) /g, "$1\u00a0") : null;

export function LimitsCard({ widget }: { widget: Widget }) {
  const snapshot = useSnapshotOf("codex", "claude");
  useDemand("agents");
  // A window that passes its reset shows "Zurückgesetzt" within a minute, even while the host reports nothing new.
  useMinuteTick();
  const agents = ([["codex", "Codex"], ["claude", "Claude"]] as const).filter(([key]) => !widget.config.limitsAgent || widget.config.limitsAgent === key).map(([key, name]): Agent => {
    const state = snapshot[key], missing = limitsMissing(key, state), { stale, at } = limitsFreshness(key, state.limitsAt);
    return { key, name, title: t("{name} Nutzungslimits", { name }), why: missing && { short: missing.text, long: missing.detail ?? missing.text }, old: !missing && stale && at ? at : null,
      windows: missing ? [] : limitWindows(key, state).map((row) => ({ ...row, words: gaugeWords(row.window, row.label, state.limitsAt) })) };
  });
  if (agents.some(({ why }) => !why)) return <LimitsFace agents={agents} />;
  return agents.length === 1 ? <Nothing icon={Gauge} title={agents[0].title} detail={agents[0].why!.long} />
    : <Nothing icon={Gauge} title={t("Keine Limitdaten")} detail={agents.map(({ name, why }) => `${name}: ${why!.short}`).join(", ")} />;
}

function LimitsFace({ agents }: { agents: Agent[] }) {
  const box = useRef<HTMLDivElement>(null), opener = useRef<HTMLButtonElement | null>(null);
  // Which agent's details are open, "all": the whole card is one button.
  const [open, setOpen] = useState<string | null>(null);
  const room = useRoom(box), em = ruler(room.font);
  const known = agents.filter(({ why }) => !why), { columns, names } = limitColumns(known.map(({ windows }) => windows));
  const grid = limitsGrid(room, agents.map(({ name, why, windows }) => ({ name, gauges: why ? null : windows.map(({ label, words }) => ({ label, when: words.when })), why: why ? [why.short, t("Keine Daten")] : undefined })),
    { heads: names, scale: room.scale, text: room.text, em, aged: Math.max(0, ...agents.map(({ old }) => old ? em(old) + SIGN : 0)),
      warnings: known.flatMap(({ windows }) => windows.flatMap(({ words }) => warning(words) ?? [])) });
  const table = grid.label === "heads" && names, { rest } = grid;
  const place = (windows: Window[], index: number): CSSProperties => {
    // The same window stands in the same place for every agent; an agent's only one has the room of all.
    if (windows.length < grid.places && !table) return { gridArea: "1 / 1 / -1 / -1" };
    const { kind } = windows[index], at = kind && windows.every((other, i) => i === index || other.kind !== kind) ? columns.indexOf(kind) + 1 : index + 1;
    return grid.windows === "rows" ? { gridRow: at } : { gridColumn: at };
  };
  const button = (id: string, title: string) => <button type="button" className="card-open" aria-haspopup="dialog" aria-label={t("{name} – Details", { name: title })}
    onClick={(event) => { opener.current = event.currentTarget; setOpen(id); }} />;
  const seen = agents.filter(({ key }) => open === "all" || open === key), title = agents.length === 1 ? agents[0].title : t("Nutzungslimits");
  // How far a ring reaches below its middle: the agent's name beside it stands on that.
  const below = grid.look === "under" && grid.windows === "cols" ? grid.gap + ((grid.label === "text" ? 1 : 0) + (grid.when ? 1 : 0) + grid.warn) * grid.note * LINE : 0;
  return <>
    <div ref={box} className="quota-card" data-rest={rest?.at} style={{ "--share": rest && px(rest.size), "--edge": px(grid.edge) } as CSSProperties}>
      <div className="quota-face" data-look={grid.look} data-agents={grid.agents} data-windows={grid.windows} data-head={grid.head || undefined} data-label={grid.label || undefined} data-when={grid.when || undefined}
        style={{ "--agents": known.length, "--places": grid.places, "--name": px(grid.name), "--note": px(grid.note), "--value": px(grid.value), "--ring": px(grid.ring), "--bar": px(grid.bar),
          "--gap": px(grid.gap), "--lead": px(grid.lead), "--apart": px(grid.apart), "--under": px(grid.under), "--between": px(grid.between), "--margin": px(grid.margin), "--air": px(grid.air), "--row": px(grid.row),
          "--words": px(grid.words), "--lines": grid.warn, "--below": px(below) } as CSSProperties}>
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
      </section>)}
      {!grid.each && button("all", title)}
    </div>
    {seen.length > 0 && <WidgetSheet title={seen.length === 1 ? seen[0].title : title} icon={<Gauge size={20} />} returnFocus={opener} onClose={() => setOpen(null)}>
      {seen.map(({ key, name, why }) => <section key={key} className="quota-details">
        {seen.length > 1 && <h3>{name}</h3>}
        {why ? <p className="info-detail-text">{why.long}</p> : <AgentLimits provider={key} />}
      </section>)}
    </WidgetSheet>}
  </>;
}

/** When old values were read, behind the agent's name or below it: in words, else with a clock. */
function Reading({ time, name, grid, em }: { time: string; name: string; grid: LimitsGrid; em: Em }) {
  const free = grid.head === "above" ? grid.part.width - em(name) * grid.name - grid.note * SPACE : grid.lead, words = t("Stand {time}", { time });
  return <small aria-hidden="true">{em(words) * grid.note <= free ? words : <><Clock3 strokeWidth={2.2} />{time}</>}</small>;
}

/** The places of a bar's gauge: the window's name, when it starts again, the value and the bar. */
function areas({ label, when }: LimitsGrid): string {
  const aside = when === "line", head = label === "line" ? [aside ? "l w v" : "l v"] : label === "top" ? [aside ? "l w" : "l", aside ? "v v" : "v"] : [aside ? "v w" : "v"];
  const row = (area: string) => head[0].replace(/\S+/g, area);
  return [...head, row("b"), ...(when === "below" ? [row("w")] : [])].map((line) => `"${line}"`).join(" ");
}

function WindowGauge({ label, words, grid, em }: Window & { grid: LimitsGrid; em: Em }) {
  const { used, level, when, expired, mark, name } = words, says = grid.warn > 0 && warning(words);
  // Why there is no time, where that fits beside or below the dash.
  const why = expired ? t("Zurückgesetzt") : t("Keine Daten"), free = grid.look === "side" ? grid.words : grid.when === "line" ? 0 : grid.cell.width;
  const value = <strong aria-hidden="true">{used === null ? "—" : Math.round(used)}{used !== null && <small>{percentSign()}</small>}</strong>;
  const window = (grid.label === "line" || grid.label === "top" || grid.label === "text") && <span className="quota-label" aria-hidden="true">{label}</span>;
  const time = grid.when && <span className="quota-when" aria-hidden="true">{when ? <>{grid.sign && <RotateCcw strokeWidth={2.2} />}{when}</> : used === null && em(why) * grid.note <= free ? why : null}</span>;
  const gauge = { className: "quota-gauge", role: "group", "aria-label": name, title: name, "data-level": level || undefined };
  if (grid.look === "bar") return <div {...gauge} style={{ gridTemplateAreas: areas(grid) }}>{window}{time}{value}
    <span className="quota-bar" aria-hidden="true"><i style={{ width: `${used ?? 0}%` }} />{mark !== null && <b style={{ left: `${mark}%` }} />}</span>
  </div>;
  return <div {...gauge}>
    <span className="quota-ring" aria-hidden="true"><Ring size={grid.ring} words={words} />{value}</span>
    <span className="quota-words" aria-hidden="true">{window}{time}{says && <span className="quota-warning" data-full={words.forecast?.kind === "full" || undefined}>{says}</span>}</span>
  </div>;
}

function Ring({ size, words: { used, mark } }: { size: number; words: GaugeWords }) {
  // A large ring is a little thinner, so it does not weigh more than its value.
  const stroke = Math.max(7, Math.min(10.8 - size * .013, 10)), r = 50 - stroke / 2, round = 2 * Math.PI * r;
  const circle = { cx: 50, cy: 50, r, fill: "none", strokeWidth: stroke };
  return <svg viewBox="0 0 100 100">
    <circle className="quota-track" {...circle} />
    {!!used && <circle className="quota-used" {...circle} strokeDasharray={`${round * used / 100} ${round}`} />}
    {mark !== null && <circle className="quota-mark" {...circle} strokeDasharray={`${round * .012} ${round}`} strokeDashoffset={-round * mark / 100} />}
  </svg>;
}
