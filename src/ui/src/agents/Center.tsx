import "../locales/en-center";
// The KI-Center: one list of every conversation with Codex and Claude Code beside one sheet, which shows a new task, a
// conversation or an agent. The dock at the sheet's lower end always holds the next step. The layout follows the window alone
// (center.css): the list beside the sheet, as a page of its own on a narrow window, the dock at the side on a bar display.
import "./center.css";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { PanelLeft, Trash2 } from "lucide-react";
import { agentReady } from "../agentStatus";
import { useHour12 } from "../clock/useHour12";
import { useDeckActions, useInbox, useSnapshotOf } from "../DeckContext";
import { ErrorBoundary } from "../ErrorBoundary";
import { useDemand, useMinuteTick, useStoredState } from "../featureHooks";
import { t } from "../i18n";
import { AgentPage } from "./AgentPage";
import { centerWish, dropCenterWish, useCenterWish, type CenterPlace } from "./centerPlace";
import { askedFor, choiceFor, keptChoice, lastChoiceKey, type LastChoice } from "./choices";
import { connectionView, agentNames } from "./connection";
import { Details } from "./Details";
import { Dock, dockFrame, Trouble } from "./Dock";
import { LimitsLine } from "./Limits";
import { draftOf, isBefore, keepDraft, newTask, rescueDraft, taskListed, useDraft, useMemory } from "./memory";
import { NewTask } from "./NewTask";
import { Rail, type Place } from "./Rail";
import { removable, useRemoval } from "./removal";
import { starters } from "./starters";
import { Talk } from "./Talk";
import { agentName, looseRequests, taskKey, taskOf, tasksOf, type Agent, type Task } from "./tasks";
import { useConversation } from "./useConversation";
import { useSend } from "./useSend";
import { longTime } from "./words";
import { apart, cleanLine } from "./plainText";
import { plainOf, parseAnswer, parseInline } from "./markdown";

/** Where the window opens: at what was asked for; else at what waits for the person, then at what is running (of the agent
 * asked for), else at a new task. */
export function firstPlace(tasks: readonly Task[], wish: CenterPlace | null, agent: Agent | null): Place {
  if (wish?.session) return { kind: "task", agent: wish.agent, id: wish.session };
  if (wish?.fresh || wish?.text) return { kind: "new" };
  const of = wish?.agent ?? agent, mine = tasks.filter((task) => !of || task.agent === of);
  const next = mine.find((task) => task.state === "asks") ?? mine.find((task) => task.state === "works" && task.kind === "own");
  return next ? { kind: "task", agent: next.agent, id: next.id } : { kind: "new" };
}

/** From this width on the list stands beside the sheet (center.css). */
const besideFrom = 900;

export function AgentCenter({ start = null, onRequest }: {
  /** The agent whose card or button opened the window; null: nobody in particular (the menu bar). */
  start?: Agent | null;
  /** Opens the approval dialog of a request. */
  onRequest: (key: string) => void;
}) {
  const snapshot = useSnapshotOf("codex", "claude"), { requests } = useInbox(), { toast, dismissToast } = useDeckActions();
  // While the KI-Center is open the host keeps checking the agents (otherwise only on start and "Aktualisieren").
  useDemand("agents");
  useMinuteTick();
  const now = Date.now(), begun = useMemory((memory) => memory.begun), sent = useMemory((memory) => memory.sent);
  const { tasks, known } = useMemo(() => {
    const listed = tasksOf(snapshot, requests), old = new Set(listed.filter((task) => begun.has(task.key) && isBefore(task.session, sent.get(task.key))).map((task) => task.key));
    const known = listed.filter((task) => !old.has(task.key)), keys = new Set(known.map((task) => task.key));
    // A task the host has taken, but does not list yet as it is now, stands at the top already.
    return { known: keys, tasks: [...[...begun].filter(([key]) => !keys.has(key)).map(([, { agent, session }]) => taskOf(agent, session)), ...known] };
  }, [snapshot, requests, begun, sent]);
  useEffect(() => { for (const key of begun.keys()) if (known.has(key)) taskListed(key); }, [begun, known]);

  const [last, setLast] = useStoredState<LastChoice>(lastChoiceKey, {});
  const usual: Agent = last.agent === "claude" || last.agent === "codex" ? last.agent : "codex", other: Agent = usual === "codex" ? "claude" : "codex";
  const [wish] = useState(centerWish);
  /** A sentence to begin with takes the field. A text of one's own that stood there comes back with one tap. */
  const beginWith = (text: string | undefined) => {
    const before = draftOf(newTask);
    if (!text || text === before) return;
    keepDraft(newTask, text);
    if (before.trim() && !starters().some((one) => one.text === before)) toast(t("Dein angefangener Text ist ersetzt."), { label: t("Rückgängig"), run: () => keepDraft(newTask, before) });
  };
  const begin = useEffectEvent(beginWith);
  useEffect(() => { dropCenterWish(); begin(wish?.text); }, [wish]);
  // The agent used last, unless only the other one is ready.
  const [agent, setAgent] = useState<Agent>(() => wish?.agent ?? start ?? (!agentReady(snapshot[usual]) && agentReady(snapshot[other]) ? other : usual));
  const [place, setPlace] = useState<Place>(() => firstPlace(tasks, wish, start));
  const [listing, setListing] = useState(false);
  const root = useRef<HTMLDivElement>(null), toList = useRef<HTMLButtonElement>(null), title = useRef<HTMLHeadingElement>(null);
  useKeyboardRoom(root);
  useDockHeight(root);
  useKeptFocus(root);

  const go = (next: Place) => {
    // From the page "Alle Aufgaben" the keyboard comes along to the sheet; beside it the list keeps it.
    if (listing) window.setTimeout(() => title.current?.focus({ preventScroll: true }), 0);
    setListing(false);
    setPlace(next);
  };
  const openTask = (of: Agent, id: string) => go({ kind: "task", agent: of, id });
  const chooseAgent = (next: Agent) => { setAgent(next); setLast({ ...last, agent: next }); };
  useCenterWish((next) => { setAgent(next.agent); go(firstPlace(tasks, next, next.agent)); beginWith(next.text); });

  const { remove, takeBack, stateOf } = useRemoval(tasks);
  const task = place.kind === "task" ? tasks.find((one) => one.key === taskKey(place.agent, place.id)) : undefined;
  const lost = place.kind === "task" && (!task || stateOf(task.key) !== null);
  const note = useRef<number | void>(undefined);
  const undo = (key: string) => { takeBack(key); if (note.current !== undefined) { dismissToast(note.current); note.current = undefined; } };
  const removeTask = (one: Task) => {
    remove(one);
    go({ kind: "new" });
    // Its row offers the way back; where the list is a page of its own nobody sees that, and a message offers it.
    const width = root.current?.clientWidth;
    if (width && width < besideFrom) note.current = toast(t("„{title}“ ist entfernt", { title: apart(one.title) || t("Ohne Titel") }), { label: t("Rückgängig"), run: () => { takeBack(one.key); openTask(one.agent, one.id); } });
  };
  // A conversation that is gone gives way to a new task. Taken off here, everybody knows; gone in another program, it is said,
  // and what was being written in it stays.
  const shown = useRef<Task | null>(null), drafts = useMemory((memory) => memory.drafts);
  useEffect(() => {
    if (task && !lost) { shown.current = task; return; }
    const before = shown.current;
    shown.current = null;
    if (!lost) return;
    setPlace({ kind: "new" });
    if (!task && before && place.kind === "task" && before.key === taskKey(place.agent, place.id) && stateOf(before.key) === null) {
      const title = apart(before.title) || t("Ohne Titel");
      toast(rescueDraft(before.key) ? t("„{title}“ ist nicht mehr in der Liste. Dein Text steht jetzt hier.", { title }) : t("„{title}“ ist nicht mehr in der Liste.", { title }));
    }
  }, [lost, task, place, stateOf, toast]);
  // The same for a text in a conversation nobody is looking at: without its row there would be no way back to it.
  useEffect(() => {
    if (lost) return;
    for (const key of drafts.keys()) {
      if (key === newTask || tasks.some((one) => one.key === key) || !snapshot[key.startsWith("codex:") ? "codex" : "claude"].sessions.length) continue;
      if (rescueDraft(key)) toast(t("Ein Gespräch ist nicht mehr in der Liste. Dein angefangener Text steht jetzt bei „Neue Aufgabe“."));
    }
  }, [lost, tasks, drafts, snapshot, toast]);

  const waits = tasks.some((one) => one.state === "asks" && one !== task);
  const listButton = <button ref={toList} type="button" className="ki-round ki-to-list" aria-label={waits ? t("Alle Aufgaben, eine wartet auf dich") : t("Alle Aufgaben")} onClick={() => setListing(true)}><PanelLeft size={21} aria-hidden="true" />{waits && <i aria-hidden="true" />}</button>;
  const head = (name: ReactNode, sub: ReactNode, extra?: ReactNode) => <header className="ki-head">{listButton}<div className="ki-head-text"><h2 ref={title} tabIndex={-1}>{name}</h2>{sub && <p>{sub}</p>}</div>{extra}</header>;
  return <div className="ki" ref={root} data-listing={listing || undefined}
    onKeyDown={(event) => { if (event.key === "Escape" && listing) { event.stopPropagation(); setListing(false); window.setTimeout(() => toList.current?.focus(), 0); } }}>
    <Rail tasks={tasks} loose={looseRequests(tasks, requests)} place={place} now={now} listing={listing} stateOf={stateOf} onTakeBack={undo} onRequest={onRequest}
      onPlace={go} onBack={() => { setListing(false); window.setTimeout(() => toList.current?.focus(), 0); }} />
    <section className="ki-sheet" data-place={place.kind} aria-label={t("KI-Center")}>
      {task && !lost ? <TaskSheet key={task.key} task={task} now={now} head={head} onRequest={onRequest} onOpen={openTask} onRemove={() => removeTask(task)} />
        : place.kind === "agent" ? <>{head(agentNames[place.agent], <AboutLine agent={place.agent} />)}<AgentPage key={place.agent} agent={place.agent} onNew={() => { chooseAgent(place.agent); go({ kind: "new" }); }} /></>
        : <NewTask agent={agent} head={head} tasks={tasks} last={last} onAgent={chooseAgent} onLast={setLast} onOpen={openTask} />}
    </section>
  </div>;
}

function AboutLine({ agent }: { agent: Agent }) {
  const snapshot = useSnapshotOf("codex", "claude"), { word, version } = connectionView(agent, snapshot[agent]);
  return version ? t("{state}, Version {version}", { state: word, version }) : word;
}

/** One conversation: its headline, what was said, and the dock. */
function TaskSheet({ task, now, head, onRequest, onOpen, onRemove }: {
  task: Task; now: number; head: (name: ReactNode, sub: ReactNode, extra?: ReactNode) => ReactNode;
  onRequest: (key: string) => void; onOpen: (agent: Agent, id: string) => void; onRemove: () => void;
}) {
  const snapshot = useSnapshotOf("codex", "claude"), state = snapshot[task.agent], talk = useConversation(task), hour12 = useHour12(), { session } = task;
  const sender = useSend(onOpen, task.key), { send, busy, problem } = sender, chosen = useMemory((memory) => memory.chosen.get(task.key));
  // "Erneut versuchen" sends what did not work: the task the agent refused, else the last one of the conversation – unless
  // that one has its answer (Codex says "error" for a turn that never began and "failed" for one that did). While something is
  // written in the field, that is what goes next.
  const refused = useMemory((memory) => memory.refused.get(task.key)), draft = useDraft(task.key).trim();
  const asked = refused?.task ?? (task.agent === "codex" && session.status === "error" && talk.answered ? undefined : talk.turns.filter((turn) => turn.who === "you").at(-1)?.text);
  const again = asked && !draft && !busy && !talk.working && (task.kind === "own" || task.kind === "saved") && agentReady(state)
    ? () => void send({ agent: task.agent, text: asked, cwd: session.cwd, sessionId: task.id, turns: session.turnCount, choice: askedFor(choiceFor(task.agent, state, chosen ?? keptChoice(session))), draft: `${task.key} again` }) : undefined;
  const folder = cleanLine(session.cwd), when = task.at !== null && task.state !== "works" && task.state !== "asks" ? longTime(task.at, now, hour12) : "";
  return <>
    {head(<bdi>{task.title || t("Ohne Titel")}</bdi>, [folder ? t("{agent} in {folder}", { agent: agentName[task.agent], folder: apart(folder) }) : agentName[task.agent], when].filter(Boolean).join(", "), <>
      {removable(task) && <button type="button" className="ki-btn ki-quiet ki-remove" title={t("Von der Liste nehmen")} onClick={onRemove}><Trash2 size={19} aria-hidden="true" /><span>{t("Entfernen")}</span></button>}
      <Details task={task} now={now} /></>)}
    <Talk task={task} talk={refused && !draft && !talk.working ? { ...talk, turns: [...talk.turns, { who: "you", text: refused.task }] } : talk} onAgain={again} />
    <footer className="ki-dock" {...dockFrame()}><Trouble problem={problem} /><Dock task={task} now={now} onRequest={onRequest} sender={sender} />{(agentReady(state) || state.limits) && <LimitsLine agent={task.agent} />}</footer>
    <ErrorBoundary fallback={() => null}><Announcer task={task} answer={talk.turns.at(-1)?.who === "agent" ? talk.turns.at(-1)!.text : ""} /></ErrorBoundary>
  </>;
}

/** Tells a screen reader how the conversation stands when that changes – never the words of an answer as they come, only the
 * beginning of the finished one. */
function Announcer({ task, answer }: { task: Task; answer: string }) {
  const [said, setSaid] = useState(""), before = useRef(task.state), agent = agentName[task.agent];
  useEffect(() => {
    if (before.current === task.state) return;
    before.current = task.state;
    const first = parseAnswer(answer.slice(0, 2_000)).find((block) => block.kind === "text"), words = first?.kind === "text" ? plainOf(parseInline(first.text)).replace(/\s+/g, " ") : "";
    setSaid(task.state === "works" ? t("{agent} arbeitet", { agent }) : task.state === "asks" ? t("{agent} wartet auf dich", { agent })
      : task.state === "failed" ? t("{agent} hat die Aufgabe nicht geschafft", { agent }) : task.state === "stopped" ? t("Diese Aufgabe wurde abgebrochen.")
      : `${t("{agent} ist fertig", { agent })}. ${words.length > 160 ? `${words.slice(0, 160)}…` : words}`);
  }, [task.state, agent, answer]);
  return <p className="sr-only" role="status">{said}</p>;
}

/** The keyboard's place, when what had it goes away because it has done its work ("Senden", "Aufgabe abbrechen",
 * "Rückgängig"): the next step in the dock, or the row that came for it in the list. Otherwise the next Tab would begin at the
 * top of the window. Where the person put it by themselves it is never touched. */
function useKeptFocus(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const box = root.current;
    if (!box) return;
    let held: { on: HTMLElement; row: string | null | undefined } | null = null;
    const hold = (on: HTMLElement) => { held = { on, row: on.closest(".ki-tasks") ? on.closest<HTMLElement>("[data-key]")?.dataset.key ?? null : undefined }; };
    const into = (event: FocusEvent) => hold(event.target as HTMLElement);
    // The field of a new task takes the focus as it comes up, before anybody listens here.
    if (document.activeElement instanceof HTMLElement && box.contains(document.activeElement)) hold(document.activeElement);
    // Still there a moment later: the person has left it.
    const out = () => { const one = held; window.setTimeout(() => { if (held === one && one?.on.isConnected && document.activeElement !== one.on) held = null; }, 0); };
    const watch = new MutationObserver(() => {
      if (!held || held.on.isConnected) return;
      const { row } = held, free = !document.activeElement || document.activeElement === document.body;
      held = null;
      if (!free) return;
      const rows = row === undefined ? [] : [...box.querySelectorAll<HTMLElement>(".ki-task")];
      (rows.find((one) => one.dataset.key === row) ?? rows.find((one) => one.getAttribute("aria-current")) ?? rows[0] ?? box.querySelector<HTMLElement>(".ki-dock") ?? box.querySelector<HTMLElement>(".ki-head h2"))?.focus({ preventScroll: true });
    });
    box.addEventListener("focusin", into);
    box.addEventListener("focusout", out);
    watch.observe(box, { childList: true, subtree: true });
    return () => { watch.disconnect(); box.removeEventListener("focusin", into); box.removeEventListener("focusout", out); };
  }, [root]);
}

/** Tells the page how high the dock is: messages and the pill for a waiting request stand above it (center.css). */
function useDockHeight(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const { dataset, style } = document.documentElement;
    dataset.ki = "";
    const read = () => { const dock = root.current?.querySelector<HTMLElement>(".ki-dock"); style.setProperty("--ki-dock", `${dock ? Math.round(window.innerHeight - dock.getBoundingClientRect().top) : 10}px`); };
    const watch = new ResizeObserver(read), changes = new MutationObserver(() => { watch.disconnect(); const dock = root.current?.querySelector(".ki-dock"); if (dock) watch.observe(dock); read(); });
    if (root.current) changes.observe(root.current.querySelector(".ki-sheet")!, { childList: true, subtree: false });
    const dock = root.current?.querySelector(".ki-dock");
    if (dock) watch.observe(dock);
    read();
    return () => { watch.disconnect(); changes.disconnect(); delete dataset.ki; style.removeProperty("--ki-dock"); };
  }, [root]);
}

/** The part of the window an on-screen keyboard leaves free, where the browser says so: everything stands in it, the field
 * and its button included. */
function useKeyboardRoom(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const view = window.visualViewport, frame = root.current?.closest<HTMLElement>(".ki-dialog");
    if (!view || !frame) return;
    const follow = () => {
      const covered = Math.abs(view.scale - 1) < .02 && window.innerHeight - view.height > 80;
      frame.style.height = covered ? `${Math.round(view.height)}px` : "";
      frame.style.translate = covered ? `0 ${Math.round(view.offsetTop)}px` : "";
    };
    follow();
    view.addEventListener("resize", follow);
    view.addEventListener("scroll", follow);
    return () => { view.removeEventListener("resize", follow); view.removeEventListener("scroll", follow); };
  }, [root]);
}
