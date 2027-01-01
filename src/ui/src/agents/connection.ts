import "../locales/en-agent-connection";
// What EmberDeck says and offers for every state of Codex and Claude Code: one table, used by the KI-Center, the settings
// and the first setup (AgentConnection.tsx). Pure: state in, sentences and at most one main step out. Written for people
// who never saw a terminal; EmberDeck itself never signs anyone in, that is the agents' own business and is said so.
import { agentLost, agentMark, agentReady, agentSetup, type AgentName, type AgentTone } from "../agentStatus";
import { t } from "../i18n";
import type { AgentSetup, AgentState } from "../types";

export { agentReady };
export type { AgentName, AgentTone };

/** What a button of the connection does (AgentConnection.tsx runs it). */
export type ConnectionDeed = "install" | "check" | "signIn" | "signInCode" | "openPage" | "cancel" | "copyCode" | "report" | "openCenter";
export interface ConnectionAction { deed: ConnectionDeed; label: string }
export type PathStep = "done" | "now" | "todo";
export interface ConnectionView {
  setup: AgentSetup;
  tone: AgentTone;
  /** The state in a word or two ("Nicht angemeldet"). */
  word: string;
  /** Version of the program ("0.177.4"), null while unknown. */
  version: string | null;
  /** page: the headline and what it is about. */
  title: string;
  lead: string;
  /** card: the same in one or two short sentences. */
  short: string;
  /** dock: in place of the composer inside a conversation. */
  dock: { title: string; lead: string };
  /** Installieren · Anmelden · Loslegen; null where the path says nothing (off, checking). */
  path: [PathStep, PathStep, PathStep] | null;
  /** What happens after the main button, in order. */
  steps: string[];
  /** Something runs elsewhere (a window, the browser) and it goes on by itself. */
  waiting: string | null;
  /** A quiet line for the case that nothing seems to happen, or what to mind. */
  hint: string | null;
  /** Why the last step failed. */
  problem: string | null;
  /** The one-time code and how a screen reader says it, letter by letter. */
  code: string | null;
  spokenCode: string | null;
  /** The ONE next step, and quiet second ways. */
  main: ConnectionAction | null;
  quiet: ConnectionAction[];
}

export const agentNames: Record<AgentName, string> = { codex: "Codex", claude: "Claude Code" };
/** Installieren · Anmelden · Loslegen, the way every connection page shows above its headline. */
export const pathNames = (): [string, string, string] => [t("Installieren"), t("Anmelden"), t("Loslegen")];

/** "7KQM-4XRT" as "7, K, Q, M, Strich, 4, X, R, T". */
export const spelled = (code: string) => [...code].map((c) => (c === "-" ? t("Strich") : c)).join(", ");

const planOf = (state: AgentState) => {
  const plan = state.account?.planType;
  if (plan === "prolite") return "Pro Lite";
  return plan && plan !== "unknown" ? plan.slice(0, 1).toUpperCase() + plan.slice(1).replaceAll("_", " ") : null;
};

export function connectionView(agent: AgentName, state: AgentState): ConnectionView {
  const link = state.connection, codex = agent === "codex", name = agentNames[agent];
  // Without `connection` and without a clue ("Nicht verbunden"): the same way out as after a failed start.
  const setup = agentSetup(state) ?? "failed";
  const { tone, word } = agentMark(state);
  const act = (deed: ConnectionDeed, label: string): ConnectionAction => ({ deed, label });
  const again = () => act("check", t("Erneut prüfen"));
  const signIn = () => act("signIn", codex ? t("Mit ChatGPT anmelden") : t("Bei Claude Code anmelden"));
  const view: ConnectionView = {
    setup, tone, word, version: link?.version || null, title: "", lead: "", short: "", dock: { title: "", lead: "" }, path: null, steps: [],
    waiting: null, hint: null, problem: link?.problem ? t(link.problem) : null, code: null, spokenCode: null, main: null, quiet: [],
  };
  /** The dock says the same as the card unless a conversation needs other words. */
  const done = (more: Partial<ConnectionView>): ConnectionView => {
    const all = { ...view, ...more };
    return { ...all, dock: more.dock ?? { title: all.title, lead: all.short } };
  };
  switch (setup) {
    case "off": return done({
      title: t("KI-Agenten sind ausgeschaltet"),
      lead: t("EmberDeck wurde dieses Mal ohne KI-Agenten gestartet (Startoption „\u2011\u2011no\u2011agents“). Beim nächsten normalen Start sind sie wieder da."),
      short: t("EmberDeck wurde dieses Mal ohne KI-Agenten gestartet."),
    });
    case "checking": return done({
      title: t("Einen Moment, {agent} wird gesucht", { agent: name }),
      lead: t("Das dauert nur ein paar Sekunden."), short: t("Das dauert nur ein paar Sekunden."),
    });
    case "missing": {
      const canInstall = link?.canInstall !== false;
      return done({
        path: ["now", "todo", "todo"],
        title: t("{agent} ist noch nicht auf diesem PC", { agent: name }),
        lead: codex
          ? t("Codex ist der Programmierhelfer von OpenAI. Er arbeitet in deinen Projektordnern und läuft über dein ChatGPT-Konto. Ein kostenloses reicht.")
          : t("Claude Code ist der Programmierhelfer von Anthropic. Er arbeitet in deinen Projektordnern und braucht ein bezahltes Claude-Konto, zum Beispiel Pro oder Max."),
        short: !canInstall ? t("Dafür fehlt der „App-Installer“ von Windows. Hol ihn aus dem Microsoft Store und such dann noch einmal.") : codex
          ? t("Der Programmierhelfer von OpenAI. Läuft über dein ChatGPT-Konto, ein kostenloses reicht.")
          : t("Der Programmierhelfer von Anthropic. Braucht ein bezahltes Claude-Konto, zum Beispiel Pro oder Max."),
        dock: { title: t("Zum Weitermachen installieren"), lead: t("{agent} ist nicht mehr auf diesem PC.", { agent: name }) },
        ...(canInstall ? {
          steps: [
            t("Ein Fenster von Windows öffnet sich und installiert {agent}.", { agent: name }),
            t("Danach geht es hier von selbst weiter."),
            codex ? t("Du meldest dich mit deinem ChatGPT-Konto an.") : t("Du meldest dich mit deinem Claude-Konto an."),
          ],
          main: act("install", t("{agent} installieren", { agent: name })),
          quiet: [act("check", t("Ist schon da? Noch einmal suchen"))],
        } : {
          // Without Windows' package manager there is nothing EmberDeck could open: say what is missing and look again.
          steps: [
            t("Öffne den Microsoft Store und installiere „App-Installer“. Damit richtet Windows Programme wie {agent} ein.", { agent: name }),
            t("Komm hierher zurück und suche noch einmal."),
          ],
          hint: codex ? t("Oder installiere Codex so, wie OpenAI es beschreibt. EmberDeck findet es dann.") : t("Oder installiere Claude Code so, wie Anthropic es beschreibt. EmberDeck findet es dann."),
          main: act("check", t("Noch einmal suchen")),
        }),
      });
    }
    case "installing": return done({
      path: ["now", "todo", "todo"],
      title: t("{agent} wird gerade installiert", { agent: name }),
      // The window waits for a key at its end (AgentInstall, "--wait"), and the host asks again only once it is closed.
      lead: t("Das Fenster von Windows zeigt, wie weit es ist, und stellt vielleicht eine Frage. Wenn es fertig ist, drück dort eine Taste."),
      short: t("Das Fenster von Windows zeigt, wie weit es ist. Wenn es fertig ist, drück dort eine Taste."),
      waiting: t("Geht von selbst weiter, sobald das Fenster zu ist"),
      hint: t("Kein Fenster zu sehen? Es liegt vielleicht auf deinem anderen Bildschirm."),
    });
    case "signedOut": return done({
      path: ["done", "now", "todo"],
      title: t("Es fehlt nur noch deine Anmeldung"),
      lead: codex
        ? t("Codex ist installiert und läuft über dein ChatGPT-Konto. Die Anmeldung öffnet sich im Browser; dein Passwort sieht EmberDeck nie.")
        : t("Claude Code ist installiert und läuft über dein Claude-Konto. Zum Anmelden öffnet sich ein Fenster von Claude Code; dein Passwort sieht EmberDeck nie."),
      short: codex
        ? t("Es fehlt nur noch die Anmeldung mit deinem ChatGPT-Konto. Sie öffnet sich im Browser.")
        : t("Es fehlt nur noch die Anmeldung mit deinem Claude-Konto. Dafür öffnet sich ein Fenster von Claude Code."),
      dock: { title: t("Zum Weitermachen anmelden"), lead: codex ? t("Codex ist gerade bei keinem ChatGPT-Konto angemeldet.") : t("Claude Code ist gerade bei keinem Claude-Konto angemeldet.") },
      main: signIn(),
      quiet: codex ? [act("signInCode", t("Lieber mit Code"))] : [again()],
    });
    case "otherAccount": return done({
      path: ["done", "now", "todo"],
      title: codex ? t("Codex ist ohne ChatGPT angemeldet") : t("Claude Code ist anders angemeldet"),
      lead: codex
        ? t("Mit dieser Anmeldung könnten Aufgaben einzeln Geld kosten. EmberDeck startet sie deshalb nur mit einem ChatGPT-Konto.")
        : t("Mit dieser Anmeldung könnten Aufgaben einzeln Geld kosten. EmberDeck startet sie deshalb nur mit einem Claude-Konto."),
      short: codex
        ? t("Angemeldet, aber nicht mit ChatGPT. So könnten Aufgaben einzeln Geld kosten, deshalb startet EmberDeck keine.")
        : t("Angemeldet, aber nicht mit einem Claude-Konto. So könnten Aufgaben einzeln Geld kosten, deshalb startet EmberDeck keine."),
      main: signIn(),
      quiet: [again()],
    });
    case "signingIn": {
      const way = link?.login?.way ?? (codex ? "browser" : "window"), cancel = act("cancel", t("Abbrechen"));
      const waiting = t("Wartet auf deine Anmeldung"), path: ConnectionView["path"] = ["done", "now", "todo"];
      const page = act("openPage", t("Seite noch einmal öffnen"));
      if (way === "window") return done({
        path, waiting, title: t("Melde dich im Fenster von Claude Code an"),
        lead: t("Claude Code hat ein eigenes Fenster geöffnet und dazu die Anmeldeseite im Browser. Wenn du fertig bist, geht es hier von selbst weiter."),
        short: t("Claude Code hat dafür ein eigenes Fenster und eine Seite im Browser geöffnet."),
        hint: t("Kein Fenster zu sehen? Es liegt vielleicht auf deinem anderen Bildschirm."),
        quiet: [cancel],
      });
      const code = way === "code" ? link?.login?.code || null : null;
      if (code) return done({
        path, waiting, code, spokenCode: spelled(code), title: t("Gib diesen Code im Browser ein"),
        lead: t("Die Seite von ChatGPT ist schon offen und fragt danach."),
        short: t("Die Seite von ChatGPT ist schon offen und fragt danach."),
        hint: t("Nur auf dieser Seite eingeben. Nie in einem Chat oder einer E-Mail."),
        main: act("copyCode", t("Code kopieren")),
        quiet: [page, cancel],
      });
      return done({
        path, waiting, title: t("Melde dich jetzt im Browser an"),
        lead: t("Die Seite von ChatGPT ist schon offen. Wenn du fertig bist, geht es hier von selbst weiter."),
        short: t("Die Seite von ChatGPT ist schon offen."),
        hint: t("Kein Browser zu sehen? Er liegt vielleicht auf deinem anderen Bildschirm."),
        main: page,
        quiet: [cancel],
      });
    }
    case "failed": return done({
      path: ["done", "now", "todo"],
      title: agentLost(state) || !agentSetup(state) ? t("{agent} ist nicht verbunden", { agent: name }) : t("{agent} startet gerade nicht", { agent: name }),
      lead: t("Das Programm ist da, nur die Verbindung klappt nicht. Meist hilft ein zweiter Versuch."),
      short: t("Das Programm ist da, nur die Verbindung klappt nicht."),
      problem: view.problem ? t("Grund: {reason}", { reason: view.problem }) : null,
      main: act("check", t("Erneut versuchen")),
      quiet: [...(link?.canInstall ? [act("install", t("Neueste Version holen"))] : []), act("report", t("Problem melden"))],
    });
    case "ready": {
      const plan = planOf(state);
      const account = codex
        ? plan ? t("Angemeldet mit deinem ChatGPT-Konto ({plan}).", { plan }) : t("Angemeldet mit deinem ChatGPT-Konto.")
        : plan ? t("Angemeldet mit deinem Claude-Konto ({plan}).", { plan }) : t("Angemeldet mit deinem Claude-Konto.");
      return done({
        path: ["done", "done", "done"],
        title: t("{agent} ist bereit", { agent: name }),
        lead: account,
        short: `${account} ${t("Aufgaben gibst du im KI-Center.")}`,
        quiet: [act("openCenter", t("KI-Center öffnen"))],
      });
    }
  }
}
