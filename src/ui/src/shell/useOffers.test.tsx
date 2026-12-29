// Component tests (happy-dom, no host) for the offers that come by themselves: the update countdown and notice, and the
// community invitation (waiting time, members, "Später" twice, never in a busy session). DeckContext is a fake.
// Versions and dates are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { useProfile } from "../DeckContext";
import { firstOfferAfter, laterPause } from "../onboarding/community";
import { AutoUpdateCard } from "../onboarding/Updates";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, render } from "../test/dom";
import type { Onboarding, Profile, Snapshot, UpdateState } from "../types";
import { useCommunityOffer, useUpdateOffer } from "./useOffers";

const NOW = new Date(2026, 11, 12, 10, 0, 0).getTime();
const release = (over: Partial<UpdateState> = {}): UpdateState => ({
  status: "available", current: "0.25.2", latest: "0.26.0", canInstall: true, publishedAt: new Date(NOW - 48 * 3600_000).toISOString(), ...over,
});
const withUpdate = (update: UpdateState, idleSeconds = 0) => ({ ...emptySnapshot, update, activity: { foreground: "explorer", idleSeconds, processes: [] } }) as Snapshot;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  fakeDeck.reset();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("useUpdateOffer", () => {
  let offer: ReturnType<typeof useUpdateOffer>;
  function Probe({ calm = true, game = false }: { calm?: boolean; game?: boolean }) {
    offer = useUpdateOffer(useProfile().settings, calm, game);
    return null;
  }
  const mode = (value: Profile["settings"]["updateMode"]) => { const p = defaultProfile(); p.settings.updateMode = value; return p; };

  it("counts down in mode auto for an installable release older than a day, not while a game runs", async () => {
    fakeDeck.reset({ profile: mode("auto"), snapshot: withUpdate(release()) });
    await render(<Probe />);
    expect([offer.autoUpdate, offer.updateNotice]).toEqual([true, false]);
    await render(<Probe game />);
    expect(offer.autoUpdate).toBe(false);
    await render(<Probe calm={false} />);
    expect([offer.autoUpdate, offer.updateNotice]).toEqual([false, false]);
  });

  it("does not count down while a capture is not saved yet: an update would close EmberDeck", async () => {
    const capture = { shots: "ok", clips: "unchecked", screens: [], missing: [], game: false, busy: null, result: null, last: null, since: 0, count: 0, replay: { mode: "off", asked: false, state: "off", holds: 0, microphone: false, memory: 0 },
      waiting: { kind: "shot", key: "shot", until: NOW + 600_000, error: "full" } } as const;
    fakeDeck.reset({ profile: mode("auto"), snapshot: { ...withUpdate(release()), capture: { ...capture, screens: [], missing: [] } } });
    await render(<Probe />);
    expect(offer.autoUpdate).toBe(false);
    await act(async () => { fakeDeck.actions.patchSnapshot({ capture: { ...capture, screens: [], missing: [], waiting: null } }); });
    expect(offer.autoUpdate).toBe(true);
  });

  it("asks for all users only while someone is at the PC", async () => {
    fakeDeck.reset({ profile: mode("auto"), snapshot: withUpdate(release({ perUser: false }), 600) });
    await render(<Probe />);
    expect(offer.autoUpdate).toBe(false);
    await act(async () => { fakeDeck.actions.setSnapshot(withUpdate(release({ perUser: false }), 5)); });
    expect(offer.autoUpdate).toBe(true);
  });

  it("waits six hours after Später on the countdown and says so", async () => {
    fakeDeck.reset({ profile: mode("auto"), snapshot: withUpdate(release()) });
    await render(<Probe />);
    await act(async () => offer.later());
    expect(offer.autoUpdate).toBe(false);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Das Update wartet. EmberDeck fragt in 6 Stunden wieder.");
    await act(async () => { await vi.advanceTimersByTimeAsync(6 * 3600_000); });
    await render(<Probe calm />);
    expect(offer.autoUpdate).toBe(true);
  });

  it("keeps counting when the host has checked for updates again meanwhile (every 30 minutes, without \"checking\")", async () => {
    function Counting() {
      const { autoUpdate, updateState, installAutomatic, later } = useUpdateOffer(useProfile().settings, true, false);
      return autoUpdate ? <AutoUpdateCard latest={updateState!.latest!} onInstall={installAutomatic} onLater={later} /> : null;
    }
    fakeDeck.reset({ profile: mode("auto"), snapshot: withUpdate(release({ prepared: "ready", checkedAt: new Date(NOW - 1800_000).toISOString() })) });
    await render(<Counting />);
    await act(async () => { await vi.advanceTimersByTimeAsync(40_000); });
    await act(async () => { fakeDeck.actions.setSnapshot(withUpdate(release({ prepared: "ready", checkedAt: new Date(NOW + 40_000).toISOString() }))); });
    expect(document.querySelector("[role=timer]")!.textContent).toContain("in 20 s");
    await act(async () => { await vi.advanceTimersByTimeAsync(21_000); });
    expect(fakeDeck.actions.run).toHaveBeenCalledExactlyOnceWith("update.install", { automatic: true });
  });

  it("installs automatically with the host's last check for a game", async () => {
    fakeDeck.reset({ profile: mode("auto"), snapshot: withUpdate(release()) });
    await render(<Probe />);
    offer.installAutomatic();
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("update.install", { automatic: true });
  });

  it("shows the notice in mode manual, for a young release and for copies that cannot install; Später hides it until the next start", async () => {
    fakeDeck.reset({ profile: mode("manual"), snapshot: withUpdate(release()) });
    await render(<Probe />);
    expect([offer.autoUpdate, offer.updateNotice]).toEqual([false, true]);
    await act(async () => offer.skip());
    expect(fakeDeck.profile.settings.updateSkip).toBeUndefined();
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("EmberDeck erinnert beim nächsten Start wieder an das Update.");
    expect(offer.updateNotice).toBe(false);
    // The next start (a fresh hook): the reminder is back.
    fakeDeck.reset({ profile: mode("manual"), snapshot: withUpdate(release()) });
    await render(<Probe key="next-start" />);
    expect(offer.updateNotice).toBe(true);

    fakeDeck.reset({ profile: mode("auto"), snapshot: withUpdate(release({ publishedAt: new Date(NOW - 600_000).toISOString() })) });
    await render(<Probe />);
    expect([offer.autoUpdate, offer.updateNotice]).toEqual([false, true]);
    fakeDeck.reset({ profile: mode("auto"), snapshot: withUpdate(release({ canInstall: false })) });
    await render(<Probe />);
    expect([offer.autoUpdate, offer.updateNotice]).toEqual([false, true]);
  });

  it("treats the old mode off as manual (updates can no longer be switched off)", async () => {
    fakeDeck.reset({ profile: mode("off"), snapshot: withUpdate(release()) });
    await render(<Probe />);
    expect([offer.autoUpdate, offer.updateNotice]).toEqual([false, true]);
  });

  it("shows up only once the background download is ready, or failed (then installing loads it as before)", async () => {
    for (const m of ["manual", "auto"] as const) {
      fakeDeck.reset({ profile: mode(m), snapshot: withUpdate(release({ prepared: "loading" })) });
      await render(<Probe key={m} />);
      expect([offer.autoUpdate, offer.updateNotice]).toEqual([false, false]);
      await act(async () => { fakeDeck.actions.setSnapshot(withUpdate(release({ prepared: "ready" }))); });
      expect([offer.autoUpdate, offer.updateNotice]).toEqual(m === "auto" ? [true, false] : [false, true]);
      await act(async () => { fakeDeck.actions.setSnapshot(withUpdate(release({ prepared: "failed" }))); });
      expect([offer.autoUpdate, offer.updateNotice]).toEqual(m === "auto" ? [true, false] : [false, true]);
    }
    // Mode auto waits for the quiet retries after one or two failed attempts (no install screen for a short drop);
    // the manual notice does not wait.
    fakeDeck.reset({ profile: mode("auto"), snapshot: withUpdate(release({ prepared: "failed", prepareFailures: 1 })) });
    await render(<Probe key="auto-one-failure" />);
    expect(offer.autoUpdate).toBe(false);
    await act(async () => { fakeDeck.actions.setSnapshot(withUpdate(release({ prepared: "failed", prepareFailures: 3 }))); });
    expect(offer.autoUpdate).toBe(true);
    fakeDeck.reset({ profile: mode("manual"), snapshot: withUpdate(release({ prepared: "failed", prepareFailures: 1 })) });
    await render(<Probe key="manual-one-failure" />);
    expect(offer.updateNotice).toBe(true);
    // A copy that cannot install never downloads: its notice (with the link to GitHub) does not wait for it.
    fakeDeck.reset({ profile: mode("manual"), snapshot: withUpdate(release({ canInstall: false, prepared: null })) });
    await render(<Probe />);
    expect(offer.updateNotice).toBe(true);
  });
});

describe("useCommunityOffer", () => {
  let offer: ReturnType<typeof useCommunityOffer>;
  type Flags = { ready?: boolean; blocked?: boolean; setupOpen?: boolean; editing?: boolean; busy?: boolean; free?: boolean };
  function Probe({ ready = true, blocked = false, setupOpen = false, editing = false, busy = false, free = true }: Flags) {
    offer = useCommunityOffer(useProfile().settings.onboarding, { ready, blocked, setupOpen, editing, busy, free });
    return null;
  }
  const withOnboarding = (onboarding: Onboarding) => { const p = defaultProfile(); p.settings.onboarding = onboarding; return p; };
  const community = () => fakeDeck.profile.settings.onboarding?.community;
  const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it("starts the waiting time once, but not during the setup, the layout editor or after a failed start", async () => {
    fakeDeck.reset({ profile: withOnboarding({ setup: "done" }) });
    await render(<Probe setupOpen />);
    await render(<Probe editing />);
    await render(<Probe blocked />);
    expect(community()).toBeUndefined();
    await render(<Probe />);
    expect(community()).toEqual({ since: NOW });
    // Bookkeeping, not an undo step.
    expect(fakeDeck.actions.update).toHaveBeenCalledWith(expect.any(Function), { history: false });
    // Once: later profile edits do not start it again.
    const calls = fakeDeck.actions.update.mock.calls.length;
    await act(async () => fakeDeck.actions.update((p: Profile) => { p.settings.dnd = !p.settings.dnd; }));
    await render(<Probe />);
    expect(fakeDeck.actions.update.mock.calls.length).toBe(calls + 1);
    expect(community()).toEqual({ since: NOW });
  });

  it("ends the offer for a member of the server", async () => {
    fakeDeck.reset({ profile: withOnboarding({ setup: "done", community: { since: NOW } }), snapshot: { ...emptySnapshot, discord: { community: true } } as Snapshot });
    await render(<Probe />);
    expect(community()?.done).toBe(true);
  });

  it("appears days after the setup, at the earliest two minutes after the start, only while nothing else is offered", async () => {
    fakeDeck.reset({ profile: withOnboarding({ setup: "done", community: { since: NOW - firstOfferAfter } }) });
    await render(<Probe />);
    expect(offer.notice).toBe(false);
    await later(121_000);
    await render(<Probe free={false} />);
    expect(offer.notice).toBe(false);
    await render(<Probe />);
    expect(offer.notice).toBe(true);
  });

  it("never appears in a session that already showed the setup, the tour or what's new", async () => {
    fakeDeck.reset({ profile: withOnboarding({ setup: "done", community: { since: NOW - firstOfferAfter } }) });
    await render(<Probe busy />);
    await render(<Probe />);
    await later(121_000);
    await render(<Probe />);
    expect(offer.notice).toBe(false);
  });

  it("comes back once after Später, then Nein, danke ends it", async () => {
    fakeDeck.reset({ profile: withOnboarding({ setup: "done", community: { since: NOW - firstOfferAfter } }) });
    await render(<Probe />);
    expect(offer.lastChance).toBe(false);
    await act(async () => offer.later());
    expect(community()?.later).toBe(NOW + laterPause);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("EmberDeck fragt in zwei Wochen noch ein letztes Mal.");
    expect(offer.lastChance).toBe(true);
    await act(async () => offer.later());
    expect(community()?.done).toBe(true);
    expect(fakeDeck.actions.toast).toHaveBeenCalledTimes(1);
  });

  it("opens the server and ends the offer, or ends it for someone already there", async () => {
    fakeDeck.reset({ profile: withOnboarding({ setup: "done", community: { since: NOW - firstOfferAfter } }) });
    await render(<Probe />);
    await act(async () => offer.join());
    expect(community()?.done).toBe(true);
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("system.open", { name: "community" });
    fakeDeck.reset({ profile: withOnboarding({ setup: "done", community: { since: NOW - firstOfferAfter } }) });
    await render(<Probe />);
    await act(async () => offer.member());
    expect(community()?.done).toBe(true);
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
  });
});
