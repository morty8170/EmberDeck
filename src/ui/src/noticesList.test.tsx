// The open list "Meldungen" while the host takes entries away by itself (happy-dom, no host): an entry folds away in its
// place instead of letting the others jump, nothing moves under a finger, the keyboard focus goes on to the neighbour, and a
// request whose outcome is unclear says so. DeckContext is a fake; agents, sources and texts are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Notification, PendingRequest, Profile, Snapshot } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    // New arrays every time, as the host sends them.
    useInbox: () => ({ notifications: [...(deck.value.notifications as Notification[])], requests: [...(deck.value.requests as PendingRequest[])] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
  };
});

import { NotificationCenterDialog, RequestDialog } from "./AgentDialogs";
import { foldMs } from "./calmRows";
import { defaultProfile } from "./profile";
import { emptySnapshot } from "./snapshotStore";
import { cleanup, click, getByRole, queryByRole, render } from "./test/dom";

const note = (id: string): Notification => ({ id, source: "Claude Code", title: `Titel ${id}`, message: "Text", priority: "normal", time: "2026-12-12T08:00:00Z", read: false });
const request = (key: string, stale = false): PendingRequest =>
  ({ key, agent: "Claude Code", connectionId: "c", sessionId: `s-${key}`, project: "demo", method: "PermissionRequest", payload: { tool_name: "Bash", tool_input: { command: "npm test" } }, choices: ["accept", "decline"], createdAt: "2026-12-12T08:00:00Z", stale });

const run = vi.fn(async () => undefined);
async function show(notifications: string[], requests: PendingRequest[] = []) {
  deck.value = { profile: defaultProfile(), run, update: vi.fn(), toast: vi.fn(), notifications: notifications.map(note), requests };
  await render(<NotificationCenterDialog onClose={() => undefined} onRequest={() => undefined} />);
}
const names = (rows: string, name: string) => [...document.querySelectorAll(rows)].map((row) => row.querySelector(name)!.textContent!.replace(/^(Titel |s-)/, "") + (row.matches(".going") ? " going" : ""));
const rows = () => names(".swipe-row", "strong");
const asked = () => names(".notification-requests > div", ".mono");
const askedButton = (key: string) => getByRole("button", new RegExp(`s-${key}$`));
const later = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
const finger = (type: string) => act(async () => { getByRole("dialog").dispatchEvent(new PointerEvent(type, { bubbles: true })); });

beforeEach(() => { run.mockClear(); vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("entries the host takes away while the list is open", () => {
  it("fold away in their place, then the list closes up", async () => {
    await show(["a", "b", "c", "d"]);
    await show(["new", "a", "d"]);
    expect(rows()).toEqual(["new", "a", "b going", "c going", "d"]);
    // They no longer count, though they are still to be seen for a moment.
    expect(getByRole("heading", /^Verlauf/).textContent).toBe("Verlauf 3");
    await later(foldMs);
    expect(rows()).toEqual(["new", "a", "d"]);
  });

  it("never move under a finger: the change waits until it is lifted", async () => {
    await show(["a", "b"]);
    await finger("pointerdown");
    await show(["b"]);
    await later(foldMs * 5);
    expect(rows()).toEqual(["a", "b"]);
    await finger("pointerup");
    expect(rows()).toEqual(["a going", "b"]);
    await later(foldMs);
    expect(rows()).toEqual(["b"]);
  });

  it("hand the keyboard focus to the neighbour, and at the end to the window", async () => {
    await show(["a", "b", "c"]);
    getByRole("button", "Titel b löschen").focus();
    await show(["a", "c"]);
    expect(document.activeElement).toBe(getByRole("button", "Titel c löschen"));
    await later(foldMs);
    await show(["a"]);
    expect(document.activeElement).toBe(getByRole("button", "Titel a löschen"));
    // Another entry than the focused one: the focus stays.
    await show(["a", "d"]);
    await show(["a"]);
    expect(document.activeElement).toBe(getByRole("button", "Titel a löschen"));
    await show([]);
    expect(document.activeElement).toBe(getByRole("dialog"));
    expect(queryByRole("button", "Alle löschen")).toBeNull();
    await later(foldMs);
    expect(document.body.textContent).toContain("Noch keine Meldungen");
  });

  it("hand the focus of a request to the next request, not to a button of another meaning", async () => {
    await show(["a"], [request("a", true), request("b", true), request("c", true)]);
    askedButton("b").focus();
    await show(["a"], [request("a", true), request("c", true)]);
    expect(document.activeElement).toBe(askedButton("c"));
    await later(foldMs);
    await show(["a"], [request("a", true)]);
    expect(document.activeElement).toBe(askedButton("a"));
    await show(["a"], []);
    expect(document.activeElement).toBe(getByRole("dialog"));
  });

  it("leave together with the heading when the last request is answered elsewhere", async () => {
    await show([], [request("a"), request("b")]);
    const heading = getByRole("heading", "Offene Anfragen");
    await show([], [request("b")]);
    expect([asked(), heading.matches(".going")]).toEqual([["a going", "b"], false]);
    await later(foldMs);
    await show([], []);
    expect([asked(), heading.matches(".going")]).toEqual([["b going"], true]);
    await later(foldMs);
    expect(queryByRole("heading", "Offene Anfragen")).toBeNull();
  });

  it("go at once when the user deletes them, as before", async () => {
    await show(["a", "b"]);
    await click(getByRole("button", "Titel a löschen"));
    expect(rows()).toEqual(["b"]);
  });
});

describe("a request whose outcome is unclear", () => {
  it("says so in the list, that it goes by itself, and can be taken away at once", async () => {
    await show([], [request("open"), request("lost", true)]);
    expect(askedButton("open").textContent).toContain("Wartet auf dich");
    expect(askedButton("lost").textContent).toContain("Ausgang unklar");
    expect(document.body.textContent).toContain("Der Eintrag verschwindet bald von selbst.");
    await click(getByRole("button", "Jetzt entfernen"));
    expect(run).toHaveBeenCalledWith("requests.dismissStale");
    // Without one there is no hint and no button.
    await show([], [request("open")]);
    await later(foldMs);
    expect(queryByRole("button", "Jetzt entfernen")).toBeNull();
    expect(document.body.textContent).not.toContain("verschwindet bald");
  });

  it("explains itself when opened and offers no answer", async () => {
    deck.value = { profile: defaultProfile(), snapshot: emptySnapshot, run, toast: vi.fn(), notifications: [], requests: [] };
    await render(<RequestDialog request={request("lost", true)} onClose={() => undefined} />);
    expect(getByRole("dialog", "Ausgang unklar").textContent).toContain("Nichts wurde automatisch erlaubt.");
    for (const name of ["Erlauben", "Ablehnen", "Später entscheiden"]) expect(queryByRole("button", name)).toBeNull();
  });

  it("replaces the buttons when an answer did not arrive, and the focus stays in the window", async () => {
    deck.value = { profile: defaultProfile(), snapshot: emptySnapshot, run, toast: vi.fn(), notifications: [], requests: [] };
    await render(<RequestDialog request={request("a")} onClose={() => undefined} />);
    await later(0);
    expect(document.activeElement).toBe(getByRole("button", "Ablehnen"));
    await render(<RequestDialog request={request("a", true)} onClose={() => undefined} />);
    expect(queryByRole("button", "Ablehnen")).toBeNull();
    expect(document.activeElement?.textContent).toBe("Schließen");
    expect(getByRole("dialog").contains(document.activeElement)).toBe(true);
  });
});
