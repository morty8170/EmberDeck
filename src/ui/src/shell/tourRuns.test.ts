// The tour and the setup re-run as values (shell/tourRuns.ts): which run starts and where it continues, what is saved
// afterwards, that the what's-new tour leaves the regular progress alone, and the backup before the setup runs again.
import { describe, expect, it } from "vitest";
import { chapterById, chaptersFor, firstTourFor } from "../onboarding/tourChapters";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { isNewsRun, setupBackup, tourRunFor, withTourProgress } from "./tourRuns";

const withResume = (chapter: string, step: number) => {
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", tour: { done: [], resume: { chapter, step } } };
  return profile;
};

describe("tourRunFor", () => {
  it("runs all chapters that fit from the start when none are given", () => {
    const run = tourRunFor(withResume("edit", 1), emptySnapshot);
    expect(run?.chapters.map((c) => c.id)).toEqual(chaptersFor(defaultProfile(), emptySnapshot).map((c) => c.id));
    expect([run?.chapter, run?.step]).toEqual([0, 0]);
  });

  it("runs all chapters that fit the usage: with Handy & Tablet alone the device centre's, none of the panel's grid", () => {
    const run = tourRunFor(defaultProfile(), emptySnapshot, undefined, "devices");
    expect(run?.chapters.map((c) => c.id)).toEqual(chaptersFor(defaultProfile(), emptySnapshot, { usage: "devices" }).map((c) => c.id));
    expect(run?.chapters[0].id).toBe("devices");
    expect(run?.chapters.map((c) => c.id)).not.toContain("basics");
  });

  it("continues a paused chapter among the given ones, never past its last step", () => {
    const firstTour = firstTourFor("panel");
    const steps = chapterById("edit")!.steps.length;
    expect(tourRunFor(withResume("edit", 1), emptySnapshot, firstTour)).toMatchObject({ chapter: 1, step: 1 });
    expect(tourRunFor(withResume("edit", 99), emptySnapshot, firstTour)).toMatchObject({ chapter: 1, step: steps - 1 });
    expect(tourRunFor(withResume("somewhere-else", 2), emptySnapshot, firstTour)).toMatchObject({ chapter: 0, step: 0 });
  });

  it("drops unknown chapters and starts nothing without any", () => {
    expect(tourRunFor(defaultProfile(), emptySnapshot, ["no-such-chapter", "edit"])?.chapters.map((c) => c.id)).toEqual(["edit"]);
    expect(tourRunFor(defaultProfile(), emptySnapshot, ["no-such-chapter"])).toBeNull();
  });
});

describe("withTourProgress", () => {
  it("adds finished chapters once, keeps the last 30 and the refusal, and remembers where to continue", () => {
    const done = Array.from({ length: 30 }, (_, i) => `c${i}`);
    const next = withTourProgress({ setup: "done", seenVersion: "0.25.2", tour: { done, dismissed: true } }, ["c29", "edit"], { chapter: "basics", step: 2 });
    expect(next.tour?.done).toHaveLength(30);
    expect(next.tour?.done.at(-1)).toBe("edit");
    expect(next.tour?.done[0]).toBe("c1");
    expect(next.tour?.dismissed).toBe(true);
    expect(next.tour?.resume).toEqual({ chapter: "basics", step: 2 });
    expect(next.seenVersion).toBe("0.25.2");
  });

  it("starts the progress when there is none and drops the resume point when the tour ended", () => {
    expect(withTourProgress(undefined, ["basics"])).toEqual({ tour: { done: ["basics"], dismissed: undefined, resume: undefined } });
  });
});

describe("isNewsRun", () => {
  it("is true only when every chapter is a what's-new chapter", () => {
    const news = { id: "news-0.26.0", name: "Neu", summary: "", steps: [] };
    expect(isNewsRun({ chapters: [news], chapter: 0, step: 0 })).toBe(true);
    expect(isNewsRun({ chapters: [news, chapterById("basics")!], chapter: 0, step: 0 })).toBe(false);
    expect(isNewsRun({ chapters: [], chapter: 0, step: 0 })).toBe(false);
    expect(isNewsRun(null)).toBe(false);
  });
});

describe("setupBackup", () => {
  it("keeps the profile as a finished setup without touching the original", () => {
    const profile = defaultProfile();
    profile.settings.onboarding = { step: "preset", rerun: true, apply: "add", seenVersion: "0.25.2" };
    const backup = setupBackup(profile);
    expect(backup.settings.onboarding).toEqual({ step: undefined, rerun: undefined, apply: undefined, setup: "done", seenVersion: "0.25.2" });
    expect(profile.settings.onboarding.rerun).toBe(true);
    expect(backup.layouts).toEqual(profile.layouts);
    expect(backup.layouts).not.toBe(profile.layouts);
  });

  it("keeps a skipped setup skipped", () => {
    const profile = defaultProfile();
    profile.settings.onboarding = { setup: "skipped" };
    expect(setupBackup(profile).settings.onboarding?.setup).toBe("skipped");
  });
});
