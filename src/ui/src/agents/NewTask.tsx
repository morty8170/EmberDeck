import "../locales/en-center";
// A new task: what is to be done, by whom, in which folder, how. The field has the most room, the start is always in view.
// The text stays when the window closes or another task is looked at (memory.ts); the choices of last time are chosen again.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Folder, FolderOpen, Keyboard, LoaderCircle, Play } from "lucide-react";
import { agentReady, agentSetup } from "../agentStatus";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { lastInputWasTouch } from "../inputKind";
import { t, tIn } from "../i18n";
import { useRadioGroup } from "../radioGroup";
import { AgentConnection } from "./AgentConnection";
import { askedFor, choiceFor, modelChoices, type LastChoice } from "./choices";
import { dockFrame, Trouble } from "./Dock";
import { LimitsLine } from "./Limits";
import { keepDraft, newTask, useDraft } from "./memory";
import { Chips, Pick, Pop } from "./parts";
import { starters } from "./starters";
import { cleanLine } from "./plainText";
import { agentName, agents, folderLabels, recentFolders, sameFolder, type Agent, type Task } from "./tasks";
import { longestTask, useSend } from "./useSend";

/** Folders beside "Anderer Ordner"; the others are in its list. */
const inReach = 3, inList = 12;
/** A whole path of this PC or of a network share. */
const isPath = (text: string) => /^(?:[a-z]:[\\/]|\\\\[^\\/]+[\\/])/i.test(text.trim());

/** Who does it, in the sheet's head. */
const AgentChoice = ({ agent, onChange }: { agent: Agent; onChange: (agent: Agent) => void }) =>
  <Chips className="ki-who" label={t("Wer soll es machen?")} options={agents.map((id) => ({ id, label: agentName[id] }))} value={agent} onChange={onChange} />;

export function NewTask({ agent, head, tasks, last, onAgent, onLast, onOpen }: {
  agent: Agent;
  /** The sheet's head: headline, line below, controls. */
  head: (name: ReactNode, sub: ReactNode, extra?: ReactNode) => ReactNode;
  tasks: readonly Task[];
  last: LastChoice;
  onAgent: (agent: Agent) => void;
  onLast: (last: LastChoice) => void;
  onOpen: (agent: Agent, id: string) => void;
}) {
  const fieldId = useId(), who = <AgentChoice agent={agent} onChange={onAgent} />;
  const { run } = useDeckActions(), state = useSnapshot((s) => s[agent]), ready = agentReady(state);
  const text = useDraft(newTask), field = useRef<HTMLTextAreaElement>(null);
  const folders = recentFolders(tasks, last.folder ? [last.folder] : []), folder = last.folder ?? folders[0] ?? "";
  const choice = choiceFor(agent, state, { model: last.model?.[agent], effort: last.effort?.[agent] });
  const terminal = agent === "claude" && last.terminal === true;
  const { send, busy, problem, setProblem } = useSend(onOpen, newTask);
  // A finger would bring up the on-screen keyboard over half of the window: it opens when somebody asks for it.
  useEffect(() => { if (!lastInputWasTouch()) field.current?.focus({ preventScroll: true }); }, []);

  const start = () => {
    if (busy) return;
    if (!text.trim()) { setProblem({ text: t("Schreib zuerst, was zu tun ist.") }); field.current?.focus(); return; }
    if (!folder) { setProblem({ folder: true, text: t("Wähle zuerst einen Projektordner.") }); return; }
    void send({ agent, text, cwd: folder, choice: askedFor(choice), terminal, draft: newTask });
  };
  const chooseFolder = (path: string) => { setProblem(null); onLast({ ...last, folder: path }); };
  const pickFolder = async () => { const path = await run("project.pick"); if (path) chooseFolder(path); return !!path; };
  const keep = (part: "model" | "effort", id: string) => onLast({ ...last, [part]: { ...last[part], [agent]: id } });

  // Not ready yet: the whole page shows the way there – unless something is written already or it only takes a moment. A field
  // somebody has written in stays, also when they clear it to write something else.
  const writing = useRef<Agent | null>(null);
  if (text) writing.current = agent; else if (ready) writing.current = null;
  if (!ready && writing.current !== agent && agentSetup(state) !== "checking") return <>{head(t("Neue Aufgabe"), null, who)}<div className="ki-page"><AgentConnection key={agent} agent={agent} look="page" /></div></>;
  return <>
    {head(<label htmlFor={fieldId}>{t("Was soll {agent} tun?", { agent: agentName[agent] })}</label>, null, who)}
    <div className="ki-write">
      <div className="ki-write-box">
        <textarea id={fieldId} ref={field} value={text} maxLength={longestTask} placeholder={t("Beschreib es so, wie du es einem Menschen erklären würdest.")}
          onChange={(event) => { keepDraft(newTask, event.target.value); if (problem && !problem.folder) setProblem(null); }}
          onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); if (ready) start(); } }} />
        {!text && <div className="ki-starters" role="group" aria-label={t("Anfangen, ohne zu tippen")}>{starters().map((one) => <button key={one.label} type="button" className="ki-btn" onClick={() => { keepDraft(newTask, one.text); setProblem(null); field.current?.focus({ preventScroll: true }); }}>{one.label}</button>)}</div>}
        <button type="button" className="ki-btn ki-keys" aria-label={t("Tastatur öffnen")} onMouseDown={(event) => event.preventDefault()} onClick={() => { field.current?.focus(); void run("system.keyboard"); }}><Keyboard size={20} aria-hidden="true" /><span>{t("Tastatur")}</span></button>
      </div>
      {ready && <div className="ki-setup" data-groups={1 + (choice.efforts ? 1 : 0) + (agent === "claude" ? 1 : 0)}>
        <Folders folders={folders} folder={folder} wrong={!!problem?.folder} onChoose={chooseFolder} onPick={pickFolder} />
        <Group title={t("Modell")}><Pick label={t("Modell")} options={modelChoices(agent, state)} value={choice.model} onChange={(id) => keep("model", id)} /></Group>
        {choice.efforts && <Group title={t("Gründlichkeit")}><Pick label={t("Gründlichkeit")} options={choice.efforts.options} value={choice.effort} onChange={(id) => keep("effort", id)} /></Group>}
        {agent === "claude" && <Group title={t("Ort")}><Pick label={t("Ort")} options={[{ id: "here", label: t("Hier"), detail: t("Du siehst die Antworten im KI-Center.") }, { id: "terminal", label: t("Im Terminal"), detail: t("Claude Code öffnet ein eigenes Fenster. Dort schreibst du auch weiter.") }]} value={terminal ? "terminal" : "here"} onChange={(id) => onLast({ ...last, terminal: id === "terminal" })} /></Group>}
      </div>}
    </div>
    <footer className="ki-dock ki-start" {...dockFrame()}>
      {ready ? <>
        {problem ? <Trouble problem={problem} /> : <LimitsLine agent={agent} />}
        <button type="button" className="primary-button ki-btn ki-main" aria-disabled={!text.trim() || !folder || busy || undefined} title={t("Strg+Eingabe")} onClick={start}>
          {busy ? <LoaderCircle size={18} className="spin" aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}<span>{terminal ? t("Im Terminal starten") : t("Aufgabe starten")}</span></button>
      </> : <AgentConnection key={agent} agent={agent} look="dock" />}
    </footer>
  </>;
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => <div className="ki-group-box"><div className="ki-legend" aria-hidden="true">{title}</div>{children}</div>;

function Folders({ folders, folder, wrong, onChoose, onPick }: { folders: readonly string[]; folder: string; wrong: boolean; onChoose: (path: string) => void; onPick: () => Promise<boolean> }) {
  // The chosen one stays where it stands while it is among the first; one from the list comes in front.
  const [order, setOrder] = useState(folders), known = [...order, ...folders.filter((path) => !order.some((one) => sameFolder(one, path)))];
  const at = known.findIndex((path) => sameFolder(path, folder)), all = at >= inReach ? [known[at], ...known.filter((_, i) => i !== at)] : known;
  if (at >= inReach) setOrder(all);
  const near = all.slice(0, inReach), labels = folderLabels(near), radios = useRadioGroup(near, near.find((path) => sameFolder(path, folder)));
  const opener = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false);
  return <div className="ki-group-box ki-folders" data-wrong={wrong ? (folder ? "chosen" : "none") : undefined}>
    <div className="ki-legend"><span aria-hidden="true">{t("Projektordner")}</span>{folder && <small title={cleanLine(folder)}>{cleanLine(folder)}</small>}</div>
    <div className="ki-folder-row" data-count={near.length + 1}>
      {near.length > 0 && <div className="ki-folder-choices" role="radiogroup" aria-label={t("Projektordner")} onKeyDown={radios.onKeyDown}>
        {near.map((path, index) => <button key={path} type="button" className="ki-folder" role="radio" aria-checked={sameFolder(path, folder)} title={cleanLine(path)} tabIndex={radios.tabIndex(index)} onClick={() => onChoose(path)}><Folder size={20} aria-hidden="true" /><span><bdi>{cleanLine(labels[index])}</bdi></span></button>)}
      </div>}
      {near.length ? <button ref={opener} type="button" className="ki-folder" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><FolderOpen size={20} aria-hidden="true" /><span>{tIn("agents", "Anderer Ordner")}</span></button>
        : <><button type="button" className="ki-folder" onClick={() => void onPick()}><FolderOpen size={20} aria-hidden="true" /><span>{t("Ordner wählen")}</span></button>
          <button ref={opener} type="button" className="ki-folder" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><span>{t("Pfad eingeben")}</span></button></>}
    </div>
    <Pop open={open} anchor={opener} placement="top" label={tIn("agents", "Anderer Ordner")} onClose={() => setOpen(false)}>
      <OtherFolder more={all.slice(inReach, inList)} onChoose={(path) => { onChoose(path); setOpen(false); }} onPick={async () => { if (await onPick()) setOpen(false); }} />
    </Pop>
  </div>;
}

function OtherFolder({ more, onChoose, onPick }: { more: readonly string[]; onChoose: (path: string) => void; onPick: () => Promise<void> }) {
  const [path, setPath] = useState(""), [wrong, setWrong] = useState(false), id = useId(), labels = folderLabels(more);
  const take = () => { if (isPath(path)) onChoose(path.trim()); else setWrong(true); };
  return <>
    <button type="button" className="ki-btn ki-wide" data-autofocus onClick={() => void onPick()}><FolderOpen size={20} aria-hidden="true" />{t("Ordner wählen")}</button>
    {/* The field comes before the list: with an on-screen keyboard only the panel's upper part is left. */}
    <label className="ki-path" htmlFor={id}><h3>{t("Pfad eingeben")}</h3></label>
    <div className="ki-path-row"><input id={id} type="text" value={path} placeholder={t("C:\\Projekt")} spellCheck={false} autoComplete="off" aria-invalid={wrong || undefined} aria-describedby={wrong ? `${id}-wrong` : undefined}
      onChange={(event) => { setPath(event.target.value); setWrong(false); }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); take(); } }} />
      <button type="button" className="ki-btn" aria-disabled={!path.trim() || undefined} onClick={take}>{t("Übernehmen")}</button></div>
    {wrong && <p className="ki-problem" id={`${id}-wrong`} role="alert">{t("Bitte den ganzen Pfad, zum Beispiel C:\\Projekte\\Wetter.")}</p>}
    {more.length > 0 && <><h3>{t("Zuletzt benutzt")}</h3><div className="ki-options">{more.map((one, index) => <button key={one} type="button" title={cleanLine(one)} onClick={() => onChoose(one)}><span><strong><bdi>{cleanLine(labels[index])}</bdi></strong><small><bdi>{cleanLine(one)}</bdi></small></span></button>)}</div></>}
  </>;
}
