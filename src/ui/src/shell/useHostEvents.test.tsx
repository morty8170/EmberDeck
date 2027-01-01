// Component tests (happy-dom, no host) for approval requests and notification banners: which request opens by itself,
// which notification appears as a banner (Nicht stören, switched-off sources, timers, urgent household alerts) and that
// nothing is announced twice. DeckContext is a fake. Agents, sources and texts are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { act } from "react";
import { defaultProfile } from "../profile";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, render } from "../test/dom";
import type { Notification, PendingRequest, Profile } from "../types";
import { mayPopUp, nextRequestMs, useNotificationPopup, useReadNotices, useRequestQueue } from "./useHostEvents";

const request = (key: string, stale = false): PendingRequest =>
  ({ key, agent: "Codex", connectionId: "c", sessionId: "s", project: "demo", method: "exec", payload: {}, choices: [], createdAt: "2026-12-12T08:00:00Z", stale });
const note = (id: string, source = "Windows", priority = "normal"): Notification =>
  ({ id, source, title: `Titel ${id}`, message: "Text", priority, time: "2026-12-12T08:00:00Z", read: false });
function settings(change: (s: Profile["settings"]) => void = () => undefined) {
  const s = defaultProfile().settings;
  s.dnd = false;
  s.sound = false;
  s.notificationSources = ["Windows", "Home Assistant"];
  change(s);
  return s;
}

beforeEach(() => fakeDeck.reset());
afterEach(cleanup);

describe("useRequestQueue", () => {
  let queue: ReturnType<typeof useRequestQueue>;
  function Probe({ requests, quiet }: { requests: PendingRequest[]; quiet?: boolean }) { queue = useRequestQueue(requests, quiet); return null; }

  it("opens the first open request by itself and counts only open ones", async () => {
    await render(<Probe requests={[request("old", true), request("a"), request("b")]} />);
    expect(queue.requestKey).toBe("a");
    expect(queue.activeRequest?.key).toBe("a");
    expect(queue.pending).toBe(2);
  });

  it("keeps a closed request closed and opens the next one", async () => {
    const list = [request("a"), request("b")];
    await render(<Probe requests={list} />);
    await act(async () => queue.closeRequest());
    expect(queue.requestKey).toBe("b");
    await act(async () => queue.closeRequest());
    expect(queue.requestKey).toBe("");
    expect(queue.pending).toBe(2);
    // Opened again by hand (the pill at the top).
    await act(async () => queue.setRequestKey("a"));
    expect(queue.activeRequest?.key).toBe("a");
  });

  it("opens nothing by itself while Standby says who waits, and catches up afterwards", async () => {
    await render(<Probe quiet requests={[request("a")]} />);
    expect([queue.requestKey, queue.pending]).toEqual(["", 1]);
    await act(async () => queue.setRequestKey("a"));
    expect(queue.activeRequest?.key).toBe("a");
    await act(async () => queue.closeRequest());
    await render(<Probe quiet requests={[request("a"), request("b")]} />);
    expect(queue.requestKey).toBe("");
    await render(<Probe requests={[request("a"), request("b")]} />);
    expect(queue.requestKey).toBe("b");
  });

  it("closes the open request when the host no longer lists it", async () => {
    await render(<Probe requests={[request("a")]} />);
    expect(queue.requestKey).toBe("a");
    await render(<Probe requests={[]} />);
    expect(queue.requestKey).toBe("");
    expect(queue.activeRequest).toBeUndefined();
  });

  it("opens the next one only a moment later, so a tap meant for the one that just went never answers it", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await render(<Probe requests={[request("a"), request("b")]} />);
      expect(queue.requestKey).toBe("a");
      await render(<Probe requests={[request("b")]} />);
      expect(queue.activeRequest).toBeUndefined();
      expect(queue.pending).toBe(1); // meanwhile the pill at the top names it
      await act(async () => { vi.advanceTimersByTime(nextRequestMs - 1); });
      expect(queue.requestKey).toBe("");
      await act(async () => { vi.advanceTimersByTime(1); });
      expect(queue.requestKey).toBe("b");
    } finally { vi.useRealTimers(); }
  });
});

describe("useReadNotices", () => {
  function Probe({ open, list }: { open: boolean; list: Notification[] }) { useReadNotices(open, list); return null; }
  const calls = () => fakeDeck.actions.run.mock.calls.map(([method, args]) => [method, args]);
  const read = (id: string) => ({ ...note(id), read: true });

  it("counts entries as read while the list is open, also those that arrive meanwhile, and says when it closes", async () => {
    await render(<Probe open={false} list={[note("1")]} />);
    expect(calls()).toEqual([]);
    await render(<Probe open list={[note("1")]} />);
    expect(calls()).toEqual([["notifications.read", undefined]]);
    await render(<Probe open list={[read("1")]} />);
    await render(<Probe open list={[note("2"), read("1")]} />);
    expect(calls()).toHaveLength(2);
    await render(<Probe open={false} list={[read("2"), read("1")]} />);
    expect(calls().at(-1)).toEqual(["notifications.read", { closed: true }]);
    expect(calls()).toHaveLength(3);
  });

  it("asks for nothing when everything was read already", async () => {
    await render(<Probe open={false} list={[read("1")]} />);
    await render(<Probe open list={[read("1")]} />);
    expect(calls()).toEqual([]);
  });
});

describe("mayPopUp", () => {
  it("shows enabled sources and always timers", () => {
    expect(mayPopUp(note("1"), settings())).toBe(true);
    expect(mayPopUp(note("1", "Discord"), settings())).toBe(false);
    expect(mayPopUp(note("1", "Timer"), settings())).toBe(true);
  });

  it("holds everything back with Nicht stören except timers and urgent household alerts", () => {
    const dnd = settings((s) => { s.dnd = true; });
    expect(mayPopUp(note("1"), dnd)).toBe(false);
    expect(mayPopUp(note("1", "Home Assistant"), dnd)).toBe(false);
    expect(mayPopUp(note("1", "Home Assistant", "high"), dnd)).toBe(true);
    expect(mayPopUp(note("1", "Timer"), dnd)).toBe(true);
  });

  it("shows price alerts of the Markets widget like an enabled source, but not with Nicht stören", () => {
    // Until the host kept "Kurse" they arrived as "Hardware" (an enabled source by default); they must not go quiet.
    expect(mayPopUp(note("1", "Kurse"), settings())).toBe(true);
    expect(mayPopUp(note("1", "Kurse"), settings((s) => { s.dnd = true; }))).toBe(false);
  });
});

describe("useNotificationPopup", () => {
  let popup: Notification | null = null;
  function Probe({ ready = true, list, s = settings(), elsewhere }: { ready?: boolean; list: Notification[]; s?: Profile["settings"]; elsewhere?: boolean }) {
    [popup] = useNotificationPopup(ready, list, s, elsewhere);
    return null;
  }

  it("announces only notifications that arrive after the start, with their sound if switched on", async () => {
    const s = settings((x) => { x.sound = true; });
    await render(<Probe ready={false} list={[note("1")]} s={s} />);
    await render(<Probe list={[note("2"), note("1")]} s={s} />);
    expect(popup).toBeNull();
    await render(<Probe list={[note("3"), note("2"), note("1")]} s={s} />);
    expect(popup?.id).toBe("3");
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("notification.sound");
  });

  it("does not announce the next older one again when the newest is deleted", async () => {
    await render(<Probe list={[note("1")]} />);
    await render(<Probe list={[note("2"), note("1")]} />);
    expect(popup?.id).toBe("2");
    await render(<Probe list={[note("1")]} />);
    expect(popup?.id).toBe("2");
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
  });

  it("leaves the words to Standby and makes only the sound there, and nothing comes afterwards", async () => {
    const s = settings((x) => { x.sound = true; });
    await render(<Probe list={[]} s={s} />);
    await render(<Probe list={[note("1")]} s={s} />);
    expect(popup?.id).toBe("1");
    await render(<Probe list={[note("1")]} s={s} elsewhere />);
    expect(popup).toBeNull();
    await render(<Probe list={[note("2"), note("1")]} s={s} elsewhere />);
    expect(popup).toBeNull();
    expect(fakeDeck.actions.run.mock.calls.map(([method]) => method)).toEqual(["notification.sound", "notification.sound"]);
    await render(<Probe list={[note("2"), note("1")]} s={s} />);
    expect(popup).toBeNull();
  });

  it("keeps notifications of switched-off sources and those held back by Nicht stören off the screen", async () => {
    const dnd = settings((s) => { s.dnd = true; });
    await render(<Probe list={[]} s={dnd} />);
    await render(<Probe list={[note("1")]} s={dnd} />);
    await render(<Probe list={[note("2", "Discord"), note("1")]} s={dnd} />);
    expect(popup).toBeNull();
    await render(<Probe list={[note("3", "Timer"), note("2", "Discord"), note("1")]} s={dnd} />);
    expect(popup?.id).toBe("3");
  });
});
