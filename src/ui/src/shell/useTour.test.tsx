// Component tests (happy-dom, no host) for useTour and useSetupRerun: when what's new is offered, how a tour starts,
// pauses and ends (the what's-new tour leaves the regular progress alone), the tour offer, and the setup run again with
// its backup. DeckContext is a fake. Versions are invented except the release notes the app ships.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { useProfile } from "../DeckContext";
import { earlierTours, tours } from "../onboarding/newsTour";
import { firstTourFor } from "../onboarding/tourChapters";
import { releaseFor, releases } from "../onboarding/whatsNew";
import { defaultProfile } from "../profile";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, render } from "../test/dom";
import type { Profile, Usage } from "../types";
import { useSetupRerun, useTour } from "./useTour";

const seen = (version: string) => { const p = defaultProfile(); p.settings.onboarding = { setup: "done", seenVersion: version, tour: { done: ["basics"] } }; return p; };
let tour: ReturnType<typeof useTour>;
let leave: ReturnType<typeof vi.fn<() => void>>;
type Props = { version?: string; ready?: boolean; blocked?: boolean; setupOpen?: boolean; held?: boolean; usage?: Usage | null };
function Probe({ version = "0.25.2", ready = true, blocked = false, setupOpen = false, held = false, usage = null }: Props) {
  tour = useTour({ profile: useProfile(), version, ready, blocked, setupOpen, leave, held, usage });
  return null;
}
const onboarding = () => fakeDeck.profile.settings.onboarding;
const firstTour = firstTourFor("panel");

beforeEach(() => {
  fakeDeck.reset({ profile: seen("0.25.1") });
  leave = vi.fn<() => void>();
});
afterEach(cleanup);

describe("useTour: what's new", () => {
  it("offers what's new once the app is ready, and counts the version as seen when closed", async () => {
    await render(<Probe ready={false} />);
    expect(tour.hint).toBeNull();
    await render(<Probe />);
    expect(tour.hint).toBe("news");
    await act(async () => tour.closeNews());
    expect(tour.hint).toBeNull();
    expect(onboarding()?.seenVersion).toBe("0.25.2");
  });

  it("closing it never counts as an answer about the anonymous usage numbers", async () => {
    await render(<Probe />);
    await act(async () => tour.closeNews());
    expect(fakeDeck.profile.settings.usageStats).toBeUndefined();
    expect(fakeDeck.actions.run.mock.calls.some(([method]) => method.startsWith("usage."))).toBe(false);
  });

  it("waits while the question about the anonymous usage numbers is due, and comes right after it", async () => {
    await render(<Probe held />);
    expect(tour.hint).toBeNull();
    expect(tour.newsPending).toBe(false);
    await render(<Probe />);
    expect(tour.hint).toBe("news");
  });

  it("0.33.1 is quiet: no card after the update (only the question comes), counted as seen, also from 0.32.0", async () => {
    for (const before of ["0.33.0", "0.32.0"]) {
      fakeDeck.reset({ profile: seen(before) });
      await render(<Probe version="0.33.1" />);
      expect(tour.hint).toBeNull();
      expect(tour.newsPending).toBe(false);
      expect(onboarding()?.seenVersion).toBe("0.33.1");
      cleanup();
    }
    // The next ordinary version shows its card as always.
    const { releaseFor } = await import("../onboarding/whatsNew");
    expect(releaseFor("0.33.1")?.quiet).toBe(true);
    expect(releaseFor("0.33.0")?.quiet).toBe(false);
    fakeDeck.reset({ profile: seen("0.25.1") });
    await render(<Probe />);
    expect(tour.hint).toBe("news");
  });

  it("waits for the setup and never comes after a failed start", async () => {
    await render(<Probe setupOpen />);
    expect(tour.hint).toBeNull();
    cleanup();
    await render(<Probe blocked />);
    expect(tour.hint).toBeNull();
  });

  it("does not come back with later profile edits", async () => {
    await render(<Probe />);
    await act(async () => tour.closeNews());
    // Seen again as "not seen" by a later edit: nothing reopens it in this session.
    await act(async () => fakeDeck.actions.update((p: Profile) => { p.settings.onboarding = { ...p.settings.onboarding, seenVersion: "0.25.1" }; }));
    await render(<Probe />);
    expect(tour.hint).toBeNull();
  });

  it("says nothing for a version already seen", async () => {
    fakeDeck.reset({ profile: seen("0.25.2") });
    await render(<Probe />);
    expect(tour.hint).toBeNull();
  });
});

describe("useTour: the design question on the card of 0.35", () => {
  // Another start of EmberDeck with the profile as it was saved.
  const restart = async (version: string) => { cleanup(); fakeDeck.reset({ profile: structuredClone(fakeDeck.profile) }); await render(<Probe version={version} />); };
  beforeEach(() => fakeDeck.reset({ profile: seen("0.34.0") }));

  it("comes once with the card; closing it without a choice leaves the setting empty and never asks again", async () => {
    await render(<Probe version="0.35.0" />);
    expect([tour.hint, tour.newsDesign]).toEqual(["news", true]);
    await act(async () => tour.closeNews());
    expect([tour.hint, tour.newsDesign]).toEqual([null, false]);
    expect("interfaceDesign" in fakeDeck.profile.settings).toBe(false);
    await restart("0.35.0");
    expect(tour.hint).toBeNull();
    await restart("0.36.0");
    expect(tour.newsDesign).toBe(false);
  });

  it("stays on the question while a design is tried, and asks nobody who chose one before", async () => {
    await render(<Probe version="0.35.0" />);
    await act(async () => fakeDeck.actions.update((p: Profile) => { p.settings.interfaceDesign = "glass"; }));
    expect(tour.newsDesign).toBe(true);
    // Closed or not: the next start does not ask again.
    await restart("0.35.0");
    expect([tour.hint, tour.newsDesign]).toEqual(["news", false]);
  });

  it("left alone it goes without recording anything and comes again at the next start", async () => {
    await render(<Probe version="0.35.0" />);
    await act(async () => tour.postponeNews());
    expect(tour.hint).toBeNull();
    expect(onboarding()?.seenVersion).toBe("0.34.0");
    await restart("0.35.0");
    expect([tour.hint, tour.newsDesign]).toEqual(["news", true]);
  });

  it("Weiter is remembered in the profile, so a restart before the card is closed does not ask again", async () => {
    await render(<Probe version="0.35.0" />);
    await act(async () => tour.passDesign());
    expect([tour.hint, tour.newsDesign]).toEqual(["news", false]);
    expect([onboarding()?.seenVersion, onboarding()?.designAsked]).toEqual(["0.34.0", true]);
    await restart("0.35.0");
    expect([tour.hint, tour.newsDesign]).toEqual(["news", false]);
  });

  describe("a quiet version right after 0.34", () => {
    // An invented quiet fix release; the real notes stay as they are.
    const quiet = { ...releaseFor("0.33.1")!, version: "0.35.9" };
    beforeEach(() => { releases.unshift(quiet); });
    afterEach(() => { releases.splice(releases.indexOf(quiet), 1); });

    it("asks the question once, alone, and records no tour", async () => {
      await render(<Probe version="0.35.9" />);
      expect([tour.hint, tour.newsDesign, tour.newsQuiet]).toEqual(["news", true, true]);
      await act(async () => tour.closeNews());
      expect(onboarding()?.seenVersion).toBe("0.35.9");
      expect(onboarding()?.toursOffered).toBeUndefined();
      await restart("0.35.9");
      expect(tour.hint).toBeNull();
    });

    it("stays quiet for everyone who was asked or chose a design", async () => {
      for (const change of [(p: Profile) => { p.settings.onboarding!.seenVersion = "0.35.0"; }, (p: Profile) => { p.settings.interfaceDesign = "glass"; }, (p: Profile) => { p.settings.onboarding!.designAsked = true; }]) {
        const profile = seen("0.34.0");
        change(profile);
        fakeDeck.reset({ profile });
        await render(<Probe version="0.35.9" />);
        expect(tour.hint).toBeNull();
        expect(onboarding()?.seenVersion).toBe("0.35.9");
        cleanup();
      }
    });
  });

  it("is not asked before 0.35 nor during the setup", async () => {
    fakeDeck.reset({ profile: seen("0.33.1") });
    await render(<Probe version="0.34.0" />);
    expect([tour.hint, tour.newsDesign]).toEqual(["news", false]);
    cleanup();
    fakeDeck.reset({ profile: seen("0.34.0") });
    await render(<Probe version="0.35.0" setupOpen />);
    expect([tour.hint, tour.newsDesign]).toEqual([null, false]);
  });
});

describe("useTour: skipped what's-new tours", () => {
  it("one skipped tour rides along on the card, and closing it records both", async () => {
    fakeDeck.reset({ profile: seen("0.29.0") });
    await render(<Probe version="0.31.0" />);
    expect(tour.hint).toBe("news");
    expect(tour.newsEarlier).toBe(false);
    expect(tour.newsChapter?.name).toBe("Neu in 0.30.0–0.31.0");
    await act(async () => tour.closeNews());
    expect(onboarding()?.seenVersion).toBe("0.31.0");
    expect(onboarding()?.toursOffered).toEqual(expect.arrayContaining(["0.30.0", "0.31.0"]));
    expect(earlierTours(onboarding(), "0.34.0").map((e) => e.id)).not.toContain("0.30.0");
  });

  it("two skipped tours are too many: the card says so, and closing it leaves them in Hilfe & Info", async () => {
    fakeDeck.reset({ profile: seen("0.28.0") });
    await render(<Probe version="0.31.0" />);
    expect(tour.newsEarlier).toBe(true);
    expect(tour.newsChapter?.id).toBe("news-0.31.0");
    await act(async () => tour.closeNews());
    expect(onboarding()?.toursOffered).toContain("0.31.0");
    expect(onboarding()?.toursOffered).not.toContain("0.30.0");
    expect(earlierTours(onboarding(), "0.34.0").map((e) => e.id)).toEqual(expect.arrayContaining(["0.30.0", "0.29.0"]));
  });

  it("a long gap: the card says so with one line, and closing it records only what it carried", async () => {
    fakeDeck.reset({ profile: seen("0.26.0") });
    await render(<Probe version="0.31.0" />);
    expect(tour.newsEarlier).toBe(true);
    expect(tour.newsChapter?.steps.length).toBe(tours["0.31.0"].length);
    await act(async () => tour.closeNews());
    expect(onboarding()?.toursOffered).toContain("0.31.0");
    expect(onboarding()?.toursOffered).not.toContain("0.28.0");
  });

  it("a quiet version records nothing about tours, so nothing is lost for the next card", async () => {
    fakeDeck.reset({ profile: seen("0.30.0") });
    await render(<Probe version="0.33.1" />);
    expect(tour.hint).toBeNull();
    expect(onboarding()?.seenVersion).toBe("0.33.1");
    expect(onboarding()?.toursOffered).toBeUndefined();
    // With the migrated marker: unchanged by the quiet release, and the 0.31 tour stays in the list.
    cleanup();
    fakeDeck.reset({ profile: (() => { const p = seen("0.30.0"); p.settings.onboarding!.toursOffered = ["0.30.0"]; return p; })() });
    await render(<Probe version="0.33.1" />);
    expect(onboarding()?.toursOffered).toEqual(["0.30.0"]);
    expect(earlierTours(onboarding(), "0.34.0").map((e) => e.id)).toContain("0.31.0");
  });

  it("an earlier tour started from Hilfe & Info runs on its own, counts as offered and leaves seenVersion alone", async () => {
    fakeDeck.reset({ profile: (() => { const p = seen("0.33.1"); p.settings.onboarding!.toursOffered = []; return p; })() });
    await render(<Probe version="0.33.1" />);
    const entry = earlierTours(onboarding(), "0.34.0")[0];
    await act(async () => tour.startEarlierTour(entry));
    expect(tour.tourRun?.chapters[0].id).toBe("news-earlier-0.31.0");
    expect(leave).toHaveBeenCalled();
    expect(onboarding()?.toursOffered).toEqual(["0.31.0"]);
    expect(onboarding()?.seenVersion).toBe("0.33.1");
    await act(async () => tour.endTour(["news-earlier-0.31.0"]));
    expect(onboarding()?.tour).toEqual({ done: ["basics"] });
    expect(earlierTours(onboarding(), "0.34.0").some((e) => e.id === "0.31.0")).toBe(false);
  });
});

describe("useTour: the tour", () => {
  it("starts with closed dialogs and no card, and saves where it was paused", async () => {
    await render(<Probe />);
    await act(async () => tour.startTour(firstTour));
    expect(leave).toHaveBeenCalled();
    expect(tour.hint).toBeNull();
    expect(tour.tourRun?.chapters.map((c) => c.id)).toEqual(firstTour);
    await act(async () => tour.pauseTour({ ...tour.tourRun!, chapter: 1, step: 2 }, ["basics"]));
    expect(tour.tourRun).toBeNull();
    expect(onboarding()?.tour?.resume).toEqual({ chapter: "edit", step: 2 });
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Tour pausiert. Weiter geht es unter Einstellungen → Hilfe & Info.");
  });

  it("saves the finished chapters at the end and says so only when something was finished", async () => {
    await render(<Probe />);
    await act(async () => tour.startTour(firstTour));
    await act(async () => tour.endTour([]));
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    await act(async () => tour.startTour(firstTour));
    await act(async () => tour.endTour(["basics", "edit"]));
    expect(onboarding()?.tour?.done).toEqual(["basics", "edit"]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Tour beendet. Weitere Bereiche erklärt dir Einstellungen → Hilfe & Info.");
  });

  it("says where Handy & Tablet is once its window closed with the tour; as the main view it is still there", async () => {
    await render(<Probe usage="both" />);
    await act(async () => tour.startTour(firstTourFor("both")));
    await act(async () => tour.endTour(["basics", "edit", "devices"]));
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Tour beendet. „Handy & Tablet“ findest du jederzeit in den Einstellungen.");
    await act(async () => tour.startTour(firstTourFor("both")));
    await act(async () => tour.endTour(["basics"]));
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Tour beendet. Weitere Bereiche erklärt dir Einstellungen → Hilfe & Info.");
    fakeDeck.actions.toast.mockClear();
    await render(<Probe usage="devices" />);
    await act(async () => tour.startTour(firstTourFor("devices")));
    await act(async () => tour.endTour(["devices"]));
    expect(fakeDeck.actions.toast).toHaveBeenCalledExactlyOnceWith("Tour beendet. Weitere Bereiche erklärt dir Einstellungen → Hilfe & Info.");
  });

  it("what's new leaves out what this window does not have", async () => {
    const chapter = { id: "news-0.35.0", name: "Neu", summary: "", steps: tours["0.35.0"] };
    const started = async (usage: Usage) => { await render(<Probe usage={usage} />); await act(async () => tour.startNewsTour(chapter)); return tour.tourRun!.chapters[0].steps; };
    expect(await started("both")).toEqual(chapter.steps);
    expect((await started("devices")).some((step) => step.enter === "edit")).toBe(false);
    expect((await started("panel")).some((step) => step.devicesOnly)).toBe(false);
  });

  it("leaves the regular progress alone after the what's-new tour", async () => {
    await render(<Probe />);
    const chapter = { id: "news-0.25.2", name: "Neu", summary: "", steps: [] };
    await act(async () => tour.startNewsTour(chapter));
    expect(tour.tourRun).toEqual({ chapters: [chapter], chapter: 0, step: 0 });
    await act(async () => tour.endTour(["news-0.25.2"]));
    expect(onboarding()?.tour).toEqual({ done: ["basics"] });
    await act(async () => tour.startNewsTour(chapter));
    await act(async () => tour.pauseTour(tour.tourRun!, []));
    expect(onboarding()?.tour).toEqual({ done: ["basics"] });
  });

  it("an offer not answered before a restart comes back once, before what's new; an answer ends it", async () => {
    const again = async () => { cleanup(); fakeDeck.reset({ profile: structuredClone(fakeDeck.profile) }); await render(<Probe version="0.35.0" />); };
    fakeDeck.reset({ profile: seen("0.34.0") });
    await render(<Probe version="0.34.0" />);
    await act(async () => tour.offerTour());
    await again();
    expect(tour.hint).toBe("tour");
    await again();
    expect(tour.hint).toBe("news");
    for (const answer of [() => tour.declineTour(), () => tour.startTour(firstTour)]) {
      fakeDeck.reset({ profile: seen("0.35.0") });
      await render(<Probe version="0.35.0" />);
      await act(async () => tour.offerTour());
      await act(async () => answer());
      expect(onboarding()?.tourOffer).toBeUndefined();
      await again();
      expect(tour.hint).toBeNull();
      cleanup();
    }
  });

  it("offers the tour after the setup, and Nein, danke keeps it in the help", async () => {
    fakeDeck.reset({ profile: seen("0.25.2") });
    await render(<Probe />);
    await act(async () => tour.offerTour());
    expect(tour.hint).toBe("tour");
    await act(async () => tour.declineTour());
    expect(tour.hint).toBeNull();
    expect(onboarding()?.tour?.dismissed).toBe(true);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Die Tour findest du unter Einstellungen → Hilfe & Info.");
  });
});

describe("useSetupRerun", () => {
  let rerun: ReturnType<typeof useSetupRerun>;
  let closeSettings: ReturnType<typeof vi.fn<() => void>>;
  function Rerun() { rerun = useSetupRerun(useProfile(), closeSettings); return null; }
  beforeEach(() => { closeSettings = vi.fn<() => void>(); });

  it("saves the profile as a slot first and then opens the setup; Abbrechen restores it", async () => {
    fakeDeck.actions.run.mockResolvedValue({ id: "slot" });
    await render(<Rerun />);
    const before = structuredClone(fakeDeck.profile);
    await act(async () => { await rerun.start(); });
    expect(closeSettings).toHaveBeenCalled();
    const [method, args] = fakeDeck.actions.run.mock.calls[0] as [string, { name: string; profile: Profile; auto: boolean }];
    expect(method).toBe("profiles.create");
    expect(args.auto).toBe(true);
    expect(args.name).toMatch(/^Vor der Einrichtung /);
    expect(args.profile.settings.onboarding?.setup).toBe("done");
    expect(onboarding()).toMatchObject({ step: "welcome", path: "custom", rerun: true });
    await act(async () => rerun.cancel());
    expect(fakeDeck.actions.replace).toHaveBeenCalled();
    expect(fakeDeck.profile.layouts).toEqual(before.layouts);
    expect(onboarding()?.rerun).toBeUndefined();
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Einrichtung abgebrochen. Der vorige Stand ist wiederhergestellt.");
  });

  it("says nothing of a state given back when it was refused", async () => {
    fakeDeck.actions.run.mockResolvedValue({ id: "slot" });
    await render(<Rerun />);
    await act(async () => { await rerun.start(); });
    fakeDeck.actions.replace.mockImplementationOnce(() => false);
    await act(async () => rerun.cancel());
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });

  it("does not open the setup when the slot could not be saved", async () => {
    await render(<Rerun />);
    await act(async () => { await rerun.start(); });
    expect(onboarding()?.rerun).toBeUndefined();
  });

  it("ends the setup as done when there is nothing to restore", async () => {
    fakeDeck.actions.run.mockResolvedValue({ id: "slot" });
    await render(<Rerun />);
    await act(async () => { await rerun.start(); });
    rerun.finish();
    await act(async () => rerun.cancel());
    expect(fakeDeck.actions.replace).not.toHaveBeenCalled();
    expect(onboarding()).toMatchObject({ setup: "done", rerun: undefined });
  });

  it("never carries a device choice over: not into the re-run, its backup or the end without a backup", async () => {
    // Left from an earlier run (e.g. "USB-Kabel" for an Android phone): a new run asks again.
    const left = { remoteDevice: "android", remoteVia: "usb" } as const;
    fakeDeck.reset({ profile: (() => { const p = seen("0.25.1"); p.settings.onboarding = { ...p.settings.onboarding, ...left }; return p; })() });
    fakeDeck.actions.run.mockResolvedValue({ id: "slot" });
    await render(<Rerun />);
    await act(async () => { await rerun.start(); });
    const backup = (fakeDeck.actions.run.mock.calls[0] as [string, { profile: Profile }])[1].profile;
    expect(backup.settings.onboarding?.remoteDevice).toBeUndefined();
    expect(backup.settings.onboarding?.remoteVia).toBeUndefined();
    expect(onboarding()).toMatchObject({ step: "welcome", rerun: true });
    expect(onboarding()?.remoteDevice).toBeUndefined();
    expect(onboarding()?.remoteVia).toBeUndefined();
    // Chosen in this run, then cancelled with nothing to restore: gone as well.
    await act(async () => fakeDeck.actions.update((p: Profile) => { p.settings.onboarding = { ...p.settings.onboarding, ...left }; }));
    rerun.finish();
    await act(async () => rerun.cancel());
    expect(onboarding()).toMatchObject({ setup: "done" });
    expect(onboarding()?.remoteDevice).toBeUndefined();
    expect(onboarding()?.remoteVia).toBeUndefined();
    // The phone and tablet part from the update card starts without it, too.
    await act(async () => fakeDeck.actions.update((p: Profile) => { p.settings.onboarding = { ...p.settings.onboarding, ...left }; }));
    await act(async () => { await rerun.start({ usage: "devices" }); });
    expect(onboarding()).toMatchObject({ step: "usage", path: "remote", usage: "devices" });
    expect(onboarding()?.remoteDevice).toBeUndefined();
    expect(onboarding()?.remoteVia).toBeUndefined();
  });
});
