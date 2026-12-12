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
import { mayPopUp, useNotificationPopup, useRequestQueue } from "./useHostEvents";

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
  function Probe({ requests }: { requests: PendingRequest[] }) { queue = useRequestQueue(requests); return null; }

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

  it("closes the open request when the host no longer lists it", async () => {
    await render(<Probe requests={[request("a")]} />);
    expect(queue.requestKey).toBe("a");
    await render(<Probe requests={[]} />);
    expect(queue.requestKey).toBe("");
    expect(queue.activeRequest).toBeUndefined();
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
  function Probe({ ready = true, list, s = settings() }: { ready?: boolean; list: Notification[]; s?: Profile["settings"] }) {
    [popup] = useNotificationPopup(ready, list, s);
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
