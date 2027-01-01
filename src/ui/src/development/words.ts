import "../locales/en-development";
// Words about the agents that depend on a moment, the same on the Development page, in the agents' cards, on phones and tablets
// and in the KI-Center: since when, how it ended. All moments are on the PC's clock. Pure (words.test.ts).
import { saidAt } from "../clock/clockTime";
import { t, tIn } from "../i18n";
import type { RunState, Turn } from "./hour";
import type { AgentName } from "../agentStatus";
import { shortName, type Now } from "./now";

const MINUTE = 60_000;

/** How long something has been running; empty in its first minute (seconds would only count up beside the text). */
export function sinceWords(from: number, now: number): string {
  const minutes = Math.floor((now - from) / MINUTE);
  if (!(minutes >= 1)) return "";
  if (minutes < 60) return minutes === 1 ? t("seit einer Minute") : t("seit {n} Minuten", { n: minutes });
  return t("seit {h} Std. {m} Min.", { h: Math.floor(minutes / 60), m: minutes % 60 });
}
/** The same where there is little room. */
export function sinceShort(from: number | null, now: number): string {
  if (from === null) return "";
  const minutes = Math.floor((now - from) / MINUTE);
  return minutes >= 60 ? sinceWords(from, now) : minutes >= 1 ? t("seit {n} Min.", { n: minutes }) : "";
}
/** How long a turn took. */
export const lengthShort = (minutes: number) => minutes < 60 ? t("{n} Min.", { n: minutes }) : t("{h} Std. {m} Min.", { h: Math.floor(minutes / 60), m: minutes % 60 });

/** How a turn ended, or that it goes on. */
export function endWords(turn: Pick<Turn, "end" | "to" | "held">): string {
  if (turn.to === null) return turn.held.some((wait) => wait.to === null) ? t("Wartet auf dich") : t("Arbeitet");
  switch (turn.end) {
    case "failed": return t("Fehlgeschlagen");
    case "stopped": return t("Abgebrochen");
    case "lost": return t("Verbindung verloren");
    default: return t("Fertig");
  }
}
/** What ended last, and when. `far`: words for a moment that is no longer of these hours (the PC's list knows older ones). */
export function lastWordsOf(last: NonNullable<Now["last"]>, now: number, hour12: boolean, far?: (at: number, now: number, hour12: boolean) => string): string {
  const when = !far || now - last.at < 6 * 60 * MINUTE ? t("um {time}", { time: saidAt(last.at, hour12) }) : far(last.at, now, hour12), { title } = last;
  if (last.end === "failed") return title ? t("Zuletzt fehlgeschlagen: {title}, {when}", { title, when }) : t("Zuletzt fehlgeschlagen {when}", { when });
  if (last.end === "stopped" || last.end === "lost") return title ? t("Zuletzt abgebrochen: {title}, {when}", { title, when }) : t("Zuletzt abgebrochen {when}", { when });
  return title ? t("Zuletzt fertig: {title}, {when}", { title, when }) : t("Zuletzt fertig {when}", { when });
}

/** An agent at rest, large: only what is known here. */
export const restWords = ({ unseen }: Pick<Now, "unseen">) => (unseen ? t("In\u00a0EmberDeck läuft nichts") : t("Gerade läuft nichts"));
/** What is not known here, where a card has room for a sentence. */
export const unseenWords = (agent: AgentName) => t("Was in der {agent}-App oder im Terminal läuft, siehst du hier nicht.", { agent: shortName[agent] });

/** A build in a word; `short`: where a long one has no room. */
export function buildWords(state: RunState, short = false): string {
  switch (state) {
    case "ok": return short ? t("Erfolg") : t("Erfolgreich");
    case "bad": return short ? tIn("build", "Fehler") : t("Fehlgeschlagen");
    case "runs": return t("Läuft");
    case "other": return t("Abgebrochen");
  }
}
