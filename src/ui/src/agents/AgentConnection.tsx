import "../locales/en-agent-connection";
// The connection of one agent: what is missing and the ONE step that fixes it, in three looks from one table
// (connection.ts). "page" fills the KI-Center's sheet below its head, "card" stands in the settings and the first setup,
// "dock" takes the composer's place inside a conversation. The state always comes from the host's snapshot; a button only
// starts something, and what comes of it shows here by itself.
import "./connection.css";
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type ComponentType } from "react";
import { Bot, Check, Copy, Download, ExternalLink, LoaderCircle, LogIn, RefreshCw, Rocket, type LucideProps } from "lucide-react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { useDemand } from "../featureHooks";
import { openSettingsTab } from "../IntegrationGuide";
import { t } from "../i18n";
import { StateMark } from "./AgentState";
import { agentNames, connectionView, pathNames, type AgentName, type ConnectionAction, type ConnectionDeed, type ConnectionView } from "./connection";
import { openAgentCenter } from "./open";

/** The agents' own symbols (plain ones, no logos). */
export const agentIcons: Record<AgentName, ComponentType<LucideProps>> = { codex: Bot, claude: Rocket };
const deedIcons: Partial<Record<ConnectionDeed, ComponentType<LucideProps>>> = { install: Download, signIn: LogIn, openPage: ExternalLink, copyCode: Copy, check: RefreshCw };
/** How long "Kopiert" stands on the button. */
export const copiedMs = 2500;

/** Runs the buttons: one at a time, a second tap while one runs does nothing. What fails is said here, not in a toast. */
function useDeeds(agent: AgentName, view: ConnectionView) {
  const { run } = useDeckActions();
  const [busy, setBusy] = useState<ConnectionDeed | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  /** What a check found when nothing changed by it: without a word the tap would look lost. */
  const [found, setFound] = useState<string | null>(null);
  /** The deed that runs, by number; 0: none. */
  const running = useRef(0), count = useRef(0), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), copiedMs);
    return () => window.clearTimeout(timer);
  }, [copied]);
  // The host moved on: what failed before is no longer the question, and the new buttons count even if the answer to the
  // last one is still on its way.
  const place = `${agent} ${view.setup} ${view.code ?? ""}`;
  useEffect(() => { running.current = 0; setBusy(null); setFailed(null); setFound(null); setCopied(false); }, [place]);
  const start = async (deed: ConnectionDeed) => {
    if (running.current) return;
    if (deed === "openCenter") return openAgentCenter(agent);
    if (deed === "report") return openSettingsTab("report");
    const mine = running.current = ++count.current;
    setBusy(deed); setFailed(null); setFound(null);
    const options = { failed: (text: string) => { if (alive.current) setFailed(t(text)); } };
    try {
      if (deed === "install") await run("agents.install", { agent }, options);
      else if (deed === "check") {
        const now = await run("agents.check", { agent }, options);
        if (now?.setup === view.setup && alive.current) setFound(view.setup === "missing" ? t("{agent} ist noch nicht zu finden.", { agent: agentNames[agent] })
          : view.setup === "failed" ? t("Es klappt noch nicht.") : t("Noch keine neue Anmeldung gefunden."));
      }
      else if (deed === "copyCode") {
        try { await navigator.clipboard.writeText(view.code ?? ""); if (alive.current) setCopied(true); }
        catch { if (alive.current) setFailed(t("Kopieren ging nicht. Tipp den Code bitte im Browser ab.")); }
      }
      else if (agent === "claude") await (deed === "cancel" ? run("claude.login.cancel", {}, options) : run("claude.login", {}, options));
      else if (deed === "openPage") await run("codex.login.open", {}, options);
      else if (deed === "cancel") await run("codex.login.cancel", {}, options);
      else await run("codex.login", { way: deed === "signInCode" ? "code" : "browser" }, options);
    } finally {
      if (running.current === mine) {
        running.current = 0;
        if (alive.current) setBusy(null);
      }
    }
  };
  return { busy, failed, found, copied, start };
}

export function AgentConnection({ agent, look, inSetup = false, onReady }: {
  agent: AgentName;
  look: "page" | "card" | "dock";
  /** In the first setup, which lies above every other window: no button that opens one below it, and the filled button
   * stays the setup's own „Weiter“. */
  inSetup?: boolean;
  /** The agent has just become ready while this was shown (not when it was ready from the beginning). */
  onReady?: () => void;
}) {
  // While it is shown the host keeps looking, so a program installed or a sign-in made elsewhere shows up by itself.
  useDemand("agents");
  const state = useSnapshot((s) => s[agent]);
  const whole = connectionView(agent, state);
  // The KI-Center needs no way to itself (page, dock).
  const view = { ...whole, quiet: whole.quiet.filter(({ deed }) => deed === "openCenter" ? look === "card" && !inSetup : deed !== "report" || !inSetup) };
  const { busy, failed, found, copied, start } = useDeeds(agent, view);
  const root = useRef<HTMLElement>(null), heading = useRef<HTMLHeadingElement>(null), headingId = useId();
  const words = look === "dock" ? view.dock : { title: look === "card" ? agentNames[agent] : view.title, lead: look === "card" ? view.short : view.lead };

  const ready = view.setup === "ready", wasReady = useRef(ready);
  const tellReady = useRef(onReady);
  tellReady.current = onReady;
  useEffect(() => {
    if (ready && !wasReady.current) tellReady.current?.();
    wasReady.current = ready;
  }, [ready]);

  // The state can change while nobody touches anything (the browser sign-in ends, a window closes). Whoever was inside
  // with the keyboard stays inside: the button under the focus may be gone, so the headline takes it, which also reads the
  // new state. For everybody else a live region says it, but never when the connection is first shown.
  const place = `${view.setup} ${state.connection?.login?.way ?? ""} ${view.code ?? ""}`, before = useRef(place);
  const inside = root.current?.contains(document.activeElement) ?? false;
  const [news, setNews] = useState("");
  const moved = useEffectEvent(() => {
    const lost = inside && !root.current?.contains(document.activeElement);
    if (lost) heading.current?.focus();
    setNews(lost ? "" : [look === "card" ? `${agentNames[agent]}: ${view.word}` : view.title, view.spokenCode && t("Code: {code}", { code: view.spokenCode })].filter(Boolean).join(". "));
  });
  useLayoutEffect(() => {
    if (before.current === place) return;
    before.current = place;
    moved();
  }, [place]);

  const problem = failed ?? view.problem, Icon = agentIcons[agent], Heading = look === "dock" ? "strong" : "h3";
  const button = (action: ConnectionAction, main: boolean) => {
    const isBusy = busy === action.deed, done = action.deed === "copyCode" && copied;
    const Sign = isBusy ? LoaderCircle : done ? Check : deedIcons[action.deed];
    const plain = action.deed === "openCenter";
    return <button key={action.deed} type="button" className={main && !inSetup ? "primary-button" : main || plain ? "secondary-button" : "text-button"}
      aria-busy={isBusy || undefined} aria-disabled={busy !== null && !isBusy ? true : undefined} onClick={(event) => {
        // The second tap of a double tap may land on the button that has just taken this one's place.
        if (event.detail < 2) void start(action.deed);
      }}>
      {Sign && (main || isBusy) && <Sign size={20} aria-hidden="true" className={isBusy ? "spin" : undefined} />}
      <span>{done ? t("Kopiert") : action.label}</span></button>;
  };

  return <section ref={root} className={`agent-connect agent-connect-${look}`} data-setup={view.setup} aria-labelledby={headingId}>
    <p className="sr-only" role="status">{copied ? t("Code kopiert") : found ?? news}</p>
    {look === "page" && view.path && <ol className="agent-connect-path" aria-label={t("Der Weg")}>
      {pathNames().map((name, index) => {
        const step = view.path![index];
        return <li key={name} data-step={step} aria-current={step === "now" ? "step" : undefined}>
          {step === "done" && <Check size={16} aria-hidden="true" />}<span>{name}</span>
          {step === "done" && <span className="sr-only">{t("geschafft")}</span>}</li>;
      })}
    </ol>}
    <div className="agent-connect-body">
      {look !== "dock" && <span className="agent-connect-tile" aria-hidden="true"><Icon size={look === "page" ? 32 : 25} /></span>}
      <Heading className="agent-connect-title" id={headingId} ref={heading} tabIndex={-1}>{words.title}</Heading>
      {look === "card" && <StateMark tone={view.tone} word={view.word} />}
      <p className="agent-connect-lead">{words.lead}</p>
      {look === "page" && view.steps.length > 0 && <ol className="agent-connect-steps">{view.steps.map((step) => <li key={step}>{step}</li>)}</ol>}
      {view.code && <>
        <p className="agent-connect-code" aria-hidden="true">{view.code}</p>
        <p className="sr-only">{t("Code: {code}", { code: view.spokenCode })}</p>
        {/* Right below it: the sentence that keeps the code safe is the last to scroll away. */}
        {view.hint && <p className="agent-connect-hint">{view.hint}</p>}
      </>}
      {/* A card says "Anmeldung läuft" beside its name already. */}
      {view.waiting && !(look === "card" && view.setup === "signingIn") && <p className="agent-connect-wait"><LoaderCircle size={21} className="spin" aria-hidden="true" />{view.waiting}</p>}
      {view.hint && !view.code && <p className="agent-connect-hint">{view.hint}</p>}
      {problem && <p className="agent-connect-problem" role={failed ? "alert" : undefined}>{problem}</p>}
      {found && <p className="agent-connect-found" aria-hidden="true">{found}</p>}
    </div>
    {(view.main || view.quiet.length > 0) && <div className="agent-connect-actions">
      {view.main && button(view.main, true)}
      {view.quiet.map((action) => button(action, false))}
    </div>}
  </section>;
}
