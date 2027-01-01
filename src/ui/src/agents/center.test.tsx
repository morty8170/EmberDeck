// Component tests (happy-dom, no host): the KI-Center as a person uses it – where it opens, giving a task, following and
// answering one, what may not be lost or shown twice, and what an answer that is not trusted may never become. DeckContext is
// a fake; agents, folders and texts are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const inbox = vi.hoisted(() => ({ requests: [] as unknown[], notifications: [] as unknown[] }));
/** An answer with these words cannot be drawn: whatever may go wrong while drawing, it must stay inside its own turn. */
const broken = "KAPUTT!";
vi.mock("./markdown", async (original) => {
  const real = await original<typeof import("./markdown")>();
  return { ...real, parseAnswer: (text: string) => { if (text.includes("KAPUTT!")) throw new Error("cannot be drawn"); return real.parseAnswer(text); } };
});
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks, useInbox: () => inbox }));

import { demoAgents, demoRequest, type DemoAgents } from "../../showcase/demo-agents";
import { setLanguage } from "../i18n";
import { openSettingsEvent } from "../IntegrationGuide";
import { undoWindowMs } from "../pendingDeletes";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, key, queryByRole, render, settle, type } from "../test/dom";
import type { TaskSession } from "./tasks";
import { wishCenterAt } from "./centerPlace";
import { AgentCenterDialog } from "./lazyCenter";
import { forgetAll } from "./memory";
import { takeClaudeSwitch } from "./open";
import { forgetRemovals } from "./removal";

let data: DemoAgents;
/** What the host answers; a function gets the arguments. A thrown error is what `run` tells the caller through `failed`. */
let answers: Record<string, unknown>;
const onRequest = vi.fn(), onClose = vi.fn();
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([name]) => name === method).map(([, args]) => args as Record<string, unknown>);
const show = () => act(async () => { fakeDeck.actions.setSnapshot({ ...emptySnapshot, codex: data.codex, claude: data.claude }); });
function reset() {
  fakeDeck.reset({ snapshot: { ...emptySnapshot, codex: data.codex, claude: data.claude } });
  fakeDeck.actions.run.mockImplementation((async (method: string, args: Record<string, string>, options?: { failed?: (text: string) => void }) => {
    try {
      const answer = method in answers ? answers[method] : method === "agents.session" ? data.talks[`${args.agent}:${args.sessionId}`] ?? { turns: [], more: false } : true;
      return typeof answer === "function" ? await answer(args) : answer;
    } catch (error) { options?.failed?.((error as Error).message); return undefined; }
  }) as never);
}
const open = async (start?: "codex" | "claude") => { await render(<AgentCenterDialog start={start} onClose={onClose} onRequest={onRequest} />); await settle(); };
const heading = () => document.querySelector(".ki-head h2")!.textContent;
const field = () => document.querySelector<HTMLTextAreaElement>(".ki-sheet textarea")!;
const talk = () => [...document.querySelectorAll(".ki-you, .ki-it")].map((turn) => turn.textContent!.replace(/^(Du|Antwort): /, ""));
const row = (title: string) => [...document.querySelectorAll<HTMLElement>(".ki-task")].find((one) => one.querySelector("strong")!.textContent === title)!;
const mainButton = () => document.querySelector<HTMLButtonElement>(".ki-dock .ki-main")!;

beforeEach(() => {
  localStorage.clear();
  forgetAll();
  forgetRemovals();
  data = demoAgents("de");
  answers = {};
  inbox.requests = [];
  onRequest.mockClear(); onClose.mockClear();
  reset();
});
afterEach(() => { vi.useRealTimers(); setLanguage("de"); cleanup(); });
const rest = () => { data.codex.sessions = data.codex.sessions.slice(1); reset(); };
/** The host tells that something about a conversation of Codex has changed. */
const patchCodex = async (id: string, change: Partial<TaskSession>) => { data.codex = { ...data.codex, sessions: data.codex.sessions.map((one) => one.id === id ? { ...one, ...change } : one) }; await show(); await settle(); };
const patchClaude = async (id: string, change: Partial<TaskSession>) => { data.claude = { ...data.claude, sessions: data.claude.sessions.map((one) => one.id === id ? { ...one, ...change } : one) }; await show(); await settle(); };
/** A button that ends something counts only a moment after it has come up (armed.ts). */
const armed = () => act(async () => { await new Promise((done) => setTimeout(done, 480)); });
const again = () => queryByRole("button", "Erneut versuchen");
/** Until the host has answered: a refusal takes two of its messages. */
const refusal = async () => { for (let i = 0; i < 20 && !(document.querySelector(".ki-problem") && !document.querySelector(".ki-compose .spin")); i++) await settle(); };

describe("where it opens", () => {
  it("at the task that runs, at a new one when nothing does", async () => {
    await open();
    expect(heading()).toBe("Regenmenge pro Monat anzeigen");
    cleanup();
    rest();
    await open();
    expect(heading()).toBe("Was soll Codex tun?");
  });
  it("at the task that waits for the person before one that runs", async () => {
    data.claude.sessions.push({ ...data.claude.sessions[0], id: "asking", title: "Fragt etwas", status: "waiting" });
    reset();
    await open();
    expect(heading()).toBe("Fragt etwas");
  });
  it("at the conversation a card or a task names, and at its agent for a new one", async () => {
    wishCenterAt({ agent: "claude", session: "list" });
    await open("claude");
    expect(heading()).toBe("Einkaufsliste nach Regal sortieren");
    cleanup();
    await open("claude");
    expect(heading()).toBe("Was soll Claude tun?");
    // The wish counts once; one for a conversation that is gone leads to a new task.
    wishCenterAt({ agent: "claude", session: "gone" });
    await act(async () => undefined);
    expect(heading()).toBe("Was soll Claude tun?");
  });
  it("goes along when something else asks for a place while it is open", async () => {
    await open();
    await act(async () => wishCenterAt({ agent: "codex", session: "photos" }));
    await settle();
    expect(heading()).toBe("Doppelte Fotos finden");
  });
});

describe("a new task", () => {
  beforeEach(rest);
  it("starts in the folder and with the choices made, and shows the conversation at once", async () => {
    answers["codex.start"] = "fresh";
    await open();
    await type(field(), "Zähl die Dateien.");
    await click(getByRole("radio", "Rezeptbuch"));
    await click(getByRole("radio", "Demo mini"));
    await click(getByRole("radio", "Schnell"));
    await click(mainButton());
    expect(calls("codex.start")).toEqual([{ cwd: "C:\\Projekte\\Rezeptbuch", prompt: "Zähl die Dateien.", model: "demo-mini", effort: "low" }]);
    // The host has not listed it yet: it stands there already.
    expect(heading()).toBe("Zähl die Dateien.");
    expect(talk()).toEqual(["Zähl die Dateien."]);
    // The next one begins with the same choices and an empty field.
    await click(document.querySelector(".ki-new")!);
    expect(field().value).toBe("");
    expect(getByRole("radio", "Rezeptbuch").getAttribute("aria-checked")).toBe("true");
    expect(getByRole("radio", "Demo mini").getAttribute("aria-checked")).toBe("true");
    expect(getByRole("radio", "Schnell").getAttribute("aria-checked")).toBe("true");
  });

  it("leaves model and thoroughness to the agent as long as nobody chose", async () => {
    answers["codex.start"] = "fresh";
    await open();
    await type(field(), "Los");
    await act(async () => { field().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true })); });
    expect(calls("codex.start")).toEqual([{ cwd: "C:\\Projekte\\Rezeptbuch", prompt: "Los" }]);
  });

  it("starts Claude here or in its own window, with a thoroughness only where the program has one", async () => {
    answers["claude.launch"] = "c1";
    await open("claude");
    expect(queryByRole("radiogroup", "Gründlichkeit")).toBeNull();
    await type(field(), "Los");
    await click(getByRole("radio", "Im Terminal"));
    await click(getByRole("radio", "Opus"));
    expect(mainButton().textContent).toContain("Im Terminal starten");
    await click(mainButton());
    expect(calls("claude.launch")).toEqual([{ cwd: "C:\\Projekte\\Rezeptbuch", prompt: "Los", model: "opus", terminal: true }]);
    expect(document.querySelector(".ki-note")!.textContent).toContain("in einem eigenen Fenster von Claude Code");
  });

  it("keeps the text when the folder is gone, and says so where the folder is chosen", async () => {
    answers["codex.start"] = () => { throw new Error("Projektordner existiert nicht."); };
    await open();
    await type(field(), "Ein langer Text");
    await click(mainButton());
    expect(getByRole("alert").textContent).toBe("Den Ordner „Rezeptbuch“ gibt es nicht mehr. Wähle bitte einen anderen.");
    expect(document.querySelector(".ki-folders")!.getAttribute("data-wrong")).toBe("chosen");
    expect(field().value).toBe("Ein langer Text");
    // Said in its place, not in a message as well.
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    await click(getByRole("radio", "Fotoarchiv"));
    expect(queryByRole("alert")).toBeNull();
  });

  it("says what is missing instead of doing nothing", async () => {
    await open();
    await click(mainButton());
    expect(getByRole("alert").textContent).toBe("Schreib zuerst, was zu tun ist.");
    expect(calls("codex.start")).toEqual([]);
  });

  it("takes another folder from Windows' own window or as a path", async () => {
    answers["project.pick"] = "D:\\Neu\\Projekt";
    await open();
    await click(getByRole("button", "Anderer Ordner"));
    await click(getByRole("button", "Ordner wählen"));
    expect(getByRole("radio", "Projekt").getAttribute("aria-checked")).toBe("true");
    await click(getByRole("button", "Anderer Ordner"));
    const path = document.querySelector<HTMLInputElement>(".ki-path-row input")!;
    await type(path, "Wetter");
    await click(getByRole("button", "Übernehmen"));
    expect(path.getAttribute("aria-invalid")).toBe("true");
    await type(path, "C:\\Projekte\\Wetter");
    await click(getByRole("button", "Übernehmen"));
    expect(getByRole("radio", "Wetter").getAttribute("aria-checked")).toBe("true");
    // What was picked before is still in reach.
    expect(queryByRole("radio", "Projekt")).not.toBeNull();
  });

  it("asks for a folder when no task has one yet", async () => {
    data.codex.sessions = []; data.claude.sessions = [];
    reset();
    answers["project.pick"] = "C:\\Projekte\\Erstes";
    await open();
    await type(field(), "Los");
    await click(mainButton());
    expect(getByRole("alert").textContent).toBe("Wähle zuerst einen Projektordner.");
    await click(getByRole("button", "Ordner wählen"));
    expect(getByRole("radio", "Erstes").getAttribute("aria-checked")).toBe("true");
  });

  it("begins without a keyboard: a tap puts a whole sentence into the field", async () => {
    await open();
    await click(getByRole("button", "Projekt erklären"));
    expect(field().value).toMatch(/^Erklär mir dieses Projekt .* Ändere nichts\.$/);
    expect(queryByRole("group", "Anfangen, ohne zu tippen")).toBeNull();
    expect(calls("codex.start")).toEqual([]);
  });
});

describe("a text that is not sent", () => {
  it("survives closing the window, another task and another agent", async () => {
    rest();
    await open();
    await type(field(), "Für später");
    await click(row("Doppelte Fotos finden"));
    await type(field(), "Und noch etwas");
    await click(document.querySelector(".ki-new")!);
    expect(field().value).toBe("Für später");
    await click(getByRole("radio", "Claude"));
    expect(field().value).toBe("Für später");
    cleanup();
    await open();
    expect(field().value).toBe("Für später");
    await click(row("Doppelte Fotos finden"));
    expect(field().value).toBe("Und noch etwas");
  });
});

describe("a conversation", () => {
  it("shows the earlier turns and the answer that is being written, nothing twice, and reads again when the turn ends", async () => {
    await open();
    expect(calls("agents.session")).toEqual(expect.arrayContaining([{ agent: "codex", sessionId: "rain" }]));
    expect(talk()[0]).toMatch(/^Zeig in der Übersicht/);
    expect(talk()).toHaveLength(2);
    const asked = calls("agents.session").length, session = data.codex.sessions[0] as TaskSession;
    // The text grows: nobody asks the host again.
    data.codex = { ...data.codex, sessions: [{ ...session, output: `${session.output} Fertig.` }, ...data.codex.sessions.slice(1)] };
    await show();
    expect(calls("agents.session")).toHaveLength(asked);
    expect(talk()[1]).toContain("Fertig.");
    // The turn ends: the host has the whole of it.
    data.talks["codex:rain"].turns.push({ who: "agent", text: `${session.output} Fertig.` });
    data.codex = { ...data.codex, sessions: [{ ...session, status: "completed", turnCount: 1, output: `${session.output} Fertig.`, turnStartedAt: undefined }, ...data.codex.sessions.slice(1)] };
    await show();
    await settle();
    expect(calls("agents.session").length).toBe(asked + 1);
    expect(talk()).toHaveLength(2);
    expect(document.querySelector("[data-live]")).toBeNull();
  });

  it("goes on writing in the same conversation, with the model it had", async () => {
    answers["codex.start"] = "photos";
    rest();
    await open();
    await click(row("Doppelte Fotos finden"));
    await type(field(), "Weiter so");
    await click(mainButton());
    expect(calls("codex.start")).toEqual([{ cwd: "C:\\Projekte\\Fotoarchiv", prompt: "Weiter so", sessionId: "photos", model: "demo-large" }]);
    // Before the host's next state: the text is not gone for a moment, and the task works.
    expect(talk().at(-1)).toBe("Weiter so");
    expect(getByRole("button", "Aufgabe abbrechen")).toBeTruthy();
    const session = data.codex.sessions.find((one) => one.id === "photos")!;
    data.talks["codex:photos"].turns.push({ who: "you", text: "Weiter so" });
    data.codex = { ...data.codex, sessions: [{ ...session, status: "running", updatedAt: new Date().toISOString() }, ...data.codex.sessions.filter((one) => one !== session)] };
    await show();
    await settle();
    expect(talk()).toHaveLength(5);
  });

  it("goes on with a saved one in a copy and says so", async () => {
    answers["codex.start"] = "copy";
    rest();
    await open();
    await click(row("Windrichtung als Pfeil zeichnen"));
    expect(document.querySelector(".ki-compose label")!.textContent).toContain("in einer eigenen Kopie weiter");
    expect(mainButton().textContent).toContain("Kopie fortsetzen");
    await type(field(), "Weiter");
    await click(mainButton());
    expect(calls("codex.start")[0]).toMatchObject({ sessionId: "wind" });
    expect(document.querySelector(".ki-task[data-key='codex:copy']")!.getAttribute("aria-current")).toBe("page");
  });

  it("only shows a session from a terminal, with the reason", async () => {
    await open();
    await click(row("Vorschaubilder kleiner machen"));
    expect(document.querySelector(".ki-sheet textarea")).toBeNull();
    expect(document.querySelector(".ki-note")!.textContent).toContain("EmberDeck hat es nicht begonnen und zeigt es nur.");
    expect(document.querySelector(".ki-remove")).toBeNull();
  });

  it("offers a way out of an error: the last task once more", async () => {
    answers["claude.launch"] = "power";
    await open();
    await click(row("Messwerte nach Stromausfall behalten"));
    expect(getByRole("alert").textContent).toContain("Claude wurde ohne Ergebnis beendet.");
    await click(getByRole("button", "Erneut versuchen"));
    expect(calls("claude.launch")).toEqual([{ cwd: "C:\\Projekte\\Wetterstation", prompt: "Nach einem Stromausfall fehlen Messwerte. Behebe das.", sessionId: "power" }]);
  });

  it("says when the earlier turns cannot be read, and tries again", async () => {
    answers["agents.session"] = () => { throw new Error("Dieses Gespräch ist gerade nicht lesbar."); };
    rest();
    await open();
    await click(row("Doppelte Fotos finden"));
    expect(document.querySelector(".ki-trouble")!.textContent).toContain("Dieses Gespräch ließ sich nicht laden.");
    delete answers["agents.session"];
    await click(getByRole("button", "Erneut versuchen"));
    expect(talk()).toHaveLength(4);
  });

  it("stops a running task, but not with the second tap on the button that started it", async () => {
    await open();
    // "Senden" was here a moment ago.
    await click(getByRole("button", "Aufgabe abbrechen"));
    expect(calls("codex.interrupt")).toEqual([]);
    await armed();
    await click(getByRole("button", "Aufgabe abbrechen"));
    expect(calls("codex.interrupt")).toEqual([{ sessionId: "rain" }]);
    expect(getByRole("button", "Wird abgebrochen …").getAttribute("aria-disabled")).toBe("true");
  });

  it("says when what it does changes, never the words of an answer as they come", async () => {
    await open();
    const said = () => [...document.querySelectorAll(".ki-sheet [role=status].sr-only")].map((one) => one.textContent).join("");
    expect(said()).toBe("");
    const session = data.codex.sessions[0] as TaskSession;
    data.codex = { ...data.codex, sessions: [{ ...session, output: "Alle **Balken** stehen. Mehr davon." }, ...data.codex.sessions.slice(1)] };
    await show();
    expect(said()).toBe("");
    expect(document.querySelector(".ki-talk")!.closest("[aria-live], [role=log], [role=status]")).toBeNull();
    data.codex = { ...data.codex, sessions: [{ ...data.codex.sessions[0], status: "completed", turnCount: 1 }, ...data.codex.sessions.slice(1)] };
    await show();
    expect(said()).toBe("Codex ist fertig. Alle Balken stehen. Mehr davon.");
  });
});

describe("a request that waits", () => {
  beforeEach(() => { inbox.requests = [demoRequest()]; });
  it("stands in the dock and opens the approval dialog; nothing is decided here", async () => {
    await open();
    const ask = document.querySelector(".ki-ask")!;
    expect(ask.textContent).toContain("Codex möchte einen Befehl ausführen");
    expect(ask.querySelector("code")!.textContent).toBe("npm install chart.js");
    await click(getByRole("button", "Ansehen und entscheiden"));
    expect(onRequest).toHaveBeenCalledWith("demo-request");
    expect(calls("request.answer")).toEqual([]);
    expect(row("Regenmenge pro Monat anzeigen").dataset.state).toBe("asks");
    // Nothing is being written while it waits.
    expect(document.querySelector("[data-live]")).toBeNull();
  });
  it("shows signs that hide or turn a command, as the dialog does", async () => {
    inbox.requests = [{ ...demoRequest(), payload: { command: "rm \u202Etxt.exe" } }];
    await open();
    expect(document.querySelector(".ki-ask code")!.textContent).toBe("rm ⟦U+202E⟧txt.exe");
  });
  it("is listed on top even when its conversation is not known", async () => {
    inbox.requests = [{ ...demoRequest(), key: "loose", sessionId: "unknown", agent: "Claude Code", method: "PermissionRequest", payload: { tool_name: "Write", tool_input: {} } }];
    await open();
    const first = document.querySelector<HTMLElement>(".ki-task")!;
    expect(first.textContent).toContain("Claude Code möchte Dateien ändern");
    await click(first);
    expect(onRequest).toHaveBeenCalledWith("loose");
  });
});

describe("taking a task off the list", () => {
  it("can be taken back; only then the host is told", async () => {
    rest();
    await open();
    await click(row("Doppelte Fotos finden"));
    vi.useFakeTimers();
    await click(document.querySelector(".ki-remove")!);
    expect(heading()).toBe("Was soll Codex tun?");
    expect(document.querySelector(".ki-undo")!.textContent).toContain("„Doppelte Fotos finden“ ist entfernt");
    await click(getByRole("button", "Rückgängig"));
    expect(row("Doppelte Fotos finden")).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(undoWindowMs + 100); });
    expect(calls("agents.remove")).toEqual([]);

    await click(row("Doppelte Fotos finden"));
    await click(document.querySelector(".ki-remove")!);
    await act(async () => { vi.advanceTimersByTime(undoWindowMs + 100); });
    expect(calls("agents.remove")).toEqual([{ agent: "codex", sessionId: "photos" }]);
    // It folds away as the row it was, never as the task again.
    expect(row("Doppelte Fotos finden")).toBeUndefined();
    await act(async () => { vi.advanceTimersByTime(400); });
    expect(document.querySelector(".ki-undo")).toBeNull();
  });
  it("comes back with the reason when the host refuses", async () => {
    answers["agents.remove"] = () => { throw new Error("Diese Aufgabe läuft noch. Bitte zuerst beenden."); };
    rest();
    await open();
    await click(row("Startseite schneller laden"));
    vi.useFakeTimers();
    await click(document.querySelector(".ki-remove")!);
    await act(async () => { vi.advanceTimersByTime(undoWindowMs + 100); });
    await settle();
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Diese Aufgabe läuft noch. Bitte zuerst beenden.");
    expect(row("Startseite schneller laden")).toBeTruthy();
  });
  it("is not offered while it works", async () => {
    await open();
    expect(document.querySelector(".ki-remove")).toBeNull();
  });
});

describe("the list", () => {
  it("is searched by title and folder and says when nothing fits", async () => {
    await open();
    const search = document.querySelector<HTMLInputElement>(".ki-find input")!;
    await type(search, "foto");
    expect([...document.querySelectorAll(".ki-task strong")].map((one) => one.textContent)).toEqual(["Doppelte Fotos finden", "Vorschaubilder kleiner machen", "Fotos nach Jahr in Ordner legen"]);
    expect(document.querySelector(".ki-tasks h3")!.textContent).toBe("3 Treffer");
    await type(search, "xyz");
    expect(document.querySelector(".ki-none")!.textContent).toContain("Nichts gefunden");
    // Escape empties the search first; the window stays.
    await key(search, "Escape");
    expect(search.value).toBe("");
    expect(onClose).not.toHaveBeenCalled();
  });
  it("is one stop for the keyboard; the arrow keys go through it", async () => {
    await open();
    const rows = [...document.querySelectorAll<HTMLElement>(".ki-task")];
    expect(rows.filter((one) => one.tabIndex === 0)).toEqual([row("Regenmenge pro Monat anzeigen")]);
    await act(async () => rows[0].focus());
    await key(rows[0], "ArrowDown");
    expect(document.activeElement).toBe(rows[1]);
    await key(rows[1], "End");
    expect(document.activeElement).toBe(rows.at(-1));
  });
  it("as a page of its own closes with Escape before the window does", async () => {
    await open();
    await click(document.querySelector(".ki-to-list")!);
    expect(document.querySelector(".ki")!.hasAttribute("data-listing")).toBe(true);
    await key(document.querySelector(".ki-tasks")!, "Escape");
    expect(document.querySelector(".ki")!.hasAttribute("data-listing")).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("an agent that is not ready", () => {
  const out = () => { data.codex = { ...data.codex, connection: { setup: "signedOut", version: "0.177.4" }, sessions: data.codex.sessions.slice(1) }; };
  it("shows the way instead of a field, and the field as soon as it is", async () => {
    out(); data.claude = { ...data.claude, connection: { setup: "missing", canInstall: true } };
    reset();
    await open();
    expect(heading()).toBe("Neue Aufgabe");
    expect(document.querySelector(".agent-connect-page")!.getAttribute("data-setup")).toBe("signedOut");
    data.codex = { ...data.codex, connection: { setup: "ready", version: "0.177.4" } };
    await show();
    expect(heading()).toBe("Was soll Codex tun?");
  });
  it("leaves the text that is written in sight", async () => {
    rest();
    await open();
    await type(field(), "Schon geschrieben");
    data.codex = { ...data.codex, connection: { setup: "signedOut", version: "0.177.4" } };
    await show();
    expect(field().value).toBe("Schon geschrieben");
    expect(document.querySelector(".agent-connect-dock")).not.toBeNull();
  });
  it("gives way to the one that is, when the window opens", async () => {
    out();
    reset();
    await open();
    expect(heading()).toBe("Was soll Claude tun?");
  });
  it("offers the sign-in where the conversation goes on", async () => {
    out();
    reset();
    await open();
    await click(row("Doppelte Fotos finden"));
    expect(talk()).toHaveLength(4);
    expect(document.querySelector(".ki-dock .agent-connect-dock")).not.toBeNull();
    expect(document.querySelector(".ki-compose")).toBeNull();
  });
});

describe("a wish from a card or the Development page", () => {
  it("opens a new task of that agent although another one runs", async () => {
    wishCenterAt({ agent: "claude", fresh: true });
    await open("claude");
    expect(heading()).toBe("Was soll Claude tun?");
  });
  it("begins it with the sentence of the starter, ready to be changed, and sends nothing", async () => {
    wishCenterAt({ agent: "codex", text: "Erkläre mir dieses Projekt" });
    await open("codex");
    expect([heading(), field().value]).toEqual(["Was soll Codex tun?", "Erkläre mir dieses Projekt"]);
    expect(calls("agents.start")).toEqual([]);
    // Said once: opened again without a wish, the window goes where it always goes.
    cleanup();
    await open();
    expect(heading()).toBe("Regenmenge pro Monat anzeigen");
  });
  it("never loses a text of one's own to it: one tap brings it back", async () => {
    rest();
    await open();
    await type(field(), "Mein eigener Anfang");
    await act(async () => { wishCenterAt({ agent: "codex", text: "Erkläre mir dieses Projekt" }); });
    await settle();
    expect(field().value).toBe("Erkläre mir dieses Projekt");
    const [message, back] = fakeDeck.actions.toast.mock.calls.at(-1)! as unknown as [string, { label: string; run: () => void }];
    expect([message, back.label]).toEqual(["Dein angefangener Text ist ersetzt.", "Rückgängig"]);
    await act(async () => { back.run(); });
    await settle();
    expect(field().value).toBe("Mein eigener Anfang");
  });
  it("comes to exactly the task it names, also in a window that is already open", async () => {
    await open();
    await act(async () => { wishCenterAt({ agent: "claude", session: "list" }); });
    await settle();
    expect(heading()).toBe("Einkaufsliste nach Regal sortieren");
  });
});

describe("limits, details and the agent's page", () => {
  it("refreshes the limits, for Claude with what it costs beside the button", async () => {
    await open();
    await click(document.querySelector(".ki-limits")!);
    await click(getByRole("button", "Aktualisieren"));
    expect(calls("codex.connect")).toHaveLength(1);
    cleanup();
    wishCenterAt({ agent: "claude", session: "list" });
    await open("claude");
    await click(document.querySelector(".ki-limits")!);
    expect(document.querySelector(".ki-limits-panel")!.textContent).toContain("Jede Abfrage verbraucht ein wenig von deinem Claude-Abo (etwa 1.600 Tokens).");
    await click(getByRole("button", "Jetzt aktualisieren"));
    expect(calls("agents.refresh")).toHaveLength(1);
  });
  it("tells what is known about a conversation, and only that", async () => {
    data.claude.sessions[2] = { ...data.claude.sessions[2], context: { usedPercent: 12.5, size: 200_000, updatedAt: new Date().toISOString() } };
    reset();
    await open();
    await click(getByRole("button", "Details zur Aufgabe"));
    const facts = () => Object.fromEntries([...document.querySelectorAll(".ki-facts > div")].map((one) => [one.querySelector("dt")!.textContent, one.querySelector("dd")!.textContent]));
    expect(facts()).toMatchObject({ Status: "Bearbeitet Dateien", Ordner: "C:\\Projekte\\Wetterstation", Modell: "demo-large", Kontext: "41.200 von 272.000 Tokens", Verbraucht: "188.400 Tokens im ganzen Gespräch" });
    await key(document.querySelector(".ki-pop")!, "Escape");
    expect(onClose).not.toHaveBeenCalled();
    await click(row("Vorschaubilder kleiner machen"));
    await click(getByRole("button", "Details zur Aufgabe"));
    expect(facts().Kontext).toMatch(/^12,5.% von 200\.000 Tokens genutzt$/);
  });
  it("leads from an agent's page to its settings and to a new task", async () => {
    const asked: unknown[] = [], listen = (event: Event) => asked.push((event as CustomEvent).detail);
    window.addEventListener(openSettingsEvent, listen);
    try {
      await open();
      await click(document.querySelectorAll(".ki-agent")[1]);
      expect(heading()).toBe("Claude Code");
      expect(document.querySelector(".ki-about > .ki-hint")!.textContent).toContain("Gespräche aus dem Terminal und dem Editor erscheinen hier.");
      expect(queryByRole("button", "Gespräche hier zeigen")).toBeNull();
      await click(getByRole("button", "Einstellungen"));
      expect(asked).toEqual(["agents"]);
      await click(getByRole("button", "Neue Aufgabe für Claude"));
      expect(heading()).toBe("Was soll Claude tun?");
    } finally { window.removeEventListener(openSettingsEvent, listen); }
  });
  it("says on an agent's page what is not known here, for Claude with the way to the switch", async () => {
    data.claude.observationEnabled = false;
    reset();
    const asked: unknown[] = [], listen = (event: Event) => asked.push((event as CustomEvent).detail);
    window.addEventListener(openSettingsEvent, listen);
    try {
      await open();
      await click(document.querySelectorAll(".ki-agent")[0]);
      expect(document.querySelector(".ki-about > .ki-hint")!.textContent).toBe("Was in der Codex-App oder im Terminal läuft, siehst du hier nicht. Gespeicherte Gespräche von dort stehen trotzdem in der Liste.");
      expect(queryByRole("button", "Gespräche hier zeigen")).toBeNull();
      await click(document.querySelectorAll(".ki-agent")[1]);
      expect(document.querySelector(".ki-about > .ki-hint")!.textContent).toBe("Was in der Claude-App oder im Terminal läuft, siehst du hier nicht.");
      await click(getByRole("button", "Gespräche hier zeigen"));
      expect(asked).toEqual(["agents"]);
      expect(takeClaudeSwitch()).toBe(true);
    } finally { window.removeEventListener(openSettingsEvent, listen); }
  });
});

describe("an answer that is not trusted", () => {
  const answer = (text: string) => { data.talks["codex:photos"].turns = [{ who: "agent", text }]; rest(); };
  const look = async (text: string) => { answer(text); await open(); await click(row("Doppelte Fotos finden")); return document.querySelector(".ki-answer")!; };

  it("never becomes HTML, a picture or anything that loads", async () => {
    const shown = await look("<img src=x onerror=alert(1)> <script>alert(1)</script> ![Bild](https://example.com/a.png)\n\n```html\n<iframe src=\"https://example.com\"></iframe>\n```\n\n[Klick](javascript:alert(1)) [Datei](file:///C:/x) <a href=\"https://example.com\">x</a>");
    expect([...shown.querySelectorAll("*")].map((one) => one.tagName.toLowerCase()).filter((tag) => ["img", "script", "iframe", "a", "style", "link", "object", "video", "audio"].includes(tag))).toEqual([]);
    expect([...shown.querySelectorAll("*")].flatMap((one) => one.getAttributeNames()).filter((name) => ["src", "href", "srcset", "style", "onerror", "onclick"].includes(name))).toEqual([]);
    expect(shown.textContent).toContain("<script>alert(1)</script>");
    expect(allByRole("link", shown)).toHaveLength(2);
  });

  it("says where a link leads, in a run of its own from left to right, and opens it as every link of EmberDeck", async () => {
    const shown = await look("Siehe [die \u202EAnleitung\u202C](https://ex\u0430mple.com/hilfe).");
    const link = getByRole("link", undefined, shown);
    expect(link.textContent).toMatch(/^die Anleitung \(xn--.*\/hilfe\)$/);
    const [label, address] = link.querySelectorAll("bdi");
    expect(label.textContent).toBe("die Anleitung");
    expect(address.getAttribute("dir")).toBe("ltr");
    expect(address.textContent).toMatch(/^xn--/);
    await click(link);
    expect(calls("shortcut.run")).toEqual([{ type: "url", target: expect.stringMatching(/^https:\/\/xn--/) }]);
  });

  it("makes no link of an address with a name before its host", async () => {
    const shown = await look("[Anmelden](https://known.site@example.org/x) https://known.site@example.org/x");
    expect(allByRole("link", shown)).toEqual([]);
  });

  it("shows signs nobody sees in code, and copies them that way", async () => {
    const copy = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: copy } });
    const shown = await look("```sh\nrm -rf \u200B/ \u202E#\n```\n\n`a\u202Eb`");
    expect(shown.querySelector("pre")!.textContent).toBe("rm -rf ⟦U+200B⟧/ ⟦U+202E⟧#");
    expect(shown.querySelector("p code")!.textContent).toBe("a⟦U+202E⟧b");
    await click(getByRole("button", "Shell kopieren"));
    expect(copy).toHaveBeenCalledWith("rm -rf ⟦U+200B⟧/ ⟦U+202E⟧#");
  });

  it("cannot turn the list or the headline with a title or a folder", async () => {
    data.codex.sessions[1] = { ...data.codex.sessions[1], title: "Fotos\u202E gnp.exe", cwd: "C:\\Projekte\\\u05D0\u05D1\u202E" };
    rest();
    await open();
    await click(row("Fotos gnp.exe"));
    expect(document.querySelector(".ki-head h2 bdi")!.textContent).toBe("Fotos gnp.exe");
    expect(row("Fotos gnp.exe").querySelector("strong > bdi")).not.toBeNull();
    const text = document.querySelector(".ki")!.textContent!;
    expect(text).not.toMatch(/[\u202A-\u202E]/);
    // Hebrew letters stand in a run of their own inside our sentence.
    expect(document.querySelector(".ki-head p")!.textContent).toContain("\u2068C:\\Projekte\\\u05D0\u05D1\u2069");
  });

  it("of 200 KB is there without a long wait", async () => {
    const start = performance.now();
    const shown = await look("Ein Satz mit **Betonung**, `code` und [Link](https://example.com/a).\n\n- Punkt\n- Punkt\n\n".repeat(2200));
    expect(performance.now() - start).toBeLessThan(20_000);
    expect(shown.textContent!.length).toBeGreaterThan(80_000);
  });
});

describe("a task the agent did not take", () => {
  /** As CodexAdapter does it: the conversation is "starting" at first, then the turn is refused. */
  const refuse = (seen: boolean) => async () => {
    if (seen) await patchCodex("photos", { status: "starting", updatedAt: new Date().toISOString(), turnStartedAt: new Date().toISOString() });
    await patchCodex("photos", { status: "error", turnStartedAt: undefined, updatedAt: new Date().toISOString() });
    throw new Error("Codex-Verbindung unterbrochen.");
  };
  for (const seen of [true, false]) it(`keeps its text and says why, ${seen ? "also when it had begun to show it as started" : "when it never showed it as started"}`, async () => {
    rest();
    answers["codex.start"] = refuse(seen);
    await open();
    await click(row("Doppelte Fotos finden"));
    await type(field(), "NEUE AUFGABE");
    await click(mainButton());
    await refusal();
    expect(field().value).toBe("NEUE AUFGABE");
    expect(getByRole("alert").textContent).toBe("Codex-Verbindung unterbrochen.");
    // The way on is the field: nothing beside it sends something else.
    expect(again()).toBeNull();
    answers["codex.start"] = "photos";
    await click(mainButton());
    expect(calls("codex.start").at(-1)).toMatchObject({ prompt: "NEUE AUFGABE", sessionId: "photos" });
    expect(document.querySelector(".ki-problem")).toBeNull();
  });
  it("is what \"Noch einmal versuchen\" sends when its text was taken out of the field, never the task before it", async () => {
    rest();
    answers["codex.start"] = refuse(true);
    await open();
    await click(row("Doppelte Fotos finden"));
    await type(field(), "NEUE AUFGABE");
    await click(mainButton());
    await refusal();
    await type(field(), "");
    answers["codex.start"] = "photos";
    await click(again()!);
    expect(calls("codex.start").at(-1)).toMatchObject({ prompt: "NEUE AUFGABE", sessionId: "photos" });
  });
  it("is not made up after a new start of EmberDeck: the finished task before it is not offered again", async () => {
    rest();
    await patchCodex("photos", { status: "error" });
    await open();
    await click(row("Doppelte Fotos finden"));
    expect(document.querySelector(".ki-trouble")!.textContent).toContain("Diese Aufgabe hat nicht geklappt.");
    expect(again()).toBeNull();
  });
  it("tells its reason also when the window was closed meanwhile", async () => {
    rest();
    let refused: (reason: Error) => void = () => undefined;
    answers["codex.start"] = () => new Promise((_, no) => { refused = no; });
    await open();
    await click(row("Doppelte Fotos finden"));
    await type(field(), "NEUE AUFGABE");
    await click(mainButton());
    cleanup();
    await act(async () => refused(new Error("Codex-Verbindung unterbrochen.")));
    await open();
    await click(row("Doppelte Fotos finden"));
    expect(field().value).toBe("NEUE AUFGABE");
    expect(getByRole("alert").textContent).toBe("Codex-Verbindung unterbrochen.");
  });
});

describe("an answer that cannot be drawn", () => {
  it("only loses itself: its words, the other turns and the dock stay", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    data.talks["codex:rain"].turns = [{ who: "you", text: "Los" }, { who: "agent", text: "Erste Antwort" }, { who: "you", text: "Weiter" }];
    data.codex.sessions[0] = { ...data.codex.sessions[0], output: `Eine **Antwort**. ${broken}` };
    reset();
    await open();
    expect(talk()).toEqual(["Los", "Erste Antwort", "Weiter", `Eine **Antwort**. ${broken}`]);
    await armed();
    await click(getByRole("button", "Aufgabe abbrechen"));
    expect(calls("codex.interrupt")).toHaveLength(1);
    // And its end can still be told.
    data.talks["codex:rain"].turns.push({ who: "agent", text: broken });
    await patchCodex("rain", { status: "completed", turnCount: 2 });
    expect(document.querySelector(".ki-compose")).not.toBeNull();
    vi.restoreAllMocks();
  });
  it("is not what a code block with an odd name is", async () => {
    for (const language of ["__proto__", "constructor", "toString"]) {
      data.talks["codex:photos"].turns = [{ who: "agent", text: `Hier:\n\n\`\`\`${language}\nx\n\`\`\`` }];
      rest();
      await open();
      await click(row("Doppelte Fotos finden"));
      expect(document.querySelector(".ki-code figcaption > span")!.textContent).toBe(language);
      expect(document.querySelector(".ki-copy")!.getAttribute("aria-label")).toBe(`${language} kopieren`);
      cleanup();
      forgetAll();
      data = demoAgents("de");
    }
  });
});

describe("a link whose address does not fit", () => {
  const target = "https://auth.openai.com.account-verification-session-check-0000000000000000.evil.example/login";
  it("shows where it leads and asks before it opens", async () => {
    data.talks["codex:photos"].turns = [{ who: "agent", text: `Melde dich neu an: [Bei ChatGPT anmelden](${target})` }];
    rest();
    await open();
    await click(row("Doppelte Fotos finden"));
    const link = document.querySelector(".ki-link")!;
    expect(link.querySelector("[dir=ltr]")!.textContent).toMatch(/^….*\.evil\.example\/login$/);
    await click(link);
    expect(calls("shortcut.run")).toEqual([]);
    const question = document.querySelector(".ki-pop")!;
    expect(question.querySelector(".ki-link-host")!.textContent).toBe("auth.openai.com.account-verification-session-check-0000000000000000.evil.example");
    expect(question.querySelector(".ki-link-whole")!.textContent).toBe(target);
    // A double tap on the link does not answer the question it opens.
    await click(getByRole("button", "Im Browser öffnen"));
    expect(calls("shortcut.run")).toEqual([]);
    await armed();
    await click(getByRole("button", "Im Browser öffnen"));
    expect(calls("shortcut.run")).toEqual([{ type: "url", target }]);
    expect(document.querySelector(".ki-pop")).toBeNull();
  });
});

describe("a task in Claude's own window", () => {
  const terminal = { id: "term", title: "Terminal-Aufgabe", cwd: "C:\\Projekte\\Rezeptbuch", owned: true, headless: false, updatedAt: new Date().toISOString(), turnCount: 1, output: "Fertig." };
  const note = () => document.querySelector(".ki-note")!.textContent!;
  it("goes on there while that window is open, and can be taken off the list once it is closed", async () => {
    data.claude.sessions.unshift({ ...terminal, status: "running" } as TaskSession);
    rest();
    await open();
    await click(row("Terminal-Aufgabe"));
    expect(note()).toContain("Diese Aufgabe läuft in einem eigenen Fenster von Claude Code");
    expect(document.querySelector(".ki-remove")).toBeNull();
    // Its turn is over (or has failed), the window is still open: the host would refuse to take it off.
    for (const status of ["completed", "failed"]) {
      await patchClaude("term", { status });
      expect(note()).toContain("Diese Aufgabe hat ein eigenes Fenster von Claude Code");
      expect(note()).toContain("Schreib dort weiter.");
      expect(document.querySelector(".ki-remove")).toBeNull();
    }
    await patchClaude("term", { status: "ended" });
    expect(note()).toContain("Das Fenster dieser Aufgabe ist zu");
    expect(note()).not.toContain("Schreib dort weiter");
    await click(document.querySelector(".ki-remove")!);
    expect(document.querySelector(".ki-undo")).not.toBeNull();
  });
  it("is told apart from one that was only watched and is over", async () => {
    rest();
    await patchClaude("thumbs", { status: "ended" });
    await open();
    await click(row("Vorschaubilder kleiner machen"));
    expect(note()).toContain("Dieses Gespräch im Terminal oder im Editor ist zu Ende");
    expect(note()).not.toContain("läuft");
  });
});

describe("a conversation that goes", () => {
  it("offers the way back in a message where the list is not in sight", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
    rest();
    await open();
    await click(row("Doppelte Fotos finden"));
    await click(document.querySelector(".ki-remove")!);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("„Doppelte Fotos finden“ ist entfernt", { label: "Rückgängig", run: expect.any(Function) });
    const [, action] = fakeDeck.actions.toast.mock.calls.at(-1) as unknown as [string, { run: () => void }];
    await act(async () => action.run());
    expect(heading()).toBe("Doppelte Fotos finden");
    expect(document.querySelector(".ki-undo")).toBeNull();
    vi.restoreAllMocks();
  });
  it("does not say it twice where its row says it already", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1280);
    rest();
    await open();
    await click(row("Doppelte Fotos finden"));
    await click(document.querySelector(".ki-remove")!);
    expect(document.querySelector(".ki-undo")).not.toBeNull();
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
  it("says so when it was removed somewhere else, and keeps what was being written", async () => {
    rest();
    await open();
    await click(row("Doppelte Fotos finden"));
    await type(field(), "halb geschrieben");
    data.codex = { ...data.codex, sessions: data.codex.sessions.filter((one) => one.id !== "photos") };
    await show();
    await settle();
    expect(heading()).toBe("Was soll Codex tun?");
    expect(field().value).toBe("halb geschrieben");
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("„Doppelte Fotos finden“ ist nicht mehr in der Liste. Dein Text steht jetzt hier.");
  });
  it("keeps such a text of a conversation nobody is looking at, too", async () => {
    rest();
    await open();
    await click(row("Doppelte Fotos finden"));
    await type(field(), "halb geschrieben");
    await click(row("Startseite schneller laden"));
    data.codex = { ...data.codex, sessions: data.codex.sessions.filter((one) => one.id !== "photos") };
    await show();
    await settle();
    expect(heading()).toBe("Startseite schneller laden");
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Ein Gespräch ist nicht mehr in der Liste. Dein angefangener Text steht jetzt bei „Neue Aufgabe“.");
    await click(document.querySelector(".ki-new")!);
    expect(field().value).toBe("halb geschrieben");
  });
  it("never puts such a text over one that is written already", async () => {
    rest();
    await open();
    await type(field(), "Neue Aufgabe");
    await click(row("Doppelte Fotos finden"));
    await type(field(), "halb geschrieben");
    data.codex = { ...data.codex, sessions: data.codex.sessions.filter((one) => one.id !== "photos") };
    await show();
    await settle();
    expect(field().value).toBe("Neue Aufgabe\n\nhalb geschrieben");
  });
});

describe("the keyboard's place", () => {
  const at = () => document.activeElement as HTMLElement;
  /** As a person with a keyboard: on the button first, then it is pressed. */
  const press = async (button: HTMLElement) => { await act(async () => button.focus()); await click(button); await settle(); };
  it("goes along to the next step after start, send and stop, never to the page's beginning", async () => {
    rest();
    answers["codex.start"] = "fresh";
    await open();
    await act(async () => field().focus());
    await type(field(), "Zähl die Dateien.");
    await act(async () => { field().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true })); });
    await settle();
    expect(at().className).toContain("ki-dock");
    await armed();
    await press(getByRole("button", "Aufgabe abbrechen"));
    data.codex = { ...data.codex, sessions: [{ id: "fresh", title: "Zähl die Dateien.", cwd: "C:\\Projekte\\Fotoarchiv", owned: true, status: "interrupted", updatedAt: new Date(Date.now() + 1000).toISOString(), turnCount: 1 } as TaskSession, ...data.codex.sessions] };
    await show();
    await settle();
    expect(document.querySelector(".ki-compose")).not.toBeNull();
    expect(at().className).toContain("ki-dock");
    // The dock says what it is.
    expect(at().getAttribute("aria-label")).toBe("Nächster Schritt");
  });
  it("goes back to the task that was taken back", async () => {
    rest();
    await open();
    await click(row("Doppelte Fotos finden"));
    await press(document.querySelector<HTMLElement>(".ki-remove")!);
    await press(getByRole("button", "Rückgängig"));
    expect(at()).toBe(row("Doppelte Fotos finden"));
  });
  it("stays where the person put it: nothing takes the focus while somebody else has it", async () => {
    await open();
    const search = document.querySelector<HTMLInputElement>(".ki-find input")!;
    await act(async () => search.focus());
    await patchCodex("rain", { status: "completed", turnCount: 1 });
    expect(at()).toBe(search);
    await act(async () => search.blur());
    await patchCodex("rain", { status: "running", turnCount: 1 });
    expect(at()).toBe(document.body);
  });
});

describe("a long answer", () => {
  it("opens as the host has it, from its beginning, not as the last part of the text it was written with", async () => {
    const code = `\`\`\`ts\n${"const wert = 1;\n".repeat(400)}\`\`\`\n\n`, final = "## Ergebnis\n\nAlles **fertig**.\n\n```ts\nconst b = 2;\n```\n\nDie Tests laufen.";
    data.talks["codex:photos"].turns = [{ who: "you", text: "Los" }, { who: "agent", text: final }];
    rest();
    await patchCodex("photos", { output: `Ich sehe nach.\n\n${code}${code}${final}`.slice(-12_000) });
    await open();
    await click(row("Doppelte Fotos finden"));
    await settle();
    expect(document.querySelectorAll(".ki-answer")).toHaveLength(1);
    expect(document.querySelector(".ki-answer > :first-child")!.textContent).toBe("Ergebnis");
    expect(document.querySelectorAll(".ki-code")).toHaveLength(1);
  });
  it("of lines that all look alike never shows more of them than were written", async () => {
    const line = "| 2026-12 | 0,0 mm | trocken |\n", written = (n: number) => line.repeat(n).slice(-12_000);
    data.codex.sessions[0] = { ...data.codex.sessions[0], output: written(360) };
    reset();
    await open();
    for (let n = 370; n <= 460; n += 10) await patchCodex("rain", { output: written(n) });
    expect(talk().at(-1)!.split("0,0 mm").length - 1).toBeLessThanOrEqual(460);
  });
});

describe("signed out while writing", () => {
  it("keeps the field when its text is cleared", async () => {
    rest();
    await open();
    await type(field(), "Alter Text");
    data.codex = { ...data.codex, connection: { setup: "signedOut", version: "0.177.4" } };
    await show();
    const same = field();
    await type(same, "");
    expect(field()).toBe(same);
    await type(same, "Neuer Text");
    expect(field().value).toBe("Neuer Text");
    // The other agent, which is not there either, shows its way again.
    await type(same, "");
    data.claude = { ...data.claude, connection: { setup: "missing", canInstall: true } };
    await show();
    await click(getByRole("radio", "Claude"));
    expect(document.querySelector(".agent-connect-page")).not.toBeNull();
  });
});

describe("in English", () => {
  it("has a word for everything", async () => {
    setLanguage("en");
    data = demoAgents("en");
    reset();
    await open();
    expect(document.querySelector(".ki-tasks h3")!.textContent).toBe("Running now");
    expect(document.querySelector(".ki-name")!.textContent).toBe("AI Center");
    expect(getByRole("button", "Cancel task")).toBeTruthy();
    await click(document.querySelector(".ki-new")!);
    expect(heading()).toBe("What should Codex do?");
  });
});
