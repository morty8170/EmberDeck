// The conversation joined from the host's finished turns and the answer that is being written: nothing twice, nothing lost,
// nothing that vanishes when the turn ends; and the rule for following its end. Texts are invented.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join as path } from "node:path";
import { atEnd, follows, growLive, joinTalk, outputTail, type Live, type TalkParts, type TalkTurn } from "./conversation";
import type { AgentTurn } from "../types";

const you = (text: string): AgentTurn => ({ who: "you", text });
const agent = (text: string): AgentTurn => ({ who: "agent", text });
const short = (talk: TalkTurn[]) => talk.map((turn) => `${turn.who}${turn.live ? "*" : ""}: ${turn.text}`);
const join = (parts: Partial<TalkParts>) => short(joinTalk({ turns: [], fresh: true, live: "", whole: true, working: false, ...parts }));
const sent = (text: string) => ({ text, at: "2026-12-31T13:00:00Z" });

describe("joinTalk", () => {
  const earlier = [you("Zähl die Dateien."), agent("Es sind 12.")];

  it("shows the task at once, before the host has said anything", () => {
    expect(join({ turns: null, fresh: false, working: true, sent: sent("Los") })).toEqual(["you: Los"]);
    expect(join({ turns: earlier, fresh: true, working: true, sent: sent("Und jetzt?") })).toEqual(["you: Zähl die Dateien.", "agent: Es sind 12.", "you: Und jetzt?"]);
  });

  it("does not show the task twice once the host has it", () => {
    expect(join({ turns: [...earlier, you("Und jetzt? ")], working: true, sent: sent("Und jetzt?"), live: "Ich zähle" }))
      .toEqual(["you: Zähl die Dateien.", "agent: Es sind 12.", "you: Und jetzt? ", "agent*: Ich zähle"]);
  });

  it("shows the same words asked a second time as a second task", () => {
    expect(join({ turns: [you("Weiter"), agent("Fertig.")], working: true, sent: sent("Weiter") })).toEqual(["you: Weiter", "agent: Fertig.", "you: Weiter"]);
  });

  it("writes the running answer below, never into the answer before it", () => {
    expect(join({ turns: earlier, working: true, live: "Es" })).toEqual(["you: Zähl die Dateien.", "agent: Es sind 12.", "agent*: Es"]);
    expect(join({ turns: earlier, working: true, live: "Es sind 12. Dazu kommen 3." }).at(-1)).toBe("agent*: Es sind 12. Dazu kommen 3.");
  });

  it("does not show the answer twice in the moment the turn ends", () => {
    const answer = "Die Übersicht zeigt jetzt für jeden Monat einen Balken.";
    // The host has it, the state says it still works.
    expect(join({ turns: [you("Los"), agent(answer)], working: true, live: answer })).toEqual(["you: Los", `agent*: ${answer}`]);
    // The state says it is over, the host's answer is still the one from before.
    expect(join({ turns: [you("Los")], fresh: false, live: answer, sent: sent("Los") })).toEqual(["you: Los", `agent: ${answer}`]);
    expect(join({ turns: [you("Los"), agent(answer)], live: `${answer}\n` })).toEqual(["you: Los", `agent: ${answer}`]);
  });

  it("keeps what the agent told on the way when the host only has the end", () => {
    const live = "Ich sehe nach.\n\nEs sind 12.";
    expect(join({ turns: [you("Zähl"), agent("Es sind 12.")], live })).toEqual(["you: Zähl", `agent: ${live}`]);
  });

  it("shows the host's answer, not the end of a longer text that begins in the middle of something", () => {
    const final = "## Ergebnis\n\nAlles fertig.", cut = `= 1;\n\`\`\`\n\n${final}`;
    expect(join({ turns: [you("Los"), agent(final)], live: cut, whole: false })).toEqual(["you: Los", `agent: ${final}`]);
    // While it runs, and where the host has no answer (stopped), the cut text is all there is.
    expect(join({ turns: [you("Los")], live: cut, whole: false, working: true })).toEqual(["you: Los", `agent*: ${cut}`]);
    expect(join({ turns: [you("Los")], live: cut, whole: false })).toEqual(["you: Los", `agent: ${cut}`]);
  });

  it("shows the whole answer where the state only has its last part", () => {
    const whole = `${"Anfang ".repeat(50)}Ende`;
    expect(join({ turns: [you("Los"), agent(whole)], live: whole.slice(-40) })).toEqual(["you: Los", `agent: ${whole}`]);
  });

  it("shows what came of a turn that was stopped", () => {
    expect(join({ turns: [you("Los")], live: "Ich fange an" })).toEqual(["you: Los", "agent: Ich fange an"]);
  });

  it("says nothing for a conversation without words, and nothing twice for one that is only watched", () => {
    expect(join({ turns: null, fresh: false })).toEqual([]);
    expect(join({ turns: [agent("Alle Tests laufen.")], live: "Alle Tests laufen." })).toEqual(["agent: Alle Tests laufen."]);
  });

  it("changes nothing in what the host sent", () => {
    const turns = [you("Zähl"), agent("Es sind 12.")];
    joinTalk({ turns, fresh: true, live: "Ich sehe nach.\n\nEs sind 12.", whole: true, working: false });
    expect(turns[1].text).toBe("Es sind 12.");
  });
});

describe("growLive", () => {
  const words = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `Wort${from + i}`).join(" ");
  const tail = 12_000, whole = (text: string): Live => ({ text, whole: true }), cut = (text: string): Live => ({ text, whole: false });
  it("takes the text as it grows, and a new turn's from the beginning", () => {
    expect(growLive(whole(""), "Ich", tail)).toEqual(whole("Ich"));
    expect(growLive(whole("Ich"), "Ich zähle", tail)).toEqual(whole("Ich zähle"));
    expect(growLive(whole("Ich zähle"), "", tail)).toEqual(whole(""));
    expect(growLive(whole("Ich zähle"), "Fertig", tail)).toEqual(whole("Fertig"));
    // A new turn that begins with the last words of the one before is a new turn.
    expect(growLive(whole("Ich zähle. Fertig"), "Fertig", tail)).toEqual(whole("Fertig"));
  });
  it("keeps the beginning when the host sends only the last characters", () => {
    const seen = words(0, 1200), now = words(0, 2100);
    expect(seen.length).toBeLessThan(tail);
    const grown = growLive(whole(seen), now.slice(-tail), tail);
    expect(grown).toEqual(whole(now));
    expect(growLive(grown, now.slice(-tail), tail)).toEqual(whole(now));
  });
  it("knows that the beginning is missing: opened late, or too much came at once", () => {
    const output = words(5000, 7000).slice(-tail);
    expect(growLive(whole(""), output, tail)).toEqual(cut(output));
    expect(growLive(whole(words(0, 1000)), output, tail)).toEqual(cut(output));
    // It stays missing while the text goes on.
    const later = words(5000, 7050).slice(-tail);
    expect(growLive(cut(output), later, tail)).toEqual(cut(words(5000, 7050).slice(-(later.length + words(7000, 7050).length + 1))));
  });
  it("never shows a part twice where every line looks the same", () => {
    for (const line of ["| 2026-12 | 0,0 mm | trocken |\n", "a", "0000 0000 0000 0000\n", "ab ab\n\n"]) {
      let all = "", seen = whole("");
      for (let i = 0; i < 900; i++) {
        all += line.repeat(line.length < 5 ? 40 : 1);
        if (i % 7 === 0) seen = growLive(seen, all.slice(-tail), tail);
        expect(seen.text.length).toBeLessThanOrEqual(all.length);
      }
    }
  });
  it("does not grow without end, and says that its beginning went", () => {
    let seen = whole(words(0, 20_000));
    for (let i = 0; i < 6; i++) seen = growLive(seen, `${seen.text.slice(-6_000)}${words(i * 1000, i * 1000 + 900)}`.slice(-tail).padEnd(tail, "."), tail);
    expect(seen.text.length).toBeLessThanOrEqual(200_000);
    expect(growLive(whole("x".repeat(199_000) + words(0, 900)), `${words(0, 900)}${"y".repeat(9_000)}`.slice(-tail), tail).whole).toBe(false);
  });
  it("knows how much of an answer each agent's state holds: the host's own numbers", () => {
    const host = (file: string) => readFileSync(path(__dirname, "../../../EmberDeck/Agents", file), "utf8");
    expect(host("CodexAdapter.cs")).toContain(`session["output"] = text.Length > ${outputTail.codex.toString().replace(/(\d{3})$/, "_$1")} ? `);
    expect(host("ClaudeAdapter.cs")).toMatch(new RegExp(`session\\["output"\\] = Clip\\(.*, ${outputTail.claude}\\);`));
  });
});

describe("following the end", () => {
  const at = (top: number, height = 1000, view = 400) => ({ top, height, view });
  const following = { ...at(600), follow: true };
  it("goes on while the text grows and stops with the first move up, however small", () => {
    expect(atEnd(at(600))).toBe(true);
    expect(follows(following, at(600, 1100))).toBe(true);
    expect(follows(following, at(590))).toBe(false);
    expect(follows({ ...at(590), follow: false }, at(580, 1100))).toBe(false);
  });
  it("starts again at the end", () => {
    expect(follows({ ...at(200), follow: false }, at(400))).toBe(false);
    expect(follows({ ...at(400), follow: false }, at(590))).toBe(true);
  });
  it("is not stopped by a text or a window that gets smaller", () => {
    expect(follows(following, at(500, 900))).toBe(true);
    expect(follows(following, at(400, 1000, 600))).toBe(true);
  });
});
