// The Standby page "Klassisch" as it stands on a screen (OneThing.tsx, PanelStandby.tsx; happy-dom, a stand-in host): one thing
// huge and the rest small, the calm change with the clock running, nothing under a finger, the ways it leads to, the four
// switches, and that nobody's words are ever on it. Invented people, dates and tasks.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const inbox = vi.hoisted(() => ({ requests: [] as unknown[], notifications: [] as unknown[] }));
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks, useInbox: () => inbox }));
import { setLanguage } from "../i18n";
import { forgetTimers, takeTimers } from "../kitchenTimer";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Monitor, PageOptions, Snapshot } from "../types";
import { OneThing, type OneThingProps } from "./OneThing";
import { PanelStandby, StandbyFoot } from "./PanelStandby";
import { nowhere } from "./standbyNav";
import { centerWish, dropCenterWish } from "../agents/centerPlace";

const at = (hour: number, minute = 0, second = 0, day = 29) => new Date(2026, 11, day, hour, minute, second).getTime();
const text = (selector: string) => document.querySelector(selector)?.textContent ?? null;
const big = () => text(".ot-big");
/** Time goes by a second at a time, so what one second brings is drawn before the next. */
const pass = async (ms: number) => { for (let left = ms; left > 0; left -= 1000) await act(async () => { await vi.advanceTimersByTimeAsync(Math.min(1000, left)); }); };
const press = (el: Element, kind: "pointerdown" | "pointerup") => act(async () => { el.dispatchEvent(new PointerEvent(kind, { bubbles: true })); });
/** A whole tap, as a finger makes it. */
const tap = async (el: Element) => { await press(el, "pointerdown"); await press(el, "pointerup"); await click(el as HTMLElement); };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(at(14, 48));
  setLanguage("de");
  forgetTimers();
  Object.assign(inbox, { requests: [], notifications: [] });
  fakeDeck.reset();
});
afterEach(() => { cleanup(); setLanguage("de"); vi.useRealTimers(); });

describe("the page", () => {
  const team = { title: "Teamrunde", start: at(15, 30), end: at(16), allDay: false };
  const nav = { ...nowhere, before: "development" as const, back: vi.fn(), go: vi.fn() };
  const base: OneThingProps = { timers: [], events: [team], sure: true, agents: [], news: [], weather: false, nav, way: ({ name }) => ({ says: `${name} wartet auf dich`, label: "Freigabe ansehen", press: answer }) };
  const answer = vi.fn();
  const show = (more: Partial<OneThingProps> = {}) => render(<OneThing {...base} {...more} />);
  beforeEach(() => { nav.back.mockClear(); answer.mockClear(); });

  it("shows the time huge, the day and the next appointment small, and turns over with the minute", async () => {
    await show();
    expect(getByRole("img", "14:48")).toBeTruthy();
    expect(text(".ot-head")).toBe("Dienstag, 29. Dezember");
    expect(text(".ot-line")).toBe("15:30 Teamrunde in 42 Minuten");
    expect(text(".ot-foot")).toBe("Zurück zu Development");
    await pass(60_100);
    expect(big()).toBe("14:49");
    expect(text(".ot-line")).toContain("in 41 Minuten");
  });

  it("counts down to an appointment, with the time small at the top, until it begins", async () => {
    vi.setSystemTime(at(15, 14, 30));
    await show();
    expect(big()).toBe("15:14");
    await pass(31_000);
    expect([big(), text(".ot-time"), text(".ot-line")]).toEqual(["15Min", "15:15", "Teamrunde um 15:30, bis 16:00"]);
    await pass(14 * 60_000);
    expect(big()).toBe("1Min");
    await pass(60_000);
    expect([big(), text(".ot-line")]).toEqual(["15:30", "Jetzt Teamrunde bis 16:00"]);
  });

  it("changes calmly: what is due next waits its ten seconds, what is over goes at once", async () => {
    await show();
    await pass(3000);
    await show({ agents: [{ name: "Claude" }] });
    expect(big()).toContain("Claude wartet");
    await pass(3000);
    // A timer comes into its last minutes: Claude keeps its place for ten seconds and then stands below.
    await show({ agents: [{ name: "Claude" }], timers: [{ id: "tea", end: Date.now() + 240_000, name: "Tee" }] });
    expect([big(), text(".ot-row")]).toEqual([expect.stringContaining("Claude wartet"), "Tee4:00"]);
    await pass(6000);
    expect(big()).toContain("Claude wartet");
    await pass(1100);
    expect([big(), text(".ot-line")]).toEqual(["3:53", "Tee bis 14:52"]);
    expect(text(".ot-row")).toBe("Claude wartet auf dich");
    // Somebody stopped the timer: nothing counts down to nowhere.
    await show({ agents: [{ name: "Claude" }] });
    expect(big()).toContain("Claude wartet");
  });

  it("shows at once what is due while the answers of a page just opened come in", async () => {
    await show();
    await show({ agents: [{ name: "Claude" }] });
    expect(big()).toContain("Claude wartet");
    await show({ agents: [{ name: "Claude" }], timers: [{ id: "tea", end: Date.now() + 240_000, name: "Tee" }] });
    expect(big()).toBe("4:00");
  });

  it("gives the place back to the time after ten minutes, with the waiting as the warm line below, until a new request", async () => {
    const claude = { name: "Claude" as const, since: at(14, 45), asked: at(14, 45) };
    await show({ agents: [claude] });
    expect(big()).toContain("Claude wartet");
    await pass(6 * 60_000);
    expect(big()).toContain("Claude wartet");
    await pass(61_000);
    expect([big(), text(".ot-row[data-ask]"), text(".ot-line")]).toEqual(["14:55", "Claude wartet seit 14:45", "15:30 Teamrunde in 35 Minuten"]);
    await tap(getByRole("button", "Claude wartet seit 14:45"));
    expect(answer).toHaveBeenCalledTimes(1);
    await pass(12_000);
    await show({ agents: [{ ...claude, asked: Date.now() }] });
    await pass(1000);
    expect([big(), document.querySelector(".ot-row")]).toEqual(["Claude wartetFreigabe ansehen", null]);
    // On a device, which does not say since when: the same without a time.
    cleanup();
    await show({ agents: [{ name: "Codex", asked: at(14, 20) }] });
    expect([big(), text(".ot-row")]).toEqual(["14:55", "Codex wartet auf dich"]);
  });

  it("never changes under a finger, and the tap reaches what it was meant for", async () => {
    await show({ agents: [{ name: "Claude" }] });
    await pass(20_000);
    const button = getByRole("button", "Freigabe ansehen");
    await press(button, "pointerdown");
    await show({ agents: [] });
    await pass(15_000);
    expect(button.isConnected).toBe(true);
    await press(button, "pointerup");
    await click(button);
    expect(answer).toHaveBeenCalledTimes(1);
    expect(nav.back).not.toHaveBeenCalled();
    await pass(1100);
    expect(big()).toBe("14:48");
  });

  it("leads back with a tap beside everything, but not when the finger began on a line", async () => {
    await show({ news: [{ key: "a", icon: () => null, text: "Waschmaschine fertig" } as never] });
    const page = document.querySelector(".one-thing")!;
    await tap(document.querySelector(".ot-clock")!);
    expect(nav.back).toHaveBeenCalledTimes(1);
    await tap(document.querySelector(".ot-row div")!);
    await press(document.querySelector(".ot-row")!, "pointerdown");
    await click(page as HTMLElement);
    expect(nav.back).toHaveBeenCalledTimes(1);
    await tap(getByRole("button", "Zurück zu Development"));
    expect(nav.back).toHaveBeenCalledTimes(2);
  });

  it("opens the list of what else there is, closes it beside, with Escape and by itself", async () => {
    const news = ["Eins", "Zwei", "Drei"].map((name) => ({ key: name, icon: () => null, text: name }) as never);
    await show({ news });
    const more = () => getByRole("button", "2 weitere"), listed = () => [...document.querySelectorAll(".ot-list .ot-row")].map((row) => row.textContent);
    expect(text(".ot-row")).toBe("Eins");
    await tap(more());
    expect(listed()).toEqual(["Eins", "Zwei", "Drei"]);
    expect([document.querySelector(".ot-big"), text(".ot-time")]).toEqual([null, "14:48"]);
    await tap(document.querySelector(".ot-head")!);
    expect(listed()).toEqual([]);
    expect(nav.back).not.toHaveBeenCalled();
    await tap(more());
    await act(async () => { document.querySelector(".one-thing")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(listed()).toEqual([]);
    await tap(more());
    await pass(32_000);
    expect(listed()).toEqual([]);
  });

  it("draws once a minute, and by seconds only while a timer runs or the clock shows them", async () => {
    let drawn = 0;
    const way: OneThingProps["way"] = () => { drawn++; return { says: "" }; };
    await show({ agents: [{ name: "Codex" }], way });
    drawn = 0;
    await pass(50_000);
    expect(drawn).toBe(0);
    await show({ agents: [{ name: "Codex" }], way, timers: [{ id: "t", end: Date.now() + 3_600_000 }] });
    drawn = 0;
    await pass(10_000);
    expect(drawn).toBeGreaterThanOrEqual(10);
    cleanup();
    await show({ seconds: true });
    const before = text(".ot-clock small");
    await pass(1100);
    expect(text(".ot-clock small")).not.toBe(before);
  });

  it("wears the evening from 22 to 7 and follows the clock setting and the language", async () => {
    vi.setSystemTime(at(21, 59, 30));
    await show({ events: [] });
    const night = () => document.querySelector(".one-thing")!.hasAttribute("data-night");
    expect(night()).toBe(false);
    await pass(31_000);
    expect(night()).toBe(true);
    cleanup();
    const profile = defaultProfile();
    profile.settings.clock24 = false;
    fakeDeck.reset({ profile });
    setLanguage("en");
    vi.setSystemTime(at(15, 18));
    await show();
    expect([big(), text(".ot-time"), text(".ot-line")]).toEqual(["12min", "3:18 PM", "Teamrunde at 3:30 PM, until 4:00 PM"]);
    expect(text(".ot-foot")).toBe("Back to Development");
  });

  it("says nothing about a day it does not know", async () => {
    await show({ events: null });
    expect(text(".ot-line")).toBe("");
    cleanup();
    await show({ events: [], sure: false });
    expect(text(".ot-line")).toBe("");
    cleanup();
    vi.setSystemTime(at(9, 0));
    await show({ events: [] });
    expect(text(".ot-line")?.trim()).toBe("Heute frei");
  });
});

describe("on the PC", () => {
  const onOpen = vi.fn(), onRequest = vi.fn(), go = vi.fn(), card = vi.fn(() => undefined);
  const nav = { ...nowhere, before: "media" as const, go, card };
  const request = { key: "k-1", agent: "Claude Code", connectionId: "c", sessionId: "s", project: "C:\\geheim", method: "PermissionRequest", payload: { tool_input: { command: "geheimer Befehl" } }, choices: ["accept", "decline"], createdAt: new Date(at(14, 41)).toISOString(), stale: false };
  const notice = (id: string, source: string, title: string, more: object = {}) => ({ id, source, title, message: "Der ganze Text", priority: "normal", time: new Date(at(14, 20)).toISOString(), read: false, ...more });
  const monitors = [{ id: "A", deviceName: "one", primary: true }, { id: "B", deviceName: "two", primary: false }] as unknown as Monitor[];
  const panel = async (state: Partial<Snapshot> = {}, pages?: PageOptions, widgets = defaultProfile().layouts.standard[0].widgets) => {
    const profile = defaultProfile();
    profile.settings.pages = pages;
    profile.layouts.standard[0].widgets = widgets;
    fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, dashboardDeviceName: "one", monitors, ...state } });
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "ha.events" ? { failed: [], events: [{ calendar: "Familie", title: "Zahnarzt", start: new Date(at(16, 0)).toISOString(), end: new Date(at(17, 0)).toISOString(), allDay: false }] } : undefined);
    await render(<PanelStandby nav={nav} onOpen={onOpen} onRequest={onRequest} />);
    await settle();
  };
  const rows = async () => { const more = document.querySelector<HTMLElement>(".ot-more"); if (more) await click(more); return [...document.querySelectorAll(".ot-row")].map((row) => row.textContent); };
  const calendar = { haStatus: "Verbunden", haControls: [{ id: "calendar.a", domain: "calendar", state: "off", name: "A" }] } as unknown as Partial<Snapshot>;
  const said = () => document.querySelector(".one-thing")!.outerHTML;
  beforeEach(() => { onOpen.mockClear(); onRequest.mockClear(); go.mockClear(); });

  it("says that Claude waits and opens exactly that request", async () => {
    inbox.requests = [{ ...request, key: "old", stale: true }, request];
    await panel();
    expect(big()).toBe("Claude wartetFreigabe ansehen");
    await click(getByRole("button", "Freigabe ansehen"));
    expect(onRequest).toHaveBeenCalledWith("k-1");
    expect(said()).not.toContain("geheim");
    cleanup();
    inbox.requests = [{ ...request, choices: ["answer", "terminal"] }];
    await panel();
    expect(big()).toBe("Claude wartetFrage ansehen");
    // A session whose question stands in its own window: the KI-Center.
    cleanup();
    inbox.requests = [];
    await panel({ codex: { status: "Bereit", sessions: [{ id: "c", title: "Geheimer Titel", cwd: "C:\\geheim", status: "waiting", owned: true }] } });
    await click(getByRole("button", "KI-Center öffnen"));
    expect(onOpen).toHaveBeenCalledWith("agents");
    // Straight to the conversation that waits.
    expect(centerWish()).toEqual({ agent: "codex", session: "c" });
    dropCenterWish();
    expect(said()).not.toMatch(/geheim/i);
  });

  it("knows by the PC's record since when a session waits, and lets the clock have the place again after ten minutes", async () => {
    const session = (id: string) => ({ id, title: "Geheimer Titel", cwd: "C:\\geheim", status: "waiting", owned: true });
    const span = (agent: string, minute: number, to: number | null = null, state = "waiting") => ({ agent, state, from: new Date(at(14, minute)).toISOString(), to: to === null ? null : new Date(at(14, to)).toISOString(), session: "c" });
    const state = { claude: { status: "Bereit", sessions: [session("c")] }, codex: { status: "Bereit", sessions: [session("x")] }, agentActivity: 1 } as unknown as Partial<Snapshot>;
    const activity = async (...spans: object[]) => {
      await panel(state);
      fakeDeck.actions.run.mockImplementation(async (method: string) => method === "agents.activity" ? { since: "", spans } : undefined);
      await act(async () => fakeDeck.actions.patchSnapshot({ agentActivity: 2 }));
      await settle();
      await pass(11_000);
    };
    await activity(span("claude", 10, 20), span("claude", 31), span("codex", 45), span("codex", 47, null, "working"));
    expect([big(), text(".ot-row")]).toEqual(["Codex wartetKI-Center öffnen", "Claude wartet seit 14:31"]);
    cleanup();
    await activity(span("claude", 31), span("codex", 30));
    expect([big(), await rows()]).toEqual(["14:48", ["Codex wartet seit 14:30", "Claude wartet seit 14:31"]]);
    // The newest request counts for the ten minutes, the oldest is the one it waits with.
    cleanup();
    const old = { ...request, createdAt: new Date(at(14, 31)).toISOString() };
    inbox.requests = [old, { ...request, key: "k-2", createdAt: new Date(at(14, 47)).toISOString() }];
    await panel();
    expect(big()).toContain("Claude wartet");
    cleanup();
    inbox.requests = [old];
    await panel();
    expect([big(), text(".ot-row")]).toEqual(["14:48", "Claude wartet seit 14:31"]);
  });

  it("names who wrote, never what: notifications, a phone's messages, the call and the music, newest first", async () => {
    inbox.notifications = [notice("n1", "Home Assistant", "Waschmaschine fertig"), notice("n2", "Codex", "Aufgabe beendet", { message: "Geheimer Titel" }), notice("n3", "Hardware", "Akku fast leer: Maus", { read: true })];
    const phone = (id: string, kind: string, title: string | null, minute: number, more = {}) => ({ id, app: "Chat", kind, title, text: "Der ganze Text", at: new Date(at(14, minute)).toISOString(), read: false, alert: 1, ...more });
    await panel({ phone: { way: "ready", locked: false, count: 5, items: [phone("p1", "message", "Familie", 40), phone("p2", "message", "Familie", 39), phone("p3", "social", "Alex mag dein geheimes Bild", 38), phone("p4", "missed", "Oma", 37), phone("p5", "mail", "Bank", 36, { read: true })] },
      discord: { ready: true, voice: { id: "v", name: "Testkanal" } }, media: { available: true, playing: true, title: "Slow Ember", artist: "Demo Ensemble", source: "Demo.Player" } });
    expect(await rows()).toEqual(["Nachricht von Familie14:40", "Mitteilung von Chat14:38", "Verpasster Anruf von Oma14:37", "Waschmaschine fertig14:20", "Aufgabe beendet14:20", "Im GesprächTestkanal", "Slow EmberDemo Ensemble"]);
    expect(said()).not.toMatch(/ganze Text|geheim/i);
    await click(getByRole("button", /^Waschmaschine/));
    expect(onOpen).toHaveBeenLastCalledWith("notifications");
    await click(getByRole("button", /^Im Gespräch/));
    await click(getByRole("button", /^Slow Ember/));
    expect(go.mock.calls).toEqual([["discord"], ["media"]]);
    await click(getByRole("button", "Pause"));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("media.control", { action: "toggle", source: "Demo.Player" });
  });

  describe("a new message, in the place of a banner", () => {
    const first = () => document.querySelector(".ot-row")!, kind = () => first().getAttribute("data-fresh");
    const arrive = async (...more: object[]) => { inbox.notifications = [...more, ...inbox.notifications]; await render(<PanelStandby nav={nav} onOpen={onOpen} onRequest={onRequest} />); await settle(); };
    const now = (minutes = 0) => new Date(Date.now() - minutes * 60_000).toISOString();
    const said = () => document.querySelector(".one-thing [role=status].sr-only")!.textContent;

    it("stands first and highlighted with its text for the time of a banner, then it is the calm line", async () => {
      inbox.notifications = [notice("old", "Hardware", "Akku fast leer: Maus")];
      await panel({ media: { available: true, playing: true, title: "Slow Ember" } });
      expect([first().textContent, kind(), said()]).toEqual(["Akku fast leer: Maus14:20", null, ""]);
      await arrive(notice("new", "Home Assistant", "Waschmaschine fertig", { time: now(), message: "Der Trockner ist frei." }));
      expect([first().textContent, kind(), text(".ot-many")]).toEqual(["Waschmaschine fertig Der Trockner ist frei.", "new", "2 weitere"]);
      expect(said()).toBe("Waschmaschine fertig. Der Trockner ist frei.");
      expect(big()).toBe("14:48");
      await click(first().querySelector("button")!);
      expect(onOpen).toHaveBeenLastCalledWith("notifications");
      await pass(6000);
      expect(kind()).toBe("new");
      await pass(1100);
      expect([first().textContent, kind(), said()]).toEqual(["Waschmaschine fertig14:48", null, ""]);
    });

    it("stays while the mouse or the keyboard is on it", async () => {
      await panel();
      await arrive(notice("new", "Home Assistant", "Waschmaschine fertig", { time: now() }));
      await act(async () => { first().querySelector("button")!.focus(); });
      await pass(20_000);
      expect(kind()).toBe("new");
      await act(async () => { first().querySelector("button")!.blur(); });
      await pass(1000);
      expect(kind()).toBeNull();
    });

    it("an urgent alert of the home stays until it is read or gone, before whatever comes", async () => {
      const urgent = notice("leak", "Home Assistant", "Wasser im Keller", { priority: "high", time: now(30) });
      inbox.notifications = [urgent];
      inbox.requests = [request];
      await panel();
      expect([first().textContent, kind()]).toEqual(["Wichtig Wasser im Keller Der ganze Text14:18", "urgent"]);
      await arrive(notice("new", "Home Assistant", "Waschmaschine fertig", { time: now() }));
      await pass(60_000);
      expect([first().textContent, text(".ot-many")]).toEqual(["Wichtig Wasser im Keller Der ganze Text14:18", "1 weiteres"]);
      inbox.notifications = [{ ...urgent, read: true }];
      await arrive();
      expect(document.querySelector(".ot-row")).toBeNull();
    });

    it("of several at once the newest stands there with the number of the others", async () => {
      await panel();
      await arrive(...[3, 1, 0, 2, 4].map((ago) => notice(`m${ago}`, "Home Assistant", `Meldung ${ago}`, { time: new Date(Date.now() - ago * 1000).toISOString() })));
      expect([first().textContent, text(".ot-many"), text(".ot-few")]).toEqual(["Meldung 0 Der ganze Text", "4 weitere", "+4"]);
    });

    it("keeps two apart that have the same headline and say different things", async () => {
      await panel();
      await arrive(notice("leak", "Home Assistant", "Home Assistant", { priority: "high", time: now(1), message: "Wasser im Keller" }), notice("new", "Home Assistant", "Home Assistant", { time: now(), message: "Waschmaschine fertig" }));
      expect([first().textContent, text(".ot-many")]).toEqual(["Wichtig Home Assistant Wasser im Keller14:47", "1 weiteres"]);
      await click(getByRole("button", "1 weiteres"));
      expect([...document.querySelectorAll(".ot-list .ot-row")].map((row) => row.textContent)).toEqual(["Wichtig Home Assistant Wasser im Keller14:47", "Home Assistant Waschmaschine fertig"]);
    });

    it("comes also with the status switched off, and leaves nothing behind", async () => {
      await panel({}, { standbyStatus: false });
      await arrive(notice("new", "Home Assistant", "Waschmaschine fertig", { time: now(), message: "" }));
      expect([first().textContent, kind()]).toEqual(["Waschmaschine fertig", "new"]);
      await pass(7100);
      expect(document.querySelector(".ot-row")).toBeNull();
    });

    it("keeps to Nicht stören and to the chosen sources, but for an urgent one", async () => {
      await panel();
      await act(async () => { fakeDeck.actions.update((p) => { p.settings.dnd = true; }); });
      await arrive(notice("new", "Home Assistant", "Waschmaschine fertig", { time: now() }));
      expect(kind()).toBeNull();
      await arrive(notice("leak", "Home Assistant", "Wasser im Keller", { priority: "high", time: now() }));
      expect(kind()).toBe("urgent");
      await act(async () => { fakeDeck.actions.update((p) => { p.settings.dnd = false; p.settings.notificationSources = []; }); });
      await arrive(notice("other", "Hardware", "Akku fast leer: Maus", { time: now() }));
      expect(kind()).toBeNull();
    });

    it("names who wrote on the phone, highlighted, and never the words; not in a game or with Nicht stören", async () => {
      const letter = { id: "p1", app: "Chat", kind: "message", title: "Familie", text: "Der ganze Text", read: false, at: now(), alert: 5 }, phone = (...items: object[]) => ({ phone: { way: "ready", locked: false, count: items.length, items } }) as unknown as Partial<Snapshot>;
      await panel(phone({ ...letter, id: "p0", title: "Oma", at: now(9), alert: 4 }));
      await act(async () => { fakeDeck.actions.patchSnapshot(phone(letter, { ...letter, id: "p0", title: "Oma", at: now(9), alert: 4 })); });
      expect([first().textContent, kind(), text(".ot-many")]).toEqual(["Nachricht von Familie", "new", "1 weiteres"]);
      expect(document.querySelector(".one-thing")!.outerHTML).not.toContain("ganze Text");
      // It is changed on the phone: worth a message again.
      await pass(8000);
      expect(kind()).toBeNull();
      await act(async () => { fakeDeck.actions.patchSnapshot(phone({ ...letter, alert: 6 })); });
      expect(kind()).toBe("new");
      await render(<PanelStandby nav={nav} onOpen={onOpen} onRequest={onRequest} quiet />);
      expect(kind()).toBeNull();
    });

    it("says that a timer rings and ends the alarm", async () => {
      inbox.notifications = [notice("t", "Timer", "Timer abgelaufen", { time: now() })];
      await panel({}, { standbyStatus: false });
      await act(async () => { takeTimers({ now: Date.now(), timers: { "w-tea": { duration: 900, end: null, remaining: 0, dndSet: false, ringing: Date.now() } } }, true); });
      expect([first().textContent, kind(), document.querySelector(".ot-more")]).toEqual(["Wichtig Timer abgelaufenAlarm beenden", "urgent", null]);
      await click(getByRole("button", "Alarm beenden"));
      expect(fakeDeck.actions.run).toHaveBeenCalledWith("timer.dismiss", { id: "w-tea" });
    });

    it("shows the logo of the call's server, and a headset while it is not known", async () => {
      await panel({ discord: { ready: true, voice: { id: "v", name: "Testkanal", guild: { id: "g", name: "Testserver", icon: "data:image/png;base64,AA==" } } } });
      expect([first().textContent, first().querySelector("img")?.getAttribute("src"), first().querySelector("img")?.alt]).toEqual(["Im GesprächTestkanal", "data:image/png;base64,AA==", "Testserver"]);
      cleanup();
      await panel({ discord: { ready: true, voice: { id: "v", name: "Testkanal", guild: { id: "g", name: "Testserver", icon: null } } } });
      expect([first().textContent, first().querySelector("img")]).toEqual(["Im GesprächTestkanal", null]);
    });
  });

  it("does not say twice that an agent waits", async () => {
    inbox.requests = [request];
    inbox.notifications = [notice("n1", "Claude Code", "Claude wartet auf Freigabe", { priority: "high" }), notice("n2", "Claude Code", "Claude-Antwort beendet")];
    await panel();
    expect(await rows()).toEqual(["Claude-Antwort beendet14:20"]);
  });

  it("keeps the meaning of the four switches", async () => {
    inbox.requests = [request];
    inbox.notifications = [notice("n1", "Home Assistant", "Waschmaschine fertig")];
    await panel({ ...calendar, media: { available: true, playing: true, title: "Slow Ember" } }, { standbyStatus: false, standbyCalendar: false, standbyWeather: false, standbySeconds: true });
    expect(big()).toBe("14:4800");
    expect([text(".ot-line"), await rows()]).toEqual(["", []]);
    // Nothing is asked for that is not shown.
    expect(fakeDeck.actions.run.mock.calls.map(([method]) => method)).toEqual([]);
    cleanup();
    inbox.requests = [];
    await panel(calendar);
    expect(text(".ot-line")).toBe("16:00 Zahnarzt in 1 Std. 12 Min.");
  });

  it("shows a running timer of the panel with its name, and leads to its card", async () => {
    const way = vi.fn();
    card.mockImplementation(((is: (widget: unknown) => boolean) => (is({ id: "w-tea", kind: "timer" }) ? way : undefined)) as never);
    takeTimers({ now: Date.now(), timers: { "w-tea": { duration: 900, end: Date.now() + 760_000, remaining: 900, dndSet: false }, "w-still": { duration: 60, end: null, remaining: 60, dndSet: false } } }, true);
    await panel({}, undefined, [{ ...newWidget("timer"), id: "w-tea", config: { title: "Tee" } }]);
    expect(await rows()).toEqual(["Tee12:40"]);
    await click(getByRole("button", /^Tee/));
    expect(way).toHaveBeenCalledTimes(1);
    card.mockImplementation(() => undefined);
  });

  it("offers OLED protection with a second monitor only, and always its end", async () => {
    await panel();
    await click(getByRole("button", "OLED-Schutz"));
    expect(fakeDeck.actions.run).toHaveBeenLastCalledWith("oled.toggle", { id: "B", key: 79, exitOnInput: false });
    cleanup();
    await panel({ monitors: monitors.slice(0, 1) });
    expect(queryByRole("button", "OLED-Schutz")).toBeNull();
    cleanup();
    await panel({ monitors: [...monitors, { id: "C", deviceName: "three" } as unknown as Monitor] });
    expect((getByRole("button", "OLED-Schutz") as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    await panel({ monitors: monitors.slice(0, 1), oledActive: true });
    expect(getByRole("button", "OLED-Schutz beenden")).toBeTruthy();
  });
});

describe("over the other templates", () => {
  const onRequest = vi.fn(), back = vi.fn();
  const foot = (oled = false) => render(<StandbyFoot nav={{ ...nowhere, before: "gaming", back }} onOpen={() => undefined} onRequest={onRequest} oled={oled} />);
  const shown = () => document.querySelector(".standby-foot")!.hasAttribute("data-shown");

  it("says who waits in the same words, and shows the way back for a moment after a touch", async () => {
    inbox.requests = [{ key: "k", agent: "Codex", choices: ["accept"], createdAt: new Date(at(14, 41)).toISOString(), stale: false }];
    await foot();
    expect(text(".ot-row")).toBe("Codex wartet auf deine Freigabe14:41");
    await pass(4 * 60_000);
    expect(text(".ot-row")).toBe("Codex wartet seit 14:41");
    await click(getByRole("button", /^Codex wartet/));
    expect(onRequest).toHaveBeenCalledWith("k");
    await pass(7000);
    expect(shown()).toBe(false);
    await press(document.body, "pointerdown");
    expect(shown()).toBe(true);
    await click(getByRole("button", "Zurück zu Gaming"));
    expect(back).toHaveBeenCalledTimes(1);
    await pass(6100);
    expect(shown()).toBe(false);
  });

  it("shows a new message before who waits, with the number of the others, and then who waits again", async () => {
    inbox.requests = [{ key: "k", agent: "Codex", choices: ["accept"], createdAt: new Date(at(14, 47)).toISOString(), stale: false }];
    await foot();
    const news = (id: string, more = {}) => ({ id, source: "Home Assistant", title: `Meldung ${id}`, message: "Text", priority: "normal", time: new Date(Date.now()).toISOString(), read: false, ...more });
    inbox.notifications = [news("a")];
    await foot();
    expect([text(".ot-row"), text(".ot-many"), text("[role=status]")]).toEqual(["Meldung a Text", "1 weiteres", "Meldung a. Text"]);
    await pass(7100);
    expect([text(".ot-row"), document.querySelector(".ot-more")]).toEqual(["Codex wartet auf deine Freigabe14:47", null]);
    inbox.notifications = [news("b", { priority: "high" }), ...inbox.notifications];
    await foot();
    await pass(60_000);
    expect(text(".ot-row")).toContain("Wichtig Meldung b");
  });

  it("does not change under a finger", async () => {
    await foot();
    await press(document.querySelector(".standby-foot")!, "pointerdown");
    inbox.notifications = [{ id: "a", source: "Home Assistant", title: "Neu", message: "", priority: "normal", time: new Date(Date.now()).toISOString(), read: false }];
    await foot();
    expect(document.querySelector(".ot-row")).toBeNull();
    await press(document.body, "pointerup");
    await pass(1100);
    expect(text(".ot-row")).toBe("Neu");
  });

  it("keeps the end of OLED protection in sight when no card has it", async () => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, oledActive: true } });
    await foot(true);
    expect(shown()).toBe(true);
    expect(getByRole("button", "OLED-Schutz beenden")).toBeTruthy();
  });
});
