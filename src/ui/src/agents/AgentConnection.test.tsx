// Component tests (happy-dom, no host) of the connection's behaviour: what each button asks of the host, one thing at a
// time, a failure said in its place, the code read letter by letter and copied, and what happens to the focus and the live
// region when the state changes while nobody touches anything. Codes and accounts are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { openSettingsEvent } from "../IntegrationGuide";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { AgentConnection as Connection, AgentState } from "../types";
import { AgentConnection, copiedMs } from "./AgentConnection";
import { openAgentsEvent } from "./open";

const since = "2026-12-31T12:00:00Z";
const agent = (connection: Connection, more: Partial<AgentState> = {}): AgentState => ({ status: "", sessions: [], connection: { canInstall: true, ...connection }, ...more });
const start = (codex: Connection, claude: Connection = { setup: "ready" }) => fakeDeck.reset({ snapshot: { ...emptySnapshot, codex: agent(codex), claude: agent(claude) } });
const become = (codex: Connection) => act(async () => { fakeDeck.actions.patchSnapshot({ codex: agent(codex) }); });
const code: Connection = { setup: "signingIn", login: { way: "code", code: "7KQM-4XRT", since } };
const live = () => document.querySelector(".agent-connect > [role=status]")!.textContent;
const calls = () => fakeDeck.actions.run.mock.calls.map(([method, args]) => [method, args]);

beforeEach(() => start({ setup: "signedOut" }));
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("the buttons", () => {
  it.each([
    ["codex", { setup: "missing" }, "Codex installieren", "agents.install", { agent: "codex" }],
    ["codex", { setup: "missing" }, "Ist schon da? Noch einmal suchen", "agents.check", { agent: "codex" }],
    ["codex", { setup: "signedOut" }, "Mit ChatGPT anmelden", "codex.login", { way: "browser" }],
    ["codex", { setup: "signedOut" }, "Lieber mit Code", "codex.login", { way: "code" }],
    ["codex", { setup: "signingIn", login: { way: "browser", since } }, "Seite noch einmal öffnen", "codex.login.open", {}],
    ["codex", code, "Abbrechen", "codex.login.cancel", {}],
    ["codex", { setup: "failed" }, "Erneut versuchen", "agents.check", { agent: "codex" }],
    ["claude", { setup: "missing" }, "Claude Code installieren", "agents.install", { agent: "claude" }],
    ["claude", { setup: "signedOut" }, "Bei Claude Code anmelden", "claude.login", {}],
    ["claude", { setup: "signingIn", login: { way: "window", since } }, "Abbrechen", "claude.login.cancel", {}],
  ] as [("codex" | "claude"), Connection, string, string, object][])("%s: „%s“ asks the host", async (name, connection, label, method, args) => {
    start(name === "codex" ? connection : { setup: "ready" }, name === "claude" ? connection : undefined);
    await render(<AgentConnection agent={name} look="page" />);
    await click(getByRole("button", label));
    expect(calls()).toEqual([[method, args]]);
  });

  it("run one at a time: busy, and a second tap does nothing", async () => {
    let finish = (_: unknown) => {};
    await render(<AgentConnection agent="codex" look="card" />);
    fakeDeck.actions.run.mockImplementation(() => new Promise((done) => { finish = done; }));
    const button = getByRole("button", "Mit ChatGPT anmelden");
    await click(button);
    expect(button.getAttribute("aria-busy")).toBe("true");
    await click(button);
    await click(getByRole("button", "Lieber mit Code"));
    expect(calls()).toHaveLength(1);
    // Never "disabled": the focus would be lost.
    expect(allByRole("button").every((b) => !(b as HTMLButtonElement).disabled)).toBe(true);
    await act(async () => { finish({ way: "browser" }); });
    expect(button.getAttribute("aria-busy")).toBeNull();
    await click(getByRole("button", "Lieber mit Code"));
    expect(calls()).toHaveLength(2);
  });

  it("work at once when the state has moved on, but not for the second tap of a double tap", async () => {
    await render(<AgentConnection agent="codex" look="card" />);
    fakeDeck.actions.run.mockImplementation(() => new Promise(() => {}));
    await click(getByRole("button", "Lieber mit Code"));
    await become(code);
    const open = getByRole("button", "Seite noch einmal öffnen");
    expect(open.getAttribute("aria-disabled")).toBeNull();
    await act(async () => { open.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 })); });
    expect(calls()).toHaveLength(1);
    await click(open);
    expect(calls().at(-1)).toEqual(["codex.login.open", {}]);
  });

  it("say what a check found when nothing changed, and nothing when something did", async () => {
    start({ setup: "missing" });
    fakeDeck.actions.run.mockResolvedValue({ setup: "missing" });
    await render(<AgentConnection agent="codex" look="card" />);
    await click(getByRole("button", "Ist schon da? Noch einmal suchen"));
    expect(document.querySelector(".agent-connect-found")?.textContent).toBe("Codex ist noch nicht zu finden.");
    expect(live()).toBe("Codex ist noch nicht zu finden.");
    fakeDeck.actions.run.mockResolvedValue({ setup: "signedOut" });
    await click(getByRole("button", "Ist schon da? Noch einmal suchen"));
    expect(document.querySelector(".agent-connect-found")).toBeNull();
    await become({ setup: "signedOut" });
    expect(live()).toBe("Codex: Nicht angemeldet");
  });

  it("say what failed right there, not in a toast, until the next try", async () => {
    await render(<AgentConnection agent="codex" look="card" />);
    fakeDeck.actions.run.mockImplementation(async (...all: unknown[]) => { (all[2] as { failed: (text: string) => void }).failed("Claude Code ist nicht installiert."); return undefined; });
    await click(getByRole("button", "Mit ChatGPT anmelden"));
    expect(getByRole("alert").textContent).toBe("Claude Code ist nicht installiert.");
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    fakeDeck.actions.run.mockImplementation(async () => ({ way: "browser" }));
    await click(getByRole("button", "Mit ChatGPT anmelden"));
    expect(queryByRole("alert")).toBeNull();
  });

  it("lead to „Problem melden“ and to the KI-Center", async () => {
    const asked: unknown[] = [], listen = (event: Event) => asked.push([event.type, (event as CustomEvent).detail]);
    for (const name of [openSettingsEvent, openAgentsEvent]) window.addEventListener(name, listen);
    try {
      start({ setup: "failed" });
      await render(<AgentConnection agent="codex" look="page" />);
      await click(getByRole("button", "Problem melden"));
      await render(<AgentConnection agent="claude" look="card" />);
      await click(getByRole("button", "KI-Center öffnen"));
      expect(asked).toEqual([[openSettingsEvent, "report"], [openAgentsEvent, "claude"]]);
      expect(calls()).toEqual([]);
    } finally { for (const name of [openSettingsEvent, openAgentsEvent]) window.removeEventListener(name, listen); }
  });
});

describe("the sign-in with a code", () => {
  it("shows it large, reads it letter by letter and copies it with a short confirmation", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    start(code);
    await render(<AgentConnection agent="codex" look="page" />);
    const shown = document.querySelector(".agent-connect-code")!;
    expect([shown.textContent, shown.getAttribute("aria-hidden")]).toEqual(["7KQM-4XRT", "true"]);
    expect(document.body.textContent).toContain("Code: 7, K, Q, M, Strich, 4, X, R, T");
    await click(getByRole("button", "Code kopieren"));
    expect(writeText).toHaveBeenCalledWith("7KQM-4XRT");
    expect(getByRole("button", "Kopiert")).toBeTruthy();
    expect(live()).toBe("Code kopiert");
    await act(async () => { vi.advanceTimersByTime(copiedMs); });
    expect(getByRole("button", "Code kopieren")).toBeTruthy();
    expect(calls()).toEqual([]);
  });
  it("says so when copying is refused", async () => {
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    start(code);
    await render(<AgentConnection agent="codex" look="page" />);
    await click(getByRole("button", "Code kopieren"));
    expect(getByRole("alert").textContent).toContain("Kopieren ging nicht");
  });
});

describe("a state that changes by itself", () => {
  it("is told to a screen reader, but not when the connection is first shown", async () => {
    await render(<AgentConnection agent="codex" look="page" />);
    expect(live()).toBe("");
    await become(code);
    expect(live()).toBe("Gib diesen Code im Browser ein. Code: 7, K, Q, M, Strich, 4, X, R, T");
    await become({ setup: "ready" });
    expect(live()).toBe("Codex ist bereit");
  });

  it("keeps the focus inside when the button under it is gone, and never takes it from elsewhere", async () => {
    await render(<><input aria-label="elsewhere" /><AgentConnection agent="codex" look="page" /></>);
    getByRole("textbox", "elsewhere").focus();
    await become({ setup: "signingIn", login: { way: "browser", since } });
    expect(document.activeElement).toBe(getByRole("textbox", "elsewhere"));
    getByRole("button", "Seite noch einmal öffnen").focus();
    await become({ setup: "ready" });
    expect(document.activeElement).toBe(getByRole("heading", "Codex ist bereit"));
    // The headline is read because it has the focus; the live region would say it twice.
    expect(live()).toBe("");
  });

  it("calls onReady once when the agent becomes ready, not when it was ready all along", async () => {
    const onReady = vi.fn();
    await render(<AgentConnection agent="claude" look="dock" onReady={onReady} />);
    expect(onReady).not.toHaveBeenCalled();
    cleanup();
    await render(<AgentConnection agent="codex" look="dock" onReady={onReady} />);
    await become({ setup: "ready" });
    await become({ setup: "ready", version: "0.177.4" });
    await settle();
    expect(onReady).toHaveBeenCalledTimes(1);
  });
});

describe("in the first setup and in the KI-Center", () => {
  it("offers nothing that opens a window below the setup, and keeps the filled button for „Weiter“", async () => {
    start({ setup: "failed" }, { setup: "ready" });
    await render(<><AgentConnection agent="codex" look="card" inSetup /><AgentConnection agent="claude" look="card" inSetup /></>);
    expect(allByRole("button").map((b) => [b.textContent, b.className])).toEqual([["Erneut versuchen", "secondary-button"], ["Neueste Version holen", "text-button"]]);
  });
  it("the KI-Center gets no way to itself", async () => {
    start({ setup: "ready" });
    await render(<AgentConnection agent="codex" look="page" />);
    expect(allByRole("button")).toEqual([]);
  });
});

describe("the three looks", () => {
  it("page has the way and the steps, card the name with its state, dock the words for a conversation", async () => {
    start({ setup: "missing" });
    await render(<AgentConnection agent="codex" look="page" />);
    expect(getByRole("heading", "Codex ist noch nicht auf diesem PC")).toBeTruthy();
    expect([...document.querySelectorAll(".agent-connect-path li > span:first-of-type")].map((el) => el.textContent)).toEqual(["Installieren", "Anmelden", "Loslegen"]);
    expect(document.querySelector("[aria-current=step]")?.textContent).toBe("Installieren");
    expect(document.querySelectorAll(".agent-connect-steps li")).toHaveLength(3);
    cleanup();
    await render(<AgentConnection agent="codex" look="card" />);
    expect(getByRole("heading", "Codex")).toBeTruthy();
    expect(document.querySelector(".agent-state")?.textContent).toBe("Nicht installiert");
    expect(document.querySelector(".agent-connect-path, .agent-connect-steps")).toBeNull();
    cleanup();
    start({ setup: "signedOut" });
    await render(<AgentConnection agent="codex" look="dock" />);
    expect(document.body.textContent).toContain("Zum Weitermachen anmelden");
    expect(queryByRole("heading")).toBeNull();
  });
});
