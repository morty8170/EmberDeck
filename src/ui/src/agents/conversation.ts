// A conversation as values: the finished turns the host keeps ("agents.session") and the answer that is being written (the
// session's `output`) become one text without anything twice, and the rule for when the view follows its end. Pure
// (conversation.test.ts); useConversation.ts asks the host, Talk.tsx draws it.
import type { AgentTurn } from "../types";
import type { Agent } from "./tasks";

/** One bubble. `live`: it is still being written. */
export interface TalkTurn { who: "you" | "agent"; text: string; at?: string | null; live?: boolean }

const plain = (text: string) => text.replace(/\r\n?/g, "\n").trim();

/** The last characters of an answer that an agent's state holds while it is written (CodexAdapter, ClaudeAdapter): one that is
 * shorter is there from its beginning. */
export const outputTail: Record<Agent, number> = { codex: 12_000, claude: 16_000 };
/** The answer that is being written, as far as it was seen here. `whole`: from its beginning. */
export interface Live { text: string; whole: boolean }
const maxLive = 200_000, sureOverlap = 200;
/** How many of the last characters of `seen` are the first ones of `next`, as many as possible: where a text repeats itself, a
 * shorter match would show the part between twice. In time with the length (the prefix function of Knuth, Morris and Pratt). */
function overlap(seen: string, next: string): number {
  const end = seen.slice(-next.length), back = new Int32Array(next.length);
  for (let i = 1, k = 0; i < next.length; i++) {
    while (k && next[i] !== next[k]) k = back[k - 1];
    if (next[i] === next[k]) k++;
    back[i] = k;
  }
  let k = 0;
  for (let i = 0; i < end.length; i++) {
    if (k === next.length) k = back[k - 1];
    while (k && end[i] !== next[k]) k = back[k - 1];
    if (end[i] === next[k]) k++;
  }
  return k;
}
/** With a long answer the beginning would leave the state, and with it the eyes of whoever reads it: what was seen here stays,
 * the new part follows. `tail`: outputTail of its agent. */
export function growLive(seen: Live, output: string, tail: number): Live {
  if (output.length < tail) return { text: output, whole: true };
  if (seen.text.length >= sureOverlap && output.startsWith(seen.text)) return { text: output, whole: seen.whole };
  const same = overlap(seen.text, output);
  if (same < sureOverlap) return { text: output, whole: false };
  const text = seen.text.slice(0, seen.text.length - same) + output;
  return text.length > maxLive ? { text: text.slice(-maxLive), whole: false } : { text, whole: seen.whole };
}

export interface TalkParts {
  /** What the host answered last; null: nothing yet. */
  turns: readonly AgentTurn[] | null;
  /** That answer already knows the end of the last turn. */
  fresh: boolean;
  /** The text of the current or last turn (growLive), and whether it is there from its beginning. */
  live: string;
  whole: boolean;
  working: boolean;
  /** The task sent from here that the running turn works on. */
  sent?: { text: string; at: string } | null;
}
/** The conversation to show. While a turn runs its task comes from the host or from here, its answer is `live`. Once it is
 * over, the host's answer counts; where the live text says more (what the agent told on the way), that stays, so nothing
 * vanishes in the moment it is done – unless its beginning is missing: then the host's answer is the readable one. */
export function joinTalk({ turns, fresh, live, whole, working, sent }: TalkParts): TalkTurn[] {
  const talk: TalkTurn[] = (turns ?? []).map(({ who, text, at }) => ({ who, text, at }));
  const answer = plain(live);
  const lastSaid = () => talk.at(-1);
  if (sent && (working || !fresh)) {
    const last = lastSaid();
    if (!(last?.who === "you" && plain(last.text) === plain(sent.text))) talk.push({ who: "you", ...sent });
  }
  if (!answer) return talk;
  const last = lastSaid();
  if (last?.who === "agent") {
    const said = plain(last.text);
    // The host already has this answer: over, or in the moment it ends (then only a text long enough to mean the same one).
    const same = !working && fresh ? true : said === answer || (said.length >= 40 && answer.includes(said));
    if (same) {
      if (whole && answer.length > said.length && answer.includes(said)) last.text = live;
      if (working) last.live = true;
      return talk;
    }
  }
  talk.push({ who: "agent", text: live, ...(working ? { live: true } : {}) });
  return talk;
}

/** Where the view stands (px): the scrolled height above, the whole height and the part one sees. */
export interface View { top: number; height: number; view: number }
/** As close to the end as this counts as being there. */
export const nearEnd = 24;
export const atEnd = ({ top, height, view }: View) => height - top - view <= nearEnd;
/** Whether the view goes on following the end after it was scrolled: it does at the end, and stops as soon as a person
 * moves away from it, however little. A text that gets shorter moves the view too; that is nobody's wish to stop. */
export function follows(before: View & { follow: boolean }, now: View): boolean {
  if (before.follow && now.top < before.top - 1 && now.height >= before.height && now.view === before.view) return false;
  return atEnd(now) || (before.follow && now.top >= before.top - 1);
}
