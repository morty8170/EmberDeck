import { afterEach, describe, expect, it } from "vitest";
import { defaultProfile, loadRepairedProfile, loadSavedProfile, newWidget, ProfileError, profileErrorText, profileSchema, savedByNewer, validPingTarget, validateProfile } from "./profile";
import { comboFromEvent, defaultHotkeys, typedCharacter } from "./hotkeys";
import { setLanguage } from "./i18n";
import type { Profile } from "./types";

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
afterEach(() => setLanguage("de"));

describe("profile check messages", () => {
  it("say where a widget setting is wrong, without its content", () => {
    const p = defaultProfile();
    const widget = newWidget("sensors", 0, 0);
    widget.config.title = "x".repeat(61);
    p.layouts.gaming = [{ id: "g", name: "Seite", widgets: [widget] }];
    let error: unknown;
    try { validateProfile(copy(p)); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(ProfileError);
    expect((error as ProfileError).path).toEqual({ mode: "gaming", page: 0, widget: "sensors", field: "title" });
    expect((error as Error).message).toBe("Ungültige Widget-Konfiguration.");
    expect(profileErrorText(error)).toBe("Ungültige Widget-Konfiguration. (Ansicht Gaming, Seite 1, Widget Hardware, Feld title)");
    expect(profileErrorText(error)).not.toContain("xxx");
    setLanguage("en");
    expect(profileErrorText(error)).toMatch(/^Invalid widget configuration\. \(View Gaming, Page 1, Widget .+, Field title\)$/);
  });
  it("name the setting and the shortcut", () => {
    const p = defaultProfile();
    expect(() => validateProfile({ ...copy(p), settings: { ...copy(p).settings, accent: "rot" } })).toThrow(expect.objectContaining({ path: { setting: "accent" } }));
    const q = copy(p);
    (q.shortcuts[1] as { type: string }).type = "vi rus";
    expect(() => validateProfile(q)).toThrow(expect.objectContaining({ path: { shortcut: 1 } }));
  });
});

describe("missing settings", () => {
  it("get their defaults instead of rejecting the profile", () => {
    const p = copy(defaultProfile()) as unknown as { settings: Record<string, unknown> };
    for (const key of ["columns", "modeDelay", "popupSeconds", "accent", "weather", "notificationSources", "dnd"]) delete p.settings[key];
    const loaded = validateProfile(p);
    expect(loaded.settings.columns).toBe(12);
    expect(loaded.settings.modeDelay).toBe(5);
    expect(loaded.settings.popupSeconds).toBe(7);
    expect(loaded.settings.accent).toBe("#ffb47a");
    expect(loaded.settings.weather.enabled).toBe(false);
    expect(loaded.settings.dnd).toBe(false);
  });
  it("still reject a value that is there but wrong", () => {
    const p = copy(defaultProfile());
    expect(() => validateProfile({ ...p, settings: { ...p.settings, columns: 7 } })).toThrow();
  });
  it("keep the one-time switch-off of the automatic view for old profiles", () => {
    const p = copy(defaultProfile()) as unknown as { settings: Record<string, unknown> };
    p.settings.autoMode = true; delete p.settings.autoModeReviewed;
    expect(validateProfile(p).settings.autoMode).toBe(false);
  });
});

describe("schema and saving version", () => {
  it("stamps the schema and runs each migration once", () => {
    const p = copy(defaultProfile());
    delete p.settings.schema;
    p.settings.weather = { ...p.settings.weather, enabled: true };
    const loaded = loadSavedProfile(p);
    expect(loaded.settings.schema).toBe(profileSchema);
    // Weather switched on without a place (0/0) is switched off.
    expect(loaded.settings.weather.enabled).toBe(false);
    // A profile at the current schema is not migrated again: here the place is chosen by hand as 0/0 on purpose.
    const current = copy(loaded); current.settings.weather.enabled = true;
    expect(loadSavedProfile(current).settings.weather.enabled).toBe(true);
  });
  it("migrates imports, switches and backups the same way", () => {
    const p = copy(defaultProfile());
    p.settings.weather.enabled = true;
    expect(loadRepairedProfile(p).profile.settings.schema).toBe(profileSchema);
    expect(loadRepairedProfile(p).profile.settings.weather.enabled).toBe(false);
  });
  it("keeps a chosen place switched on", () => {
    const p = copy(defaultProfile());
    p.settings.weather = { ...p.settings.weather, enabled: true, latitude: 52.52, longitude: 13.4 };
    expect(loadSavedProfile(p).settings.weather.enabled).toBe(true);
  });
  it("marks profiles from 0.26.0 and before for the one-time card about the Claude limits", () => {
    // Discord 1581469578171646049: 0.26.0 made the automatic refresh opt-in without saying so.
    const from = (savedBy: string | undefined, change: (p: Profile) => void = () => undefined) => {
      const p: Profile = copy(defaultProfile());
      delete p.settings.schema;
      if (savedBy) p.settings.savedBy = savedBy; else delete p.settings.savedBy;
      p.settings.onboarding = { setup: "done" };
      change(p);
      return loadSavedProfile(p).settings.onboarding?.claudeLimitsNotice;
    };
    expect(from("0.26.0")).toBe(true);
    expect(from("0.25.2")).toBe(true);
    expect(from(undefined)).toBe(true);
    // A profile made by a later version, a choice already made, or a setup still running: no card.
    expect(from("0.26.1")).toBeUndefined();
    expect(from("0.26.0", (p) => { p.settings.claudeLimitsAuto = false; })).toBeUndefined();
    expect(from("0.26.0", (p) => { p.settings.claudeLimitsAuto = true; })).toBeUndefined();
    expect(from("0.26.0", (p) => { p.settings.onboarding = { step: "welcome" }; })).toBeUndefined();
    // Users of 0.26.0 already have schema 2: the migration still runs once for them, and not again afterwards.
    const current: Profile = copy(defaultProfile());
    current.settings.schema = 2; current.settings.savedBy = "0.26.0";
    const migrated = loadSavedProfile(current);
    expect(migrated.settings.onboarding?.claudeLimitsNotice).toBe(true);
    delete migrated.settings.onboarding!.claudeLimitsNotice;
    expect(loadSavedProfile(copy(migrated)).settings.onboarding?.claudeLimitsNotice).toBeUndefined();
    // A wrong value only drops the onboarding state, as for every other part of it.
    expect(validateProfile(copy({ ...current, settings: { ...current.settings, onboarding: { claudeLimitsNotice: "yes" } as unknown as Profile["settings"]["onboarding"] } })).settings.onboarding).toBeUndefined();
  });
  it("runs reduced motion (3), the Claude limits card (4) and the phone and tablet card (5) once each, in that order", () => {
    // All came after 0.26.0 (schema 2): a profile saved by 0.26.0 gets them, and keeps what is chosen afterwards.
    const old: Profile = copy(defaultProfile());
    old.settings.schema = 2; old.settings.savedBy = "0.26.0"; old.settings.reducedMotion = false;
    old.settings.onboarding = { setup: "done" };
    const migrated = loadSavedProfile(old);
    expect(profileSchema).toBe(12);
    expect(migrated.settings.schema).toBe(12);
    expect(migrated.settings.reducedMotion).toBe(true);
    expect(migrated.settings.onboarding?.claudeLimitsNotice).toBe(true);
    expect(migrated.settings.onboarding?.remoteOffer).toEqual({});
    migrated.settings.reducedMotion = false;
    delete migrated.settings.onboarding!.claudeLimitsNotice;
    const again = loadSavedProfile(copy(migrated));
    expect(again.settings.reducedMotion).toBe(false);
    expect(again.settings.onboarding?.claudeLimitsNotice).toBeUndefined();
    // Schema 3 already had reduced motion switched on once: only the card follows.
    const three: Profile = copy(old);
    three.settings.schema = 3;
    const fromThree = loadSavedProfile(three);
    expect(fromThree.settings.reducedMotion).toBe(false);
    expect(fromThree.settings.onboarding?.claudeLimitsNotice).toBe(true);
  });
  it("turns the old update mode off into manual and drops the dismissed version once (7)", () => {
    const old: Profile = copy(defaultProfile());
    old.settings.schema = 6;
    (old.settings as { updateMode?: string }).updateMode = "off";
    old.settings.updateSkip = "0.31.0";
    const migrated = loadSavedProfile(copy(old));
    expect(migrated.settings.schema).toBe(profileSchema);
    expect(migrated.settings.updateMode).toBe("manual");
    expect(migrated.settings.updateSkip).toBeUndefined();
    // "auto" and "manual" stay as they are.
    for (const kept of ["auto", "manual"] as const) {
      const p: Profile = copy(defaultProfile());
      p.settings.schema = 6; p.settings.updateMode = kept;
      expect(loadSavedProfile(p).settings.updateMode).toBe(kept);
    }
  });
  it("switches the night dimming of every device off once (6), then keeps what the user chooses", () => {
    // The phones and tablets dimmed to 15 % every night by default; now off unless the user switches it on.
    const old: Profile = copy(defaultProfile());
    old.settings.schema = 5;
    const standby = { dimNight: true, saver: "clock" as const, saverMinutes: 30, shift: true };
    old.deviceLayouts = [
      { id: "a", name: "Handy", form: "phone", mode: "auto", hidden: [], standby },
      { id: "b", name: "Tablet", form: "tablet", mode: "auto", hidden: [] },
    ];
    const migrated = loadSavedProfile(copy(old));
    expect(migrated.settings.schema).toBe(profileSchema);
    // Only the dimming changes; the other standby choices stay, a layout without its own choice gets the new default.
    expect(migrated.deviceLayouts?.[0].standby).toEqual({ ...standby, dimNight: false });
    expect(migrated.deviceLayouts?.[1].standby).toBeUndefined();
    // Switched on again afterwards: it stays on, a second start changes nothing.
    migrated.deviceLayouts![0].standby!.dimNight = true;
    expect(loadSavedProfile(copy(migrated)).deviceLayouts?.[0].standby?.dimNight).toBe(true);
  });
  it("drops the 0.32 usage numbers field once (8), so an imported or restored profile carries nothing about them", () => {
    // The decision is opt-in and lives on the PC (host UsageStats, usage-consent): a profile never switches it on.
    for (const value of [true, false]) {
      const old: Profile = copy(defaultProfile());
      old.settings.schema = 7; old.settings.usageStats = value;
      const migrated = loadSavedProfile(copy(old));
      expect(migrated.settings.schema).toBe(profileSchema);
      expect("usageStats" in migrated.settings).toBe(false);
    }
    // Nothing in a new profile or a migrated one ever writes it again.
    expect("usageStats" in defaultProfile().settings).toBe(false);
  });
  it("does not migrate a profile from a newer schema backwards", () => {
    const p = copy(defaultProfile());
    p.settings.schema = profileSchema + 5;
    expect(loadSavedProfile(p).settings.schema).toBe(profileSchema + 5);
  });
  it("names a newer saving version and accepts valid stamps only", () => {
    const p: Profile = copy(defaultProfile());
    p.settings.savedBy = "0.30.1";
    expect(savedByNewer(p, "0.26.0")).toBe("0.30.1");
    expect(savedByNewer(p, "0.30.1")).toBeNull();
    expect(savedByNewer(p, "1.0.0")).toBeNull();
    expect(() => validateProfile(p)).not.toThrow();
    expect(() => validateProfile({ ...p, settings: { ...p.settings, savedBy: "<script>" } })).toThrow();
    expect(() => validateProfile({ ...p, settings: { ...p.settings, schema: 1.5 } })).toThrow();
  });
});

describe("ping target", () => {
  it("accepts IP addresses only", () => {
    for (const ok of ["1.1.1.1", "198.51.100.7", "2606:4700:4700::1111", "fe80::1"]) expect(validPingTarget(ok), ok).toBe(true);
    for (const bad of ["example.com", "1.1.1", "256.1.1.1", "0.0.0.0", "::", "1:::2", "", "1.1.1.1 "]) expect(validPingTarget(bad), bad).toBe(false);
    const p = copy(defaultProfile());
    expect(() => validateProfile({ ...p, settings: { ...p.settings, pingTarget: "8.8.8.8" } })).not.toThrow();
    expect(() => validateProfile({ ...p, settings: { ...p.settings, pingTarget: "evil.example" } })).toThrow();
  });
});

describe("hotkey suggestions and AltGr", () => {
  const key = (code: string, key: string, shift = false) => ({ code, key, ctrlKey: true, altKey: true, shiftKey: shift, metaKey: false });
  it("suggest no Ctrl+Alt letter that types € or µ on a German keyboard", () => {
    const bindings = Object.values(defaultHotkeys.bindings);
    expect(bindings).not.toContain("Ctrl+Alt+E");
    expect(bindings).not.toContain("Ctrl+Alt+M");
    expect(bindings).not.toContain("Ctrl+Alt+Q");
  });
  it("recognise a combination that types a character on this layout", () => {
    expect(typedCharacter(key("KeyE", "€"))).toBe("€");
    expect(typedCharacter(key("KeyQ", "@"))).toBe("@");
    expect(typedCharacter(key("KeyE", "Ę", true))).toBe("Ę");
    expect(typedCharacter(key("KeyD", "d"))).toBeNull();
    expect(typedCharacter(key("KeyM", "M", true))).toBeNull();
    expect(typedCharacter(key("Digit1", "1"))).toBeNull();
    expect(typedCharacter(key("ArrowLeft", "ArrowLeft"))).toBeNull();
    expect(typedCharacter({ ...key("KeyE", "€"), ctrlKey: false })).toBeNull();
    expect(comboFromEvent(key("KeyE", "€"))).toBe("Ctrl+Alt+E");
  });
});
