import "../locales/en-development";
// The last hour as a thin band: a row per agent that is used, the builds of the person's own repository, the PC's load. The same on
// the PC (a task names itself and opens the KI-Center at exactly it) and on a phone or tablet (states and times only). One axis for
// all rows, "Jetzt" at its right end; nothing moves by itself, it is drawn anew twice a minute (useDevData.ts). Where the band is
// narrow a row's name stands above it, where it is low the builds go first, then the load.
import "./head.css";
import "./hourBand.css";
import { useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { CircleCheck, CircleDot, CircleX, Cpu, GitBranch, GitCommitHorizontal, LoaderCircle, ShieldAlert, TriangleAlert, type LucideIcon } from "lucide-react";
import type { AgentName } from "../agentStatus";
import { saidAt } from "../clock/clockTime";
import { useHour12 } from "../clock/useHour12";
import { useElementSize } from "../featureHooks";
import { GlassSurface } from "../GlassSurface";
import { t } from "../i18n";
import { percent } from "../numberFormat";
import { chartPaths } from "../widgets/hardware/HistoryChart";
import { HOUR, marksOf, minutesOf, placeTurns, pointsOf, ticksOf, workedMinutes, type Block, type RunState, type Turn } from "./hour";
import { agentIcon } from "./icons";
import { shortName } from "./now";
import type { Builds, useCpuHour } from "./useDevData";
import { buildWords, endWords, lengthShort, sinceShort } from "./words";

/** Less than this and a row says nothing more. */
const least = 42, axis = 30;
const at = (left: number, right?: number) => ({ left: `${left}%`, ...(right === undefined ? {} : { width: `${Math.max(0, right - left)}%` }) }) as CSSProperties;

export interface HourBandProps {
  agents: readonly AgentName[];
  turns: readonly Turn[];
  /** From when on EmberDeck knows about the agents; null: not read yet. */
  since: number | null;
  now: number;
  /** Agents that may have worked elsewhere, which is not known here (now.ts, unseenOf). */
  unseen?: readonly AgentName[];
  /** A task's title; only on the PC. */
  titleOf?: (agent: AgentName, session: string | undefined) => string;
  /** Opens a task; only on the PC. */
  onTask?: (agent: AgentName, session: string | undefined) => void;
  builds: Builds | null;
  /** Without an agent the commits have a line of their own. */
  commits?: boolean;
  /** Opens a build; only on the PC. */
  onBuild?: (url: string | undefined) => void;
  /** The processor's hour and what is used now; undefined: this device may not see it. */
  cpu?: { hour: ReturnType<typeof useCpuHour>; cpu: number | null; ram: number | null };
}

export function HourBand({ agents, turns, unseen = [], since, now, titleOf, onTask, builds, commits = false, onBuild, cpu }: HourBandProps) {
  const hour12 = useHour12(), box = useRef<HTMLDivElement>(null), hours = useRef<HTMLDivElement>(null), end = useRef<HTMLSpanElement>(null), { width, height } = useElementSize(box), room = useElementSize(hours).width || 700, narrow = width > 0 && width < 620;
  const rows = height ? Math.floor((height - axis) / (narrow ? least + 20 : least)) : Infinity;
  const load = !!cpu && rows > agents.length, git = !!builds && rows > agents.length + Number(load);
  const lanes = agents.length + Number(git) + Number(load), minutes = (px: number) => px / room * 60;
  // (The last label ends before "Jetzt", in every language and text size: `end` is as wide as both.)
  const both = useElementSize(end).width || 72, ticks = ticksOf(now, { every: room / 4 < both * .8 ? 30 : 15, clear: minutes(both + 8) });
  const template = `${axis}px ${[...agents.map(() => "minmax(0,1fr)"), ...(git ? [`minmax(0,${commits ? 1.4 : .9}fr)`] : []), ...(load ? [`minmax(0,${agents.length > 1 ? 1.1 : 1.3}fr)`] : [])].join(" ")}`;
  return <GlassSurface className="widget mode-card dev-hour" role="region" aria-label={t("Die letzte Stunde")}>
    <div ref={box} className="dev-hour-grid" data-narrow={narrow || undefined} data-tight={(width > 0 && width < 900 && !narrow) || undefined} style={{ gridTemplateRows: template, "--axis": `${axis}px` } as CSSProperties}>
      <div ref={hours} className="dev-axis" aria-hidden="true">{ticks.map((tick) => <time key={tick} style={at(marksOf(tick, null, now).left)}>{saidAt(tick, hour12)}</time>)}<time className="dev-now-mark">{t("Jetzt")}</time><span ref={end} className="dev-axis-end">{saidAt(now, hour12)} {t("Jetzt")}</span></div>
      {!narrow && lanes > 0 && <div className="dev-lines" aria-hidden="true">{ticks.map((tick) => <i key={tick} style={at(marksOf(tick, null, now).left)} />)}</div>}
      {agents.map((agent) => <AgentLane key={agent} agent={agent} turns={turns.filter((turn) => turn.agent === agent)} unseen={unseen.includes(agent)} since={since} now={now} titleOf={titleOf} onTask={onTask} />)}
      {git && <BuildLane builds={builds!} now={now} minutes={minutes} both={both} narrow={narrow} commits={commits} onBuild={onBuild} />}
      {load && <LoadLane {...cpu!} now={now} alone={!agents.length} />}
    </div>
  </GlassSurface>;
}

function Lane({ name, icon: Icon, label, className = "", side, children }: { name: string; icon: LucideIcon; label?: string; className?: string; side?: ReactNode; children: ReactNode }) {
  return <section className={`dev-lane ${className}`} aria-label={label ?? name}>
    <strong className="dev-lane-name"><Icon size={21} aria-hidden="true" />{name}</strong>
    <div className="dev-track">{children}</div>
    <div className="dev-lane-side">{side}</div>
  </section>;
}
const Fact = ({ value, brief, children }: { value: string | number; /** The same where a row has only one line. */ brief?: string; children: ReactNode }) => <span className="dev-fact"><b>{value}</b> <span data-long={brief ? "" : undefined}>{children}</span>{brief && <span data-brief="" aria-hidden="true">{brief}</span>}</span>;

/** The part of the hour before EmberDeck was there. */
function Before({ since, now }: { since: number | null; now: number }) {
  const { left } = marksOf(since ?? 0, null, now);
  return since === null || left <= 0 ? null : <div className="dev-before" style={at(0, left)} aria-hidden="true" />;
}

function AgentLane({ agent, turns, unseen, since, now, titleOf, onTask }: Pick<HourBandProps, "since" | "now" | "titleOf" | "onTask"> & { agent: AgentName; turns: readonly Turn[]; unseen: boolean }) {
  const hour12 = useHour12(), track = useRef<HTMLDivElement>(null), { height } = useElementSize(track), rows = height === 0 || height >= 68 ? 2 : 1;
  const blocks = useMemo(() => placeTurns(turns, rows), [turns, rows]), worked = workedMinutes(turns, now), name = shortName[agent];
  const begun = since !== null && since > now - HOUR + 60_000 ? since : null;
  const quiet = begun !== null && marksOf(begun, null, now).left > 45 ? t("EmberDeck läuft erst seit {time}. Die Stunde füllt sich ab jetzt.", { time: saidAt(begun, hour12) }) : since !== null && !turns.length ? (unseen ? t("Keine Aufgabe aus EmberDeck") : t("In der letzten Stunde keine Aufgabe")) : "";
  return <Lane name={name} icon={agentIcon[agent]} className="dev-lane-agent" label={worked ? t("{agent}: {n} Min. gearbeitet", { agent: name, n: worked }) : name}
    side={worked > 0 && <Fact value={worked} brief={t("Min.")}>{t("Min. gearbeitet")}</Fact>}>
    <div ref={track} className="dev-turns" data-rows={rows} data-low={(height > 0 && height < 48) || undefined}>
      <Before since={begun} now={now} />
      {quiet && !turns.some((turn) => marksOf(turn.from, null, now).left < 45) && <p className="dev-quiet">{quiet}</p>}
      {blocks.map((block) => <TurnBlock key={`${block.from}-${block.turns[0].session ?? block.row}`} block={block} agent={agent} now={now} titleOf={titleOf} onTask={onTask} />)}
    </div>
  </Lane>;
}

function TurnBlock({ block, agent, now, titleOf, onTask }: { block: Block; agent: AgentName } & Pick<HourBandProps, "now" | "titleOf" | "onTask">) {
  // Of several in one block the one that goes on, else the last, stands for it.
  const turn = [...block.turns].reverse().find((one) => one.to === null) ?? block.turns.at(-1)!, several = block.turns.length > 1, hour12 = useHour12();
  const { left, right } = marksOf(block.from, block.to, now), runs = block.to === null, waits = turn.held.some((wait) => wait.to === null), minutes = minutesOf(turn, now), length = lengthShort(minutes);
  const title = several ? "" : titleOf?.(agent, turn.session) ?? "", words = several ? t("{n} Aufgaben", { n: block.turns.length }) : title;
  const time = runs && !waits ? sinceShort(turn.from, now) || length : length, state = endWords(turn);
  const about = [words, turn.soft && waits ? t("Wartet wohl auf dich") : state, several ? "" : length, `${saidAt(turn.from, hour12)}–${turn.to === null ? t("jetzt") : saidAt(turn.to, hour12)}`].filter(Boolean).join(", ");
  const part = (from: number, to: number | null) => { const a = marksOf(from, null, now).left, b = marksOf(from, to, now).right, all = Math.max(.01, right - left); return at((a - left) / all * 100, (b - left) / all * 100); };
  const body = <span className="dev-block-in">
    {turn.end === "failed" && !several && <TriangleAlert size={18} aria-hidden="true" />}
    {/* What runs says for how long; its title stands large above. One that waits is named, its last part is the waiting. */}
    {words && (!runs || waits || several) ? <><span className="dev-block-title" aria-hidden="true">{words}</span><span className="dev-block-time" aria-hidden="true">{time}</span></> : <><span className="dev-block-only" aria-hidden="true">{time}</span>{time !== length && <span className="dev-block-brief" aria-hidden="true">{length}</span>}</>}
  </span>;
  const parts = <>{body}{block.turns.flatMap((one) => one.held.map((wait, i) => wait.to === null
    ? <i key={`${one.from}-${i}`} className="dev-waits" style={part(wait.from, null)} aria-hidden="true"><ShieldAlert size={21} /></i>
    : <i key={`${one.from}-${i}`} className="dev-held" style={part(wait.from, wait.to)} aria-hidden="true" />))}</>;
  const heard = turn.heard === undefined ? null : (marksOf(turn.heard, null, now).left - left) / Math.max(.01, right - left) * 100;
  const shape = { className: "dev-block", "data-row": block.alone ? undefined : block.row, "data-end": several ? undefined : turn.end, "data-runs": runs || undefined, "data-waits": waits || undefined, "data-soft": turn.soft || undefined, "data-quiet": heard !== null || undefined, "data-early": left <= 0 || undefined, style: { ...at(left, right), ...(heard === null ? {} : { "--heard": `${Math.round(heard)}%` }) } as CSSProperties };
  return onTask ? <button type="button" {...shape} aria-label={about} title={about} onClick={() => onTask(agent, turn.session)}>{parts}</button>
    : <div {...shape} role="img" aria-label={about}>{parts}</div>;
}

const buildIcon: Record<RunState, LucideIcon> = { ok: CircleCheck, bad: CircleX, runs: LoaderCircle, other: CircleDot };
/** `both`: how wide a time and "Jetzt" are, the measure for every word here. */
function BuildLane({ builds, now, minutes, both, narrow, commits, onBuild }: { builds: Builds; now: number; minutes: (px: number) => number; both: number; narrow: boolean } & Pick<HourBandProps, "commits" | "onBuild">) {
  const hour12 = useHour12(), points = pointsOf(builds.runs, now, { near: minutes(26), label: minutes(both * (narrow ? .95 : 1.75)) });
  const made = commits ? pointsOf(builds.commits, now, { near: minutes(26), label: minutes(both * (narrow ? 1.1 : 2.2)) }) : [];
  const gap = (point: { at: number }, next: { at: number } | undefined) => ({ "--room": `${marksOf(point.at, next?.at ?? null, now).right - marksOf(point.at, null, now).left}cqw` });
  return <Lane name="GitHub" icon={GitBranch} className="dev-lane-git" label={t("Builds von {repo}", { repo: builds.repo })}
    side={builds.pulls !== null && <Fact value={builds.pulls} brief={builds.pulls === 1 ? t("PR offen") : t("PRs offen")}>{builds.pulls === 1 ? t("Pull Request offen") : t("Pull Requests offen")}</Fact>}>
    <div className="dev-points" data-commits={(commits && made.length > 0) || undefined}>
      {builds.error ? <p className="dev-quiet">{t(builds.error)}</p> : !points.length && !made.length && <p className="dev-quiet">{t("In der letzten Stunde kein Build")}</p>}
      {made.map((point, i) => { const text = point.items.at(-1)!.text.split("\n")[0], words = point.items.length > 1 ? t("{n} Commits", { n: point.items.length }) : narrow || !text ? t("Commit") : text;
        return <span key={`c${point.at}`} className="dev-point dev-commit" style={{ ...at(marksOf(point.at, null, now).left), ...gap(point, made[i + 1]) } as CSSProperties} role="img" aria-label={`${words}, ${saidAt(point.at, hour12)}`} title={`${words}, ${saidAt(point.at, hour12)}`}><GitCommitHorizontal size={21} aria-hidden="true" />{point.named && <span aria-hidden="true">{words}</span>}</span>; })}
      {points.map((point) => {
        const Icon = buildIcon[point.state], run = point.items.find((one) => one.status !== "completed" || one.conclusion !== "success") ?? point.items.at(-1)!, word = buildWords(point.state, narrow);
        const about = [t("Build: {state}", { state: buildWords(point.state) }), run.title || run.name, run.branch, saidAt(point.at, hour12)].filter(Boolean).join(", ");
        const body = <><Icon size={21} aria-hidden="true" className={point.state === "runs" ? "spin" : undefined} />{point.named && <span aria-hidden="true">{word}</span>}</>;
        const shape = { className: "dev-point", "data-state": point.state, style: { left: `min(${marksOf(point.at, null, now).left}%, 100% - 14px)` }, title: about, "aria-label": about };
        return onBuild && run.url ? <button key={point.at} type="button" {...shape} onClick={() => onBuild(run.url)}>{body}</button> : <span key={point.at} {...shape} role="img">{body}</span>;
      })}
    </div>
  </Lane>;
}

function LoadLane({ hour, cpu, ram, now, alone }: NonNullable<HourBandProps["cpu"]> & { now: number; /** No agent's row above it says since when EmberDeck runs. */ alone: boolean }) {
  const hour12 = useHour12();
  const paths = useMemo(() => hour && chartPaths(hour.times, hour.values, hour.from, hour.now, 0, 100), [hour]);
  const first = hour?.times.find((_, i) => hour.values[i] !== null);
  const before = first !== undefined && first > now - HOUR + 3 * 60_000 ? marksOf(first, null, now).left : 0;
  return <Lane name="PC" icon={Cpu} className="dev-lane-load" label={t("Prozessor in der letzten Stunde")}
    side={<>{cpu !== null && <Fact value={percent(cpu, 0)}>CPU</Fact>}{ram !== null && <Fact value={percent(ram, 0)}>RAM</Fact>}</>}>
    {before > 0 && <Before since={first!} now={now} />}
    {alone && before > 45 && <p className="dev-quiet" style={{ right: `${100 - before}%` }}>{t("EmberDeck läuft erst seit {time}. Die Stunde füllt sich ab jetzt.", { time: saidAt(first!, hour12) })}</p>}
    {paths && <svg className="dev-chart" viewBox="0 0 300 90" preserveAspectRatio="none" aria-hidden="true">
      {paths.areas.map((d, i) => <path key={`a${i}`} className="dev-chart-area" d={d} />)}
      {paths.lines.map((d, i) => <path key={`l${i}`} className="dev-chart-line" d={d} vectorEffect="non-scaling-stroke" />)}
    </svg>}
  </Lane>;
}
