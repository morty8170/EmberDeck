import "../locales/en-center";
import "../locales/en-studio-shelf";
// The KI-Center's list: a new task, the search, every conversation by day with what waits and what runs on top, and both
// agents with how they are. Beside the sheet where there is room; on a narrow window it is a page of its own ("Alle
// Aufgaben", center.css), with the same content.
import { memo, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowLeft, Bot, Check, CircleStop, LoaderCircle, MessageSquare, Plus, Search, ShieldAlert, TriangleAlert, Undo2, X } from "lucide-react";
import { useHour12 } from "../clock/useHour12";
import { useSnapshot } from "../DeckContext";
import { t, tIn } from "../i18n";
import { calmRow, useCalmRows } from "../calmRows";
import { showsRequest } from "./open";
import type { PendingRequest } from "../types";
import { agentIcons } from "./AgentConnection";
import { AgentState, StateMark } from "./AgentState";
import { apart, cleanLine } from "./plainText";
import { agentName, agents, folderName, groupTasks, marked, searchTasks, type Agent, type GroupId, type Task, type TaskState } from "./tasks";
import { askKind, askTitle, groupWords, shortTime, stateWords, taskLine } from "./words";

/** What the sheet shows. */
export type Place = { kind: "new" } | { kind: "task"; agent: Agent; id: string } | { kind: "agent"; agent: Agent };

const signs: Record<TaskState, typeof Check> = { asks: ShieldAlert, works: LoaderCircle, done: Check, stopped: CircleStop, failed: TriangleAlert, open: MessageSquare };
const Marked = ({ text, query }: { text: string; query: string }) => query ? marked(text, query).map((piece, i) => piece.hit ? <mark key={i}>{piece.text}</mark> : piece.text) : text;

interface RowProps { id: string; title: string; folder: string; state: TaskState; line: string; time: string; current: boolean; query: string; onOpen: (key: string) => void }
/** One conversation. Drawn again only when something in it changes: a running answer renews the list several times a second. */
const Row = memo(function Row({ id, title, folder, state, line, time, current, query, onOpen }: RowProps) {
  const Sign = signs[state], name = title || t("Ohne Titel");
  return <button type="button" className="ki-task" data-state={state} data-key={id} aria-current={current ? "page" : undefined} tabIndex={-1} title={name} onClick={() => onOpen(id)}>
    <span className="ki-task-sign" title={stateWords(state)}><Sign size={18} className={state === "works" ? "spin" : undefined} aria-label={state === "asks" || state === "works" ? undefined : stateWords(state)} aria-hidden={state === "asks" || state === "works" || undefined} /></span>
    <strong><bdi><Marked text={name} query={query} /></bdi></strong>
    {time && <time>{time}</time>}
    <small>{query && folder && line.startsWith(apart(folder)) ? <><bdi><Marked text={folder} query={query} /></bdi>{line.slice(apart(folder).length)}</> : line}</small>
  </button>;
});

type Line = { key: string; head: ReactNode } | { key: string; task: Task } | { key: string; request: PendingRequest };

export function Rail({ tasks, loose, place, now, listing, stateOf, onPlace, onTakeBack, onRequest, onBack }: {
  tasks: readonly Task[];
  /** Requests of conversations the list does not have. */
  loose: readonly PendingRequest[];
  place: Place;
  now: number;
  /** The list is the page shown (narrow windows). */
  listing: boolean;
  stateOf: (key: string) => "removed" | "gone" | null;
  onPlace: (place: Place) => void;
  onTakeBack: (key: string) => void;
  onRequest: (key: string) => void;
  /** From the page "Alle Aufgaben" back to the sheet. */
  onBack: () => void;
}) {
  const [query, setQuery] = useState(""), [typing, setTyping] = useState(false);
  const list = useRef<HTMLDivElement>(null), back = useRef<HTMLButtonElement>(null);
  const shown = tasks.filter((task) => stateOf(task.key) !== "gone"), found = query.trim() ? searchTasks(shown, query) : null;
  const lines: Line[] = [];
  const row = (task: Task) => { lines.push({ key: task.key, task }); };
  const head = (id: GroupId) => lines.push({ key: `head:${id}`, head: groupWords(id) });
  if (found) {
    if (found.length) lines.push({ key: "head:found", head: found.length === 1 ? t("1 Treffer") : tIn("agents", "{n} Treffer", { n: found.length }) });
    found.forEach(row);
  } else {
    const groups = groupTasks(shown, now);
    if (loose.length) { head("asks"); loose.forEach((request) => lines.push({ key: `request:${request.key}`, request })); }
    for (const group of groups) { if (!(group.id === "asks" && loose.length)) head(group.id); group.tasks.forEach(row); }
  }
  // While a finger is down nothing moves, and what goes folds away (calmRows.ts). What a search leaves out is just gone.
  const calm = useCalmRows(lines, (line) => line.key), rows = found ? lines.map((item) => ({ item, going: false })) : calm;

  const open = useRef(onPlace);
  open.current = onPlace;
  const onOpen = useRef((key: string) => { const at = key.indexOf(":"); open.current({ kind: "task", agent: key.slice(0, at) as Agent, id: key.slice(at + 1) }); }).current;

  // The list is one stop for Tab; the arrow keys go through it.
  const stops = () => [...(list.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])].filter((button) => !button.closest(".going"));
  useEffect(() => {
    const all = stops(), at = all.find((button) => button === document.activeElement) ?? all.find((button) => button.getAttribute("aria-current")) ?? all[0];
    for (const button of all) button.tabIndex = button === at || button.classList.contains("ki-undo-button") ? 0 : -1;
  });
  const keys = (event: KeyboardEvent) => {
    const all = stops(), at = all.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? at + 1 : event.key === "ArrowUp" ? at - 1 : event.key === "Home" ? 0 : event.key === "End" ? all.length - 1 : null;
    if (next === null || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    all[Math.max(0, Math.min(all.length - 1, next))]?.focus();
  };
  // The page "Alle Aufgaben" opens: the keyboard goes along.
  useEffect(() => { if (listing) back.current?.focus({ preventScroll: true }); }, [listing]);

  return <aside className="ki-rail" aria-label={t("Alle Aufgaben")}>
    <div className="ki-name" aria-hidden="true"><Bot size={25} /><span>{t("KI-Center")}</span></div>
    <button ref={back} type="button" className="ki-round ki-back" aria-label={t("Zurück")} onClick={onBack}><ArrowLeft size={21} aria-hidden="true" /></button>
    <h2 className="ki-list-title">{t("Alle Aufgaben")}</h2>
    <button type="button" className="ki-btn ki-new" data-open={typing || !!query || undefined} aria-label={t("Neue Aufgabe")} aria-current={place.kind === "new" ? "page" : undefined} onClick={() => onPlace({ kind: "new" })}><Plus size={21} aria-hidden="true" /><span>{t("Neue Aufgabe")}</span></button>
    <div className="ki-find" data-open={typing || !!query || undefined}>
      <Search size={20} aria-hidden="true" />
      <input type="search" aria-label={t("Aufgabe oder Ordner suchen")} placeholder={t("Aufgabe suchen")} value={query} autoComplete="off" spellCheck={false} enterKeyHint="search"
        onChange={(event) => setQuery(event.target.value)} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && query) { event.stopPropagation(); setQuery(""); }
          if (event.key === "ArrowDown") { event.preventDefault(); stops()[0]?.focus(); }
        }} />
      {query && <button type="button" aria-label={t("Suche leeren")} onClick={() => setQuery("")}><X size={19} aria-hidden="true" /></button>}
    </div>
    <div className="ki-tasks" ref={list} onKeyDown={keys} role="group" aria-label={t("Aufgaben")}>
      {rows.map(({ item, going }) => <div key={item.key} className={`${calmRow(going)}${"head" in item ? " ki-group" : ""}`}>
        {"head" in item ? <h3>{item.head}</h3>
          : "request" in item ? <button type="button" className="ki-task" {...showsRequest(item.request.key)} data-state="asks" tabIndex={-1} onClick={() => onRequest(item.request.key)}>
            <span className="ki-task-sign"><ShieldAlert size={18} aria-hidden="true" /></span><strong>{askTitle(item.request.agent, askKind(item.request))}</strong><small><bdi>{cleanLine(folderName(item.request.project ?? "")) || t("Projekt nicht gemeldet")}</bdi></small></button>
          : stateOf(item.key) ? <div className="ki-undo" role="status" data-key={item.key}><span>{t("„{title}“ ist entfernt", { title: apart(item.task.title) || t("Ohne Titel") })}</span>
            <button type="button" className="ki-undo-button" disabled={going} onClick={() => onTakeBack(item.task.key)}><Undo2 size={18} aria-hidden="true" />{t("Rückgängig")}</button></div>
          : <TaskRow task={item.task} place={place} now={now} query={found ? query : ""} onOpen={onOpen} />}
      </div>)}
      {!lines.length && <p className="ki-none">{query ? <><strong>{t("Nichts gefunden")}</strong>{t("Gesucht wird im Titel und im Namen des Ordners.")}</> : <><strong>{t("Noch keine Aufgaben")}</strong>{t("Was du einem Agenten gibst, steht danach hier.")}</>}</p>}
    </div>
    <nav className="ki-agents" aria-label={t("Agenten")}>
      {agents.map((agent) => <AgentRow key={agent} agent={agent} tasks={shown} current={place.kind === "agent" && place.agent === agent} onOpen={() => onPlace({ kind: "agent", agent })} />)}
    </nav>
  </aside>;
}

function TaskRow({ task, place, now, query, onOpen }: { task: Task; place: Place; now: number; query: string; onOpen: (key: string) => void }) {
  const folder = cleanLine(folderName(task.cwd)), hour12 = useHour12();
  return <Row id={task.key} title={task.title} folder={folder} state={task.state} line={taskLine(task, folder, agentName[task.agent])} time={task.at === null || task.state === "asks" || task.state === "works" ? "" : shortTime(task.at, now, hour12)}
    current={place.kind === "task" && place.agent === task.agent && place.id === task.id} query={query} onOpen={onOpen} />;
}

/** An agent and how it is: at work, waiting, else how far it is set up. */
function AgentRow({ agent, tasks, current, onOpen }: { agent: Agent; tasks: readonly Task[]; current: boolean; onOpen: () => void }) {
  const Icon = agentIcons[agent], setUp = useSnapshot((s) => s[agent].connection?.setup ?? "ready") === "ready";
  const own = tasks.filter((task) => task.agent === agent), asks = own.some((task) => task.state === "asks"), works = own.some((task) => task.state === "works");
  return <button type="button" className="ki-agent" aria-current={current ? "page" : undefined} onClick={onOpen}>
    <Icon size={20} aria-hidden="true" /><span>{agentName[agent]}</span>
    {setUp && asks ? <StateMark tone="ask" word={t("Wartet auf dich")} dot /> : setUp && works ? <StateMark tone="busy" word={t("Arbeitet")} dot /> : <AgentState agent={agent} dot />}
  </button>;
}
