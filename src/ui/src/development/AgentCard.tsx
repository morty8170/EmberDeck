import "../locales/en-development";
import "../locales/en-development-pc";
import "../locales/en-agent-connection";
import "../locales/en-center";
import "../locales/en-claude-options";
// An agent on the PC, as large as its place allows: what runs, for how long, what it does right now and the last thing it said, its
// plan, its limits; a request that waits is warm and has the button to the approval dialog, which stays the only place to answer.
// The same card stands on the Development page and on a dashboard (widgets/AgentPanel.tsx); cardPlan.ts shares the room. A tap
// opens the KI-Center at exactly the task that is shown. The PC's alone: a phone or tablet has remote/AgentOverview.tsx.
import "./head.css";
import "./agentCard.css";
import { Fragment, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { Eye, LoaderCircle, type LucideIcon } from "lucide-react";
import { describeRequest } from "../AgentDialogs";
import { claudeLimitsNote, claudeProbeStatus, forecastText, limitForecast, limitsFreshness, limitsMissing, limitWindows } from "../agentLimits";
import { agentSetup, type AgentName } from "../agentStatus";
import { StateMark } from "../agents/AgentState";
import { connectionView } from "../agents/connection";
import { openAgentCenter, openClaudeSwitch, openRequest, showsRequest } from "../agents/open";
import { apart, cleanLine } from "../agents/plainText";
import { folderName, type Task } from "../agents/tasks";
import { askKind, doingWords, longTime } from "../agents/words";
import { saidAt } from "../clock/clockTime";
import { useHour12 } from "../clock/useHour12";
import { useProfile, useSnapshot } from "../DeckContext";
import { revealHidden } from "../externalApproval";
import { t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import { emWidth } from "../textWidth";
import type { PendingRequest } from "../types";
import { RateLimit, resetText } from "../widgets/RateLimit";
import { px, usePanelRoom } from "../widgets/panelRoom";
import { cardPlan, type CardTexts } from "./cardPlan";
import { agentIcon } from "./icons";
import { shortName, type Now } from "./now";
import { lastWords, planOf } from "./said";
import { lastWordsOf, restWords, sinceShort, unseenWords } from "./words";

/** A button of the card; `main`: the one filled in the accent. `node`: one that draws itself (the focus timer). */
export interface CardButton { label: string; icon?: LucideIcon; main?: boolean; run?: () => void; node?: ReactNode; /** It opens exactly this request (shell/RequestNotice.tsx). */ request?: string }

/** What Claude does elsewhere is not shown here: the way to the switch that shows it. */
const showElsewhere = (): CardButton => ({ label: t("Gespräche hier zeigen"), icon: Eye, run: openClaudeSwitch });

/** The question of a request, in words; the whole of it with its safeguards is the approval dialog's. */
function askWords(agent: string, request: PendingRequest): { question: string; code: string } {
  const kind = askKind(request), about = describeRequest(request), code = kind !== "question" && about?.detail ? revealHidden(about.detail).text : "";
  switch (kind) {
    case "command": return { question: t("Darf {agent} das ausführen?", { agent }), code };
    case "files": return { question: t("Darf {agent} das ändern?", { agent }), code };
    case "web": return { question: t("Darf {agent} das im Internet abrufen?", { agent }), code };
    case "question": return { question: t("{agent} hat eine Frage an dich", { agent }), code: "" };
    case "tool": return { question: t("Darf {agent} das tun?", { agent }), code: about ? cleanLine(about.title) : "" };
  }
}

export interface AgentCardProps {
  agent: AgentName;
  now: Now;
  /** The time on the PC that everything is counted to. */
  at: number;
  /** The task somebody pinned to a card: it stands there also when it is done. */
  pinned?: Task | null;
  /** At the end of the first line, in place of how long it has been running. */
  head?: ReactNode;
  /** What can be done while nothing waits. */
  buttons?: CardButton[];
  /** The name the person gave the card. */
  title?: string;
  /** On the Development page: the buttons come before the limits. */
  page?: boolean;
  heading?: "h2" | "h3";
}

export function AgentCard({ agent, now, at, pinned, head, buttons, title: named, page = false, heading: Heading = "h2" }: AgentCardProps) {
  const root = useRef<HTMLDivElement>(null), room = usePanelRoom(root), em = useMemo(() => emWidth(600, 20), []);
  const state = useSnapshot((s) => s[agent]), auto = useProfile().settings.claudeLimitsAuto === true, hour12 = useHour12(), name = shortName[agent], Icon = agentIcon[agent];
  const setup = agentSetup(state), { mood } = now, task = now.task ?? pinned ?? null, plan = mood === "works" ? planOf(now.task) : null;
  const works = mood === "works" || mood === "asks", project = task && works ? apart(folderName(task.cwd)) : "", since = sinceShort(now.since, at);
  // (A session in a terminal that has been quiet for a while: only when something was heard of it last.)
  const more = now.more > 0 ? t("+{n} weitere", { n: now.more }) : "", quiet = now.heard === null ? "" : t("zuletzt {when} etwas gehört", { when: t("um {time}", { time: saidAt(now.heard, hour12) }) }), timed = !head && !!since && room.width >= 300;

  // What stands there large, and the line below it.
  const view = mood === "bad" && setup === "failed" ? connectionView(agent, state) : null;
  const title = works || pinned ? task?.title || (task && !task.id && project) || t("Ohne Titel") : mood === "rests" ? restWords(now) : view ? view.title
    : setup === "off" ? t("KI-Agenten sind ausgeschaltet") : setup === "installing" || setup === "signingIn" ? t("{agent} wird gerade eingerichtet", { agent: name }) : mood === "checking" ? t("Einen Moment …") : t("{agent} ist nicht eingerichtet", { agent: name });
  const last = now.last && (pinned ? { ...now.last, title: "" } : now.last);
  const sub = works ? [project === title ? "" : project, timed ? "" : since, quiet, more].filter(Boolean).join(", ") : mood === "rests" ? (last ? lastWordsOf(last, at, hour12, longTime) : "") : view ? view.problem ?? view.short : "";
  const request = mood === "asks" ? now.task?.request : undefined, ask = mood !== "asks" ? null : request ? askWords(name, request) : { question: now.soft ? t("{agent} wartet wohl im Terminal auf dich", { agent: name }) : t("{agent} wartet auf dich", { agent: name }), code: "" };
  const doing = mood !== "works" ? "" : plan?.step || (now.task?.session.status === "starting" ? t("Fängt gerade an") : doingWords(now.task?.session.step));
  // Not set up: what it is and what is missing, in the words of the settings. At rest: what nobody can see here.
  const unseen = mood === "rests" && !pinned ? now.unseen : null, intro = mood === "bad" && !view ? connectionView(agent, state).short : unseen ? unseenWords(agent) : "";
  const output = (now.task ?? pinned)?.session.output, said = useMemo(() => intro || (mood === "works" || (mood === "rests" && pinned) ? lastWords(output) : ""), [intro, mood, pinned, output]);

  // One main action, and only where there is one.
  const ways: CardButton[] = request ? [{ label: askKind(request) === "question" ? t("Frage beantworten") : t("Ansehen und entscheiden"), main: true, request: request.key, run: () => openRequest(request.key) }]
    : mood === "bad" ? (setup === "off" ? [] : [{ label: view || setup === "installing" || setup === "signingIn" ? t("Ansehen") : t("Einrichten"), run: () => openSettingsTab("agents") }])
    : mood === "rests" || mood === "works" ? buttons ?? [] : [];
  // (Beside the first one, before the ways to begin.)
  const shown = unseen === "off" ? [...ways.slice(0, 1), showElsewhere(), ...ways.slice(1)] : ways;

  // The limits, or why there are none; Claude's refresh by itself costs a little of the plan and is off until somebody wants it.
  const usable = mood !== "bad" && mood !== "checking", none = usable ? limitsMissing(agent, state) : null, windows = usable && !none ? limitWindows(agent, state) : [];
  const fresh = limitsFreshness(agent, state.limitsAt, hour12), old = windows.length > 0 && fresh.stale && fresh.at ? t("Stand {time}", { time: fresh.at }) : "";
  const canEnable = agent === "claude" && !!none && !auto && !state.limitsBlocked && !state.limitsProbing && setup === "ready";
  const missing = !none ? "" : canEnable ? t("Limits aktivieren") : agent === "claude" ? claudeProbeStatus(state) || (auto ? t("Warte auf Claude-Limits …") : none.text) : t("Limits: {text}", { text: none.text });
  const warnings = windows.flatMap(({ window }) => { const forecast = window && limitForecast(window, state.limitsAt); return forecast && forecast.kind !== "ok" ? [forecastText(forecast)!] : []; });
  const longest = (texts: readonly string[]) => texts.reduce((long, text) => (em(text) > em(long) ? text : long), "");
  const texts: CardTexts = { title, sub, doing, said, ask, step: plan ? (plan.at >= 0 ? t("Schritt {n} von {all}", { n: plan.at + 1, all: plan.all }) : t("Alle {all} Schritte fertig", { all: plan.all })) : "",
    buttons: shown.map((button) => button.label), first: page || !!request, windows: windows.length, missing, reset: longest(windows.map(({ window }) => resetText(window, hour12))), warn: longest(warnings), age: old };
  // Where there is room for one button only, the way to the switch stands beside it as its sign alone.
  const whole = cardPlan(room, texts, em), brief = unseen === "off" && shown.length > 1 && whole.buttons === 1 ? cardPlan(room, { ...texts, buttons: [texts.buttons[0], ""] }, em) : whole;
  const sign = whole.buttons === 1 && brief.buttons === 2, fit = sign ? brief : whole, has = (n: number, part: ReactNode) => (n > 0 ? part : null);

  const open = () => (setup === "ready" || works ? openAgentCenter(task ? { agent, ...(task.id ? { session: task.id } : {}) } : { agent, fresh: true }) : openSettingsTab("agents"));
  const steps = plan && <span className="dev-steps" aria-hidden="true">{Array.from({ length: Math.min(plan.all, 24) }, (_, i) => { const step = Math.floor(i * plan.all / Math.min(plan.all, 24)); return <i key={i} data-step={plan.at < 0 || step < plan.at ? "done" : step === plan.at ? "now" : undefined} />; })}</span>;
  return <div ref={root} className="dev-card" data-look={fit.look} data-tall={fit.tall || undefined} data-mood={mood} data-soft={now.soft || undefined}
    style={{ "--name": px(fit.name), "--title": px(fit.title), "--doing": px(fit.doing), "--text": px(fit.text), "--small": px(fit.small), "--value": px(fit.value), "--bar": px(fit.bar), "--button": px(fit.button), "--gap": px(fit.gap), "--near": px(fit.near), "--side": px(fit.side), "--windows": Math.max(1, windows.length) } as CSSProperties}>
    <div className="dev-card-head">
      {fit.tall ? <span className="dev-tile" aria-hidden="true"><Icon size={24} /></span> : <Icon className="dev-card-sign" size={20} aria-hidden="true" />}
      <span className="dev-card-name"><strong title={named}>{named || name}</strong><StateMark tone={now.tone} word={now.word} live /></span>
      {timed && <time className="dev-card-time">{since}</time>}{head}
    </div>
    <div className="dev-card-main">
      {(fit.lines > 0 || fit.look === "line") && <Heading className="dev-card-title" style={{ "--lines": Math.max(1, fit.lines) } as CSSProperties}>
        <button type="button" className="dev-title" title={title} onClick={open}><bdi>{title}</bdi></button></Heading>}
      {has(fit.sub, <p className="dev-card-sub" title={sub}>{sub}</p>)}
      {ask && has(fit.question, <strong className="dev-card-question">{ask.question}</strong>)}
      {ask?.code && has(fit.code, <code className="dev-card-code" title={ask.code} style={{ "--lines": fit.code } as CSSProperties}><span>{ask.code}</span></code>)}
      {doing && has(fit.does, <p className="dev-card-doing" data-steps={fit.step || undefined}>{fit.step > 0 && steps}<LoaderCircle size={20} className="spin" aria-hidden="true" /><span title={doing}>{doing}</span></p>)}
      {texts.step && has(fit.step, <small className="dev-card-step">{texts.step}</small>)}
      {said && has(fit.said, <p className="dev-card-said" title={said} style={{ "--lines": fit.said } as CSSProperties}><bdi>{said}</bdi></p>)}
      {request && fit.look === "line" && <div className="dev-card-buttons"><button type="button" className="primary-button" {...showsRequest(request.key)} aria-label={shown[0].label} onClick={shown[0].run}>{t("Ansehen")}</button></div>}
      {has(fit.buttons, <div className="dev-card-buttons">{shown.slice(0, fit.buttons).map((button, i) => button.node ? <Fragment key={button.label}>{button.node}</Fragment>
        : <button key={button.label} type="button" {...(button.request ? showsRequest(button.request) : {})} className={button.main ? "primary-button" : "secondary-button"} onClick={button.run} {...(sign && i === 1 ? { "aria-label": button.label, title: button.label } : {})}>{button.icon && <button.icon size={20} aria-hidden="true" />}{sign && i === 1 ? null : button.label}</button>)}</div>)}
    </div>
    {fit.limits > 0 && <div className="dev-card-limits" data-limits={fit.limits} data-old={!!old || undefined} title={old || (agent === "claude" && !none ? claudeLimitsNote(state.limitsAt, auto, hour12) ?? undefined : undefined)} role="group" aria-label={t("{name} Nutzungslimits", { name })}>
      {windows.map(({ key, window, label }) => <RateLimit key={key} window={window} at={state.limitsAt} label={label} />)}
      {canEnable ? <button type="button" className="dev-card-missing" onClick={() => openSettingsTab("agents")}>{missing}</button> : missing && <p className="dev-card-missing">{missing}</p>}
      {old && fit.age > 0 && <small className="limits-age">{old}</small>}
    </div>}
  </div>;
}
