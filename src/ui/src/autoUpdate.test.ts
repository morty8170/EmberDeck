import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { autoUpdateFrom, autoUpdateMinimumAge, autoUpdateNote, autoUpdateReady, autoUpdateWaitingUntil, updateFailed, updateModeOf } from "./onboarding/updatePolicy";
import type { Profile, UpdateState } from "./types";

// When mode "auto" starts its countdown: release age, failed attempts, presence for all-users installations.
const now = Date.parse("2026-12-12T12:00:00Z");
const hours = (h: number) => new Date(now - h * 3600_000).toISOString();
const state = (extra: Partial<UpdateState> = {}): UpdateState => ({
  status: "available", current: "0.25.0", latest: "0.26.0", canInstall: true, publishedAt: hours(30), perUser: true, ...extra,
});
const ready = (u: UpdateState, extra: Partial<Parameters<typeof autoUpdateReady>[1]> = {}) =>
  autoUpdateReady(u, { mode: "auto", game: false, laterUntil: 0, idleSeconds: 5, now, ...extra });

describe("automatic updates", () => {
  it("install a release only once it is 30 minutes old", () => {
    expect(ready(state({ publishedAt: hours(30) }))).toBe(true);
    expect(ready(state({ publishedAt: hours(0.5) }))).toBe(true);
    expect(ready(state({ publishedAt: hours(0.4) }))).toBe(false);
    expect(autoUpdateWaitingUntil(state({ publishedAt: hours(0.4) }), "auto", now)).toBe(now + 6 * 60_000);
    expect(autoUpdateWaitingUntil(state({ publishedAt: hours(30) }), "auto", now)).toBeNull();
    // Mode "manual" never waits for the age: installing is by hand anyway.
    expect(autoUpdateWaitingUntil(state({ publishedAt: hours(0.4) }), "manual", now)).toBeNull();
    const host = readFileSync(join(__dirname, "../../EmberDeck/Services/UpdateService.cs"), "utf8");
    expect(host).toContain(`MinimumAge = TimeSpan.FromMinutes(${autoUpdateMinimumAge / 60_000});`);
  });

  it("count every saved mode but \"auto\" as by hand (the host reads it the same way for phones and tablets: RemoteUpdateTests.cs has this table too)", () => {
    const byHand = (settings: object) => updateModeOf(settings as Profile["settings"]) === "manual";
    expect([{}, { updateMode: "auto" }, { updateMode: "auto", updateCheck: false }, { updateCheck: true }].map(byHand)).toEqual([false, false, false, false]);
    expect([{ updateMode: "manual" }, { updateMode: "off" }, { updateCheck: false }].map(byHand)).toEqual([true, true, true]);
  });

  it("never install by themselves without a publication time", () => {
    expect(autoUpdateFrom(state({ publishedAt: null }))).toBeNull();
    expect(ready(state({ publishedAt: undefined }))).toBe(false);
  });

  it("do not try a version again whose update did not arrive, but a newer one", () => {
    expect(updateFailed(state({ failedVersion: "0.26.0" }))).toBe(true);
    expect(ready(state({ failedVersion: "0.26.0" }))).toBe(false);
    expect(ready(state({ failedVersion: "0.25.9" }))).toBe(true);
    expect(autoUpdateNote(state({ failedVersion: "0.26.0" }), "auto", now, false)).toContain("nicht abgeschlossen");
  });

  it("for all users start the countdown only while someone is at the PC", () => {
    expect(ready(state({ perUser: false }), { idleSeconds: 30 })).toBe(true);
    expect(ready(state({ perUser: false }), { idleSeconds: 3600 })).toBe(false);
    expect(ready(state({ perUser: false }), { idleSeconds: undefined })).toBe(false);
    // Just for me: no Windows confirmation, so presence does not matter.
    expect(ready(state({ perUser: true }), { idleSeconds: 3600 })).toBe(true);
  });

  it("keep the existing rules: no game, no error, not postponed, only installable copies", () => {
    expect(ready(state(), { game: true })).toBe(false);
    expect(ready(state({ error: "Fehler" }))).toBe(false);
    expect(ready(state(), { laterUntil: now + 1000 })).toBe(false);
    expect(ready(state({ canInstall: false }))).toBe(false);
    expect(ready(state(), { mode: "manual" })).toBe(false);
  });

  it("say when an automatic update waits for a game", () => {
    expect(autoUpdateNote(state({ deferred: "game" }), "auto", now, true)).toBe("Das Update wartet, bis das Spiel beendet ist.");
    expect(autoUpdateNote(state({ deferred: "game" }), "auto", now, false)).toBeNull();
  });
});
