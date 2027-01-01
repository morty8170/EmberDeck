// What a profile knows of its person: what they have seen, used once or allowed, and hints they took away. None of it travels: a copy for
// sharing leaves it out, and an import keeps this person's own. The table names every setting, so a new one asks here what it is.
import { describe, expect, it } from "vitest";
import { markImportedActions } from "./onboarding/fileMarks";
import { loadRepairedProfile, validateProfile } from "./profile";
import { deviceSettingNames, deviceSettings, keepDeviceSettings, shareableProfile } from "./profileShare";
import { profile034 } from "./test/savedProfiles";
import type { PageOptions, Profile } from "./types";

type Settings = Profile["settings"];
/** look: travels. person: never travels, and an import keeps what stands here. pc: the same, for what belongs to the PC. private: left out of
 * a copy for sharing, but the whole backup of a person brings it back. old: only profiles of earlier versions hold it, loading removes it. */
type Way = "look" | "person" | "pc" | "private" | "old";
const settings: Record<keyof Required<Settings>, Way> = {
  // First use: the setup, the tours, "Neu in EmberDeck", the invitations and their answers.
  onboarding: "person",
  // Hints taken away.
  securityHintDismissed: "person",
  // A yes: reading Discord's text channels, small requests on the person's Claude plan, updates that install by themselves.
  discordText: "person", claudeLimitsAuto: "person", updateMode: "person",
  // Field by field, see below.
  pages: "look",
  // No yes and no hint but the mark of a migration: without it loading takes the file for one from before 0.19.1 and switches its automatic
  // views off. The same goes for the migration state.
  autoModeReviewed: "look", schema: "look", savedBy: "look",
  // Choices that ask nobody for anything: a yes or a no of taste.
  claudeTurnNotices: "look", batteryReceivers: "look", notificationSources: "look", dnd: "look", sound: "look", popupSeconds: "look",
  displayId: "pc", fullscreen: "pc", hotkeys: "pc", gameProcesses: "pc", weather: "pc",
  games: "private", discordFavorites: "private", discordTextFavorites: "private", backgroundMedia: "private", musicAppsHidden: "private", pingTarget: "private",
  updateCheck: "old", updateSkip: "old", usageStats: "old",
  language: "look", background: "look", backgroundBrightness: "look", backgroundTint: "look", backgroundDim: "look", backgroundBlur: "look", accent: "look", savedAccents: "look",
  autoAccent: "look", dynamicBackground: "look", colors: "look", fontScale: "look", uiScale: "look", keepCursor: "look", radius: "look", gap: "look", transparency: "look",
  reducedTransparency: "look", reducedMotion: "look", hideTaskbar: "look", taskbarButton: "look", splash: "look", audioIsland: "look", visualizer: "look", dockItems: "look",
  autoMode: "look", modeDelay: "look", standbyAfter: "look", modeRules: "look", columns: "look", orientation: "look", evening: "look", fontFamily: "look", clockFont: "look",
  interfaceDesign: "look", glassStrength: "look", cardStyle: "look", style: "look", decor: "look", themes: "look", modeThemes: "look", beforeSeason: "look", clock24: "look",
  rateUnit: "look", standby: "look", viewBrightness: "look", widgetTemplates: "look", audioProfiles: "look",
};
const pages: Record<keyof Required<PageOptions>, "look" | "person"> = {
  gamingStats: "look", gamingLibrary: "look", gamingQuick: "look", mediaOutput: "look", discordTiles: "look", standbyWeather: "look", standbyCalendar: "look", standbyStatus: "look", standbySeconds: "look",
  // "This person has used the key": with it the PC would keep the last 30 seconds of its screen for somebody who never tapped it.
  gamingClip: "person",
  // "Nicht mehr zeigen" at the hint about an agent.
  codexHintOff: "person", claudeHintOff: "person",
};
const named = <T extends object>(table: T, way: Way) => (Object.keys(table) as (keyof T)[]).filter((key) => table[key] === way);

const file = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
/** The one who made the file said yes to everything, has seen everything and took every hint away. */
const theirs = { onboarding: { setup: "done", seenVersion: "9.9.0", interests: ["gaming"], community: { done: true }, tour: { done: ["basics"], dismissed: true } },
  securityHintDismissed: true, discordText: true, claudeLimitsAuto: true, updateMode: "auto" } satisfies Partial<Settings>;
const theirPages = { gamingClip: true, codexHintOff: true, claudeHintOff: true } satisfies PageOptions;
const other = (): Profile => { const p = profile034(); Object.assign(p.settings, file(theirs)); p.settings.pages = { ...p.settings.pages, ...theirPages }; return p; };
const plain = (): Profile => {
  const p = profile034();
  for (const key of named(settings, "person")) delete p.settings[key];
  return p;
};
const shown = (p: Profile) => ({ ...Object.fromEntries(named(settings, "person").map((key) => [key, p.settings[key]])), pages: Object.fromEntries(named(pages, "person").map((key) => [key, p.settings.pages?.[key]])) });

describe("what a profile knows of its person", () => {
  it("is what these tests bring along, no field less", () => {
    expect(Object.keys(theirs).sort()).toEqual(named(settings, "person").sort());
    expect(Object.keys(theirPages).sort()).toEqual(named(pages, "person").sort());
    expect(() => validateProfile(file(other()))).not.toThrow();
    // Each one that would be missed after an import has a name for the message.
    expect([...deviceSettings].sort()).toEqual([...named(settings, "pc"), "discordText", "claudeLimitsAuto", "updateMode"].sort());
    expect(Object.keys(deviceSettingNames).sort()).toEqual([...deviceSettings].sort());
  });

  it("stays out of a copy for sharing, and the look goes along", () => {
    const from = other(), shared = shareableProfile(from);
    for (const key of [...named(settings, "person"), ...named(settings, "private")]) expect([key, Object.hasOwn(shared.settings, key)]).toEqual([key, false]);
    for (const key of named(pages, "person")) expect([key, Object.hasOwn(shared.settings.pages!, key)]).toEqual([key, false]);
    for (const key of named(settings, "look").filter((one) => Object.hasOwn(from.settings, one))) expect([key, Object.hasOwn(shared.settings, key)]).toEqual([key, true]);
    expect(shared.settings.pages).toEqual(profile034().settings.pages);
    // What only a later version knows may be about the person: nobody here can say.
    (from.settings.pages as Record<string, unknown>).seenSomething = true;
    expect(shareableProfile(from).settings.pages).toEqual(profile034().settings.pages);
    // Nothing but that: no empty rest. The copy loads as it is, with the automatic views as they were, and opens no setup.
    from.settings.pages = { ...theirPages };
    expect(Object.hasOwn(shareableProfile(from).settings, "pages")).toBe(false);
    const loaded = loadRepairedProfile(file(shared));
    expect(loaded.repairs).toEqual([]);
    expect(loaded.profile.settings.autoMode).toBe(true);
    expect(loaded.profile.settings.onboarding).toBeUndefined();
  });

  it("is this person's own after an import, whatever the file says", () => {
    const mine = plain();
    mine.settings.pages = { gamingQuick: false };
    const nothing = keepDeviceSettings(loadRepairedProfile(file(other())).profile, mine);
    expect(shown(nothing.profile)).toEqual(shown(mine));
    // The look of the pages comes with the file.
    expect(nothing.profile.settings.pages).toEqual(profile034().settings.pages);
    expect(nothing.kept).toEqual(expect.arrayContaining(["discordText", "claudeLimitsAuto"]));
    // Missing says the same as "auto": nothing was kept from anybody.
    expect(nothing.kept).not.toContain("updateMode");
    // The other way round: what this person used and allowed is not lost by a file that knows nothing of it.
    const own = other();
    own.settings.updateMode = "manual";
    const all = keepDeviceSettings(loadRepairedProfile(file(plain())).profile, own);
    expect(shown(all.profile)).toEqual(shown(own));
    expect(all.kept).toEqual(expect.arrayContaining(["discordText", "claudeLimitsAuto", "updateMode"]));
    expect(() => validateProfile(file(all.profile))).not.toThrow();
    // The same on both sides is nothing to tell.
    expect(keepDeviceSettings(file(own), own).kept).toEqual([]);
  });

  it("brings no yes and no hint taken away where this PC's profile cannot be read; how far the setup came stays", () => {
    const taken = markImportedActions(file(other()));
    expect(shown(taken)).toEqual({ ...shown(plain()), onboarding: theirs.onboarding, updateMode: "auto" });
    expect(taken.settings.pages).toEqual(profile034().settings.pages);
  });
});
