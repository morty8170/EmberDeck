import "../locales/en-center";
// Below a conversation, always at the same place: the next step. A request that waits, what the agent is doing (with its plan
// and the way to stop it), the field to go on writing, or why nothing can be written here.
import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronUp, Circle, Eye, Keyboard, LoaderCircle, SendHorizontal, ShieldAlert, SlidersHorizontal, Square, TriangleAlert } from "lucide-react";
import { describeRequest } from "../AgentDialogs";
import { agentReady } from "../agentStatus";
import { useArmed } from "../armed";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { revealHidden } from "../externalApproval";
import { t } from "../i18n";
import { showsRequest } from "./open";
import type { PendingRequest } from "../types";
import { AgentConnection } from "./AgentConnection";
import { askedFor, choiceFor, keptChoice, modelChoices } from "./choices";
import { keepChoice, keepDraft, useDraft, useMemory } from "./memory";
import { Pick, Pop } from "./parts";
import { apart, cleanLine } from "./plainText";
import { agentName, isWorking, type Task } from "./tasks";
import { longestTask, type Problem, type Sender } from "./useSend";
import { askKind, askTitle, doingWords, sinceWords } from "./words";

/** The dock can take the keyboard's place when the button that had it has done its work (Center.tsx, useKeptFocus). */
export const dockFrame = () => ({ role: "group", tabIndex: -1, "aria-label": t("Nächster Schritt") });

export function Dock({ task, now, onRequest, sender }: { task: Task; now: number; onRequest: (key: string) => void; sender: Sender }) {
  const ready = useSnapshot((s) => agentReady(s[task.agent])), name = agentName[task.agent];
  if (task.request) return <Ask task={task} request={task.request} onRequest={onRequest} />;
  // "ended": the window is closed (or the session in it was left). Until then it goes on there, whatever its last turn did.
  const ended = task.session.status === "ended";
  if (task.kind === "terminal") return ended ? <Note title={t("Das Fenster dieser Aufgabe ist zu")} text={t("Damit ist sie beendet. Zum Weitermachen gib eine neue Aufgabe.")} />
    : isWorking(task.session.status) ? <Note title={t("Diese Aufgabe läuft in einem eigenen Fenster von Claude Code")} text={t("Schreib dort weiter. Fragen beantwortest du auch dort.")} />
    : <Note title={t("Diese Aufgabe hat ein eigenes Fenster von Claude Code")} text={t("Schreib dort weiter. Entfernen kannst du sie hier, sobald das Fenster zu ist.")} />;
  if (task.kind === "watched") return <Note asks={task.state === "asks"} title={task.state === "asks" ? t("{agent} wartet im Terminal auf dich", { agent: name }) : ended ? t("Dieses Gespräch im Terminal oder im Editor ist zu Ende") : t("Dieses Gespräch läuft im Terminal oder im Editor")}
    text={t("EmberDeck hat es nicht begonnen und zeigt es nur. Antworten kannst du dort, wo du es angefangen hast.")} />;
  if (isWorking(task.session.status)) return <Work task={task} now={now} />;
  if (!ready) return <AgentConnection agent={task.agent} look="dock" />;
  return <Compose task={task} sender={sender} />;
}

/** The button that ends the running task; it waits until the agent has really stopped. It comes up where "Senden" and "Aufgabe
 * starten" were a moment ago: a double tap on those must not end what it has just begun, so it counts only a moment later. */
function Stop({ task, quiet = false }: { task: Task; quiet?: boolean }) {
  const { run } = useDeckActions(), [stopping, setStopping] = useState(false), armed = useArmed();
  const stop = async () => {
    if (stopping) return;
    setStopping(true);
    const done = await run(task.agent === "codex" ? "codex.interrupt" : "claude.interrupt", { sessionId: task.id });
    if (!done) setStopping(false);
  };
  return <button type="button" {...armed(() => void stop())} className={quiet ? "ki-btn ki-quiet" : "ki-btn ki-stop"} aria-disabled={stopping || undefined}>
    {stopping ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : !quiet && <Square size={16} fill="currentColor" aria-hidden="true" />}{stopping ? t("Wird abgebrochen …") : t("Aufgabe abbrechen")}</button>;
}

function Ask({ task, request, onRequest }: { task: Task; request: PendingRequest; onRequest: (key: string) => void }) {
  const kind = askKind(request), about = describeRequest(request), name = agentName[task.agent];
  // As in the approval dialog: what hides or turns the text stands there as a sign.
  const detail = kind === "question" ? null : about?.detail ? revealHidden(about.detail).text : null, reason = about?.reason ? apart(cleanLine(about.reason)) : "";
  return <div className="ki-box ki-ask" data-asking="" role="group" aria-label={askTitle(name, kind)}>
    <div className="ki-ask-head"><ShieldAlert size={26} aria-hidden="true" /><strong>{askTitle(name, kind)}</strong>
      <span>{[reason, t("{agent} wartet so lange.", { agent: name })].filter(Boolean).join(" ")}</span></div>
    {detail && <code>{detail}</code>}
    {task.kind === "own" && <Stop task={task} quiet />}
    <button type="button" {...showsRequest(request.key)} className="primary-button ki-btn ki-main" onClick={() => onRequest(request.key)}>{kind === "question" ? t("Frage beantworten") : t("Ansehen und entscheiden")}</button>
  </div>;
}

function Work({ task, now }: { task: Task; now: number }) {
  const { session } = task, plan = session.plan ?? [], listId = useId();
  const done = plan.filter((step) => step.status === "completed").length, running = plan.findIndex((step) => step.status === "inProgress");
  const at = running >= 0 ? running : done < plan.length ? done : -1, step = at >= 0 ? cleanLine(plan[at].step) : "";
  const [open, setOpen] = useState(false), list = useRef<HTMLOListElement>(null);
  // A long plan shows the step it is at.
  useEffect(() => {
    const box = list.current, current = box?.children[at] as HTMLElement | undefined;
    if (box && current) box.scrollTop = Math.max(0, current.offsetTop - box.offsetTop - box.clientHeight / 3);
  }, [at, plan.length, open]);
  const doing = session.status === "starting" ? t("Fängt gerade an") : doingWords(session.step);
  const since = session.turnStartedAt ? sinceWords(Date.parse(session.turnStartedAt), now) : "";
  const small = [plan.length ? (at >= 0 ? t("Schritt {n} von {all}", { n: at + 1, all: plan.length }) : t("Alle {all} Schritte fertig", { all: plan.length })) : "", since].filter(Boolean).join(", ");
  return <div className="ki-box ki-work" data-plan={plan.length ? "" : undefined} data-open={open || undefined}>
    {plan.length > 0 && <ol className="ki-steps" id={listId} ref={list} aria-label={t("Plan")}>
      {plan.map((one, i) => { const state = one.status === "completed" ? "done" : i === at ? "now" : "open"; return <li key={i} data-step={state} aria-current={state === "now" ? "step" : undefined}>
        {state === "done" ? <Check size={20} aria-label={t("Fertig")} /> : state === "now" ? <LoaderCircle size={20} className="spin" aria-hidden="true" /> : <Circle size={16} aria-label={t("offen")} />}<span><bdi>{cleanLine(one.step)}</bdi></span></li>; })}
    </ol>}
    <div className="ki-now"><strong><LoaderCircle size={18} className="spin" aria-hidden="true" />{step && <span className="ki-now-step"><bdi>{step}</bdi></span>}<span className="ki-now-doing">{doing}</span></strong>{small && <small>{small}</small>}</div>
    {plan.length > 0 && <button type="button" className="ki-btn ki-plan" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>{t("Plan")}<ChevronUp size={18} aria-hidden="true" /></button>}
    <Stop task={task} />
  </div>;
}

function Note({ title, text, asks = false }: { title: string; text: string; asks?: boolean }) {
  const Sign = asks ? ShieldAlert : Eye;
  return <div className="ki-box ki-note" data-asks={asks || undefined}><Sign size={24} aria-hidden="true" /><strong>{title}</strong><span>{text}</span></div>;
}

export function Trouble({ problem }: { problem: Problem | null }) {
  return problem && <p className="ki-problem" role="alert"><TriangleAlert size={18} aria-hidden="true" />{problem.text}</p>;
}

/** The field to go on with a conversation. */
function Compose({ task, sender: { send, busy } }: { task: Task; sender: Sender }) {
  const { run } = useDeckActions(), { agent, key, session } = task, state = useSnapshot((s) => s[agent]), name = agentName[agent];
  const text = useDraft(key), field = useRef<HTMLTextAreaElement>(null), id = useId();
  const chosen = useMemory((memory) => memory.chosen.get(key)), choice = choiceFor(agent, state, chosen ?? keptChoice(session));
  const saved = task.kind === "saved";
  const [options, setOptions] = useState(false), opener = useRef<HTMLButtonElement>(null);
  const submit = () => { if (text.trim() && !busy) void send({ agent, text, cwd: session.cwd, sessionId: task.id, turns: session.turnCount, choice: askedFor(choice), draft: key }); };
  const models = modelChoices(agent, state);
  return <>
    <div className="ki-box ki-compose">
      <label htmlFor={id}>{saved ? t("Gespeichertes Gespräch: {agent} macht in einer eigenen Kopie weiter, das alte bleibt, wie es ist", { agent: name }) : t("{agent} kennt dieses Gespräch und macht hier weiter", { agent: name })}</label>
      <textarea id={id} ref={field} rows={1} value={text} maxLength={longestTask} placeholder={t("Wie soll es weitergehen?")} onChange={(event) => keepDraft(key, event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); submit(); } }} />
      <button ref={opener} type="button" className="ki-btn ki-icon" aria-label={t("Modell und Gründlichkeit")} title={t("Modell und Gründlichkeit")} aria-haspopup="dialog" aria-expanded={options} onClick={() => setOptions(true)}><SlidersHorizontal size={21} aria-hidden="true" /></button>
      <button type="button" className="ki-btn ki-icon" aria-label={t("Tastatur öffnen")} title={t("Tastatur öffnen")} onMouseDown={(event) => event.preventDefault()} onClick={() => { field.current?.focus(); void run("system.keyboard"); }}><Keyboard size={22} aria-hidden="true" /></button>
      <button type="button" className="primary-button ki-btn ki-main" aria-disabled={!text.trim() || busy || undefined} title={t("Strg+Eingabe")} onClick={submit}>
        {busy ? <LoaderCircle size={19} className="spin" aria-hidden="true" /> : <SendHorizontal size={19} aria-hidden="true" />}<span>{saved ? t("Kopie fortsetzen") : t("Senden")}</span></button>
    </div>
    <Pop open={options} anchor={opener} placement="top" label={t("Modell und Gründlichkeit")} onClose={() => setOptions(false)}>
      <h3>{t("Modell")}</h3>
      <Pick label={t("Modell")} options={models} value={choice.model} onChange={(model) => keepChoice(key, { model, effort: choice.effort })} />
      {choice.efforts && <><h3>{t("Gründlichkeit")}</h3><Pick label={t("Gründlichkeit")} options={choice.efforts.options} value={choice.effort} onChange={(effort) => keepChoice(key, { model: choice.model, effort })} /></>}
      <p className="ki-hint">{t("Gilt für alles, was du in diesem Gespräch noch schickst.")}</p>
    </Pop>
  </>;
}
