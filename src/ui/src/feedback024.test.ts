// Tests for the 0.24 feedback round: calm decoration clock, what's-new tour selection, bridge timeouts and where the
// Spotify extras fit on a media card.
import { describe, expect, it } from "vitest";
import { decorClock } from "./decorThrottle";
import { compareVersions, isNewsChapter, newsTour, newsVersions } from "./onboarding/newsTour";
import { chapterById } from "./onboarding/tourChapters";
import { validOnboarding } from "./onboarding/validate";
import { spotifyExtras, timeoutFor } from "./layoutRules";

describe("decoration clock", () => {
  it("advances with real time while running", () => {
    const clock = decorClock();
    expect(clock.tick(1000, false)).toBe(0);
    expect(clock.tick(1042, false)).toBe(42);
    expect(clock.tick(1100, false)).toBe(100);
  });
  it("stands still while paused and resumes where it stopped", () => {
    const clock = decorClock();
    clock.tick(0, false); clock.tick(500, false);
    expect(clock.tick(5000, true)).toBe(500);
    expect(clock.tick(9000, true)).toBe(500);
    expect(clock.tick(9040, false)).toBe(540);
  });
  it("does not jump after the window was hidden for a long time", () => {
    const clock = decorClock();
    clock.tick(0, false);
    expect(clock.tick(60_000, false)).toBe(1000);
  });
});

describe("what's-new tour", () => {
  it("compares versions numerically", () => {
    expect(compareVersions("0.9.0", "0.10.0")).toBeLessThan(0);
    expect(compareVersions("0.24.0", "0.23.1")).toBeGreaterThan(0);
    expect(compareVersions("0.23.0", "0.23.0")).toBe(0);
    expect(compareVersions("0.23.0+abc", "0.23.0")).toBe(0);
  });
  it("collects every skipped version with a tour, oldest first", () => {
    expect(newsVersions("0.22.1", "0.24.0")).toEqual(["0.23.0", "0.24.0"]);
    expect(newsVersions("0.23.0", "0.24.0")).toEqual(["0.24.0"]);
  });
  it("offers no tour when nothing in between changed anything to find", () => {
    expect(newsTour("0.24.0", "0.24.0")).toBeNull();
    expect(newsTour("0.22.0", "0.22.1")).toBeNull();
    expect(newsTour(undefined, "0.22.1")).toBeNull();
  });
  it("without a recorded version only the current one counts", () => {
    expect(newsVersions(undefined, "0.24.0")).toEqual(["0.24.0"]);
  });
  it("keeps its chapter out of the saved tour progress, which would otherwise become invalid", () => {
    const chapter = newsTour("0.22.1", "0.24.0")!;
    expect(isNewsChapter(chapter.id)).toBe(true);
    expect(chapterById(chapter.id)).toBeUndefined();
    // Why: an unknown chapter name makes the whole onboarding state invalid, and the profile check then drops it.
    expect(validOnboarding({ seenVersion: "0.24.0", tour: { done: [chapter.id] } })).toBe(false);
    expect(validOnboarding({ seenVersion: "0.24.0", tour: { done: ["basics"] } })).toBe(true);
  });
  it("builds one chapter with all steps and returns to the start view at the end", () => {
    const chapter = newsTour("0.22.1", "0.24.0")!;
    expect(chapter.id).toBe("news-0.24.0");
    expect(chapter.exit).toBe("start");
    expect(chapter.steps.length).toBeGreaterThan(newsTour("0.23.0", "0.24.0")!.steps.length);
    expect(chapter.steps.every((s) => s.title && s.text)).toBe(true);
  });
});

describe("bridge timeouts", () => {
  it("waits as long as the person needs for agent answers and the Spotify sign-in", () => {
    expect(timeoutFor("request.answer")).toBe(600_000);
    // The host listens up to 5 minutes for Spotify's answer in the browser; until 0.23 the dashboard gave up after 90 s.
    expect(timeoutFor("spotify.signIn")).toBeGreaterThan(300_000);
    expect(timeoutFor("profiles.list")).toBe(90_000);
    // What a phone just added is on its card already; without an answer it goes again soon.
    for (const method of ["lists.add", "lists.tick", "notes.add"]) expect(timeoutFor(method)).toBe(10_000);
    // File and folder dialogs: until now the dashboard gave up after 90 s while the dialog was still open.
    for (const method of ["background.pick", "photos.pickFolder", "profile.import", "profile.export", "diagnostics.export", "games.scanFolder", "icon.pick", "capture.folder"])
      expect(timeoutFor(method)).toBe(600_000);
    expect([timeoutFor("games.library"), timeoutFor("capture.openFolder")]).toEqual([90_000, 90_000]);
    // A shortcut asks inside its own call, and its pauses may last a minute after that.
    expect(timeoutFor("shortcut.run")).toBe(600_000);
    // Not from a phone: a call made without a connection waits as long as this and would start something minutes later.
    expect(timeoutFor("shortcut.start")).toBe(90_000);
  });
});

describe("Spotify extras on the media card", () => {
  it("show only where they fit", () => {
    expect(spotifyExtras({ width: 200, height: 200 })).toEqual({ heart: false, library: false, next: false });
    expect(spotifyExtras({ width: 260, height: 200 })).toEqual({ heart: true, library: false, next: false });
    expect(spotifyExtras({ width: 420, height: 300 })).toEqual({ heart: true, library: true, next: false });
    expect(spotifyExtras({ width: 420, height: 700 }, true)).toEqual({ heart: true, library: true, next: true });
    expect(spotifyExtras({ width: 420, height: 520 }, true).next).toBe(false);
  });
  it("in a dialog (no card size) everything is available", () => {
    expect(spotifyExtras(undefined, true)).toEqual({ heart: true, library: true, next: true });
  });
});
