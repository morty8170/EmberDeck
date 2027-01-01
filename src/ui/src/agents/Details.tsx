import "../locales/en-center";
// "Details": what is known about a conversation besides its words – folder, model, times, how full its memory is, and
// the id for other programs. Only what the agent reports; nothing is guessed.
import { useRef, useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import { codexContextTokens } from "../agentLimits";
import { saidAt } from "../clock/clockTime";
import { useHour12 } from "../clock/useHour12";
import { locale, t } from "../i18n";
import { percent } from "../numberFormat";
import { effortWord } from "./choices";
import { CopyButton, Pop } from "./parts";
import { cleanLine } from "./plainText";
import { agentName, type Task } from "./tasks";
import { doingWords, longTime, sinceWords, stateWords } from "./words";

const number = (value: number) => value.toLocaleString(locale());
/** How long a conversation goes without news before its numbers count as old. */
const oldAfterMs = 180_000;

export function Details({ task, now }: { task: Task; now: number }) {
  const opener = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false);
  return <>
    <button ref={opener} type="button" className="ki-round" aria-label={t("Details zur Aufgabe")} title={t("Details")} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><Info size={21} aria-hidden="true" /></button>
    <Pop open={open} anchor={opener} label={t("Details")} onClose={() => setOpen(false)}><h3>{t("Details")}</h3><Facts task={task} now={now} /></Pop>
  </>;
}

export function Facts({ task, now }: { task: Task; now: number }) {
  const { session } = task, hour12 = useHour12(), facts: [string, ReactNode][] = [];
  const add = (name: string, value: ReactNode) => { if (value) facts.push([name, value]); };
  add(t("Status"), task.state === "works" ? doingWords(session.step) : stateWords(task.state));
  add(t("Agent"), agentName[task.agent]);
  add(t("Ordner"), cleanLine(session.cwd));
  add(t("Modell"), session.model ? cleanLine(session.model) : t("Vom Agenten nicht gemeldet"));
  if (session.effort) add(t("Gründlichkeit"), effortWord(session.effort));
  const began = session.startedAt ? Date.parse(session.startedAt) : NaN, last = session.updatedAt ? Date.parse(session.updatedAt) : NaN;
  if (Number.isFinite(began)) add(t("Begonnen"), [longTime(began, now, hour12), task.state === "works" || task.state === "asks" ? sinceWords(began, now) : ""].filter(Boolean).join(", "));
  if (Number.isFinite(last)) add(t("Zuletzt"), longTime(last, now, hour12));
  if (session.context) add(t("Kontext"), session.context.usedPercent === null ? t("Nicht verfügbar") : [
    session.context.size === null ? t("{percent} genutzt", { percent: percent(session.context.usedPercent) }) : t("{percent} von {size} Tokens genutzt", { percent: percent(session.context.usedPercent), size: number(session.context.size) }),
    now - Date.parse(session.context.updatedAt) > oldAfterMs ? t("Stand {time}", { time: saidAt(Date.parse(session.context.updatedAt), hour12) }) : ""].filter(Boolean).join(", "));
  // The latest call fills the window; the total adds up every call and is something else.
  const size = session.tokenUsage?.modelContextWindow, used = codexContextTokens(session.tokenUsage), total = session.tokenUsage?.total?.totalTokens;
  if (size) add(t("Kontext"), used === null ? t("Nicht verfügbar") : t("{used} von {size} Tokens", { used: number(used), size: number(size) }));
  if (session.usage) add(t("Letzte Antwort"), t("{input} gelesen, {output} geschrieben (Tokens)", { input: number(session.usage.inputTokens), output: number(session.usage.outputTokens) }));
  if (total != null) add(t("Verbraucht"), t("{n} Tokens im ganzen Gespräch", { n: number(total) }));
  add(t("Kennung"), <span className="ki-id"><code>{cleanLine(session.id)}</code><CopyButton text={session.id} label={t("Kennung kopieren")} /></span>);
  return <dl className="ki-facts">{facts.map(([name, value], index) => <div key={index}><dt>{name}</dt><dd><bdi>{value}</bdi></dd></div>)}</dl>;
}
