import { describe, expect, it } from "vitest";
import { defaultProfile, validateProfile } from "./profile";
import { activeModes, detectMode, nextMode, type ModeRules, type ModeState } from "./modes";
import { hasTimeTrigger, validModeTriggers, withTrigger, type ModeTriggers } from "./modeTriggers";
import type { Snapshot } from "./types";

const base = { sensors: [], oledActive: false, monitors: [], haStatus: "", codex: { status: "", sessions: [] }, claude: { status: "", sessions: [] } } as unknown as Snapshot;
const live = { ...base, media: { available: true, playing: true }, discord: { ready: true, voice: { id: "1", name: "Lounge" } }, activity: { foreground: "explorer", idleSeconds: 0, processes: [] } } as Snapshot;

describe("customisable automatic modes", () => {
  it("keeps the previous fixed priority without rules", () => {
    expect(detectMode(live, defaultProfile().settings)).toBe("discord");
  });
  it("respects a custom order and disabled modes", () => {
    const settings = { ...defaultProfile().settings, modeRules: { order: ["media" as const, "discord" as const] } };
    expect(detectMode(live, settings)).toBe("media");
    expect(detectMode(live, { ...settings, modeRules: { ...settings.modeRules, disabled: ["media" as const] } })).toBe("discord");
  });
  it("uses the chosen fallback and per-mode triggers", () => {
    const settings = { ...defaultProfile().settings, modeRules: { discordVoice: false, disabled: ["media" as const], fallback: "media" as const } };
    expect(detectMode(live, settings)).toBe("media");
    const dev = { ...live, media: undefined, discord: undefined, activity: { foreground: "WindowsTerminal.exe", idleSeconds: 0, processes: [] } } as Snapshot;
    expect(detectMode(dev, defaultProfile().settings)).toBe("standard");
    expect(detectMode(dev, { ...defaultProfile().settings, modeRules: { developmentApps: ["windowsterminal"] } })).toBe("development");
  });
});

describe("own triggers of every automatic view", () => {
  const quiet = { ...base, activity: { foreground: "vlc", idleSeconds: 0, processes: [] } } as Snapshot;
  const at = (hour: number, minute = 0) => new Date(2026, 11, 12, hour, minute);
  const settings = (triggers: ModeTriggers, extra: Partial<ModeRules> = {}) => ({ ...defaultProfile().settings, modeRules: { triggers, ...extra } });

  it("switches a view on for a program in the foreground, compared like Development's programs", () => {
    expect(detectMode(quiet, defaultProfile().settings, at(12))).toBe("standard");
    expect(detectMode(quiet, settings({ media: { apps: ["VLC.exe"] } }), at(12))).toBe("media");
    expect(detectMode(quiet, settings({ standby: { apps: ["vlc"] } }), at(12))).toBe("standby");
    // Another program in front does not count.
    expect(detectMode({ ...quiet, activity: { foreground: "explorer", idleSeconds: 0, processes: [] } } as Snapshot, settings({ media: { apps: ["vlc"] } }), at(12))).toBe("standard");
  });

  it("switches a view on in its time window, also past midnight like the evening profile", () => {
    const night = settings({ standby: { time: { from: 23, to: 7 } } });
    expect(detectMode(quiet, night, at(22, 59))).toBe("standard");
    expect(detectMode(quiet, night, at(23))).toBe("standby");
    expect(detectMode(quiet, night, at(3))).toBe("standby");
    expect(detectMode(quiet, night, at(6, 59))).toBe("standby");
    expect(detectMode(quiet, night, at(7))).toBe("standard");
    const evening = settings({ media: { time: { from: 18, to: 22 } } });
    expect(detectMode(quiet, evening, at(17, 59))).toBe("standard");
    expect(detectMode(quiet, evening, at(20))).toBe("media");
    expect(detectMode(quiet, evening, at(22))).toBe("standard");
    // The same hour for both never applies.
    expect(detectMode(quiet, settings({ media: { time: { from: 9, to: 9 } } }), at(9))).toBe("standard");
  });

  it("keeps the order: a higher view that applies still wins over a trigger, and a disabled view stays off", () => {
    const voice = { ...quiet, discord: { ready: true, voice: { id: "1", name: "Lounge" } } } as Snapshot;
    expect(detectMode(voice, settings({ media: { time: { from: 0, to: 23 } } }), at(12))).toBe("discord");
    expect(detectMode(voice, settings({ media: { time: { from: 0, to: 23 } } }, { order: ["media", "discord"] }), at(12))).toBe("media");
    expect(detectMode(quiet, settings({ media: { apps: ["vlc"] } }, { disabled: ["media"] }), at(12))).toBe("standard");
    expect(activeModes(quiet, settings({ gaming: { apps: ["vlc"] }, development: { time: { from: 10, to: 14 } } }), at(12))).toMatchObject({ gaming: true, development: true, media: false });
  });

  it("follows the clock through the delay like every other rule", () => {
    const evening = { ...settings({ media: { time: { from: 18, to: 22 } } }), autoMode: true };
    const state: ModeState = { current: "standard", candidate: "standard", since: 0 };
    const before = at(17, 59).getTime();
    expect(nextMode(state, quiet, evening, before)).toBe(state);
    const candidate = nextMode(state, quiet, evening, at(18).getTime());
    expect(candidate).toMatchObject({ current: "standard", candidate: "media" });
    expect(nextMode(candidate, quiet, evening, at(18).getTime() + evening.modeDelay * 1000).current).toBe("media");
  });

  it("asks for another check only while a view has a time window", () => {
    expect(hasTimeTrigger(undefined)).toBe(false);
    expect(hasTimeTrigger({ media: { apps: ["vlc"] } })).toBe(false);
    expect(hasTimeTrigger({ standby: { time: { from: 23, to: 7 } } })).toBe(true);
  });

  it("removes an empty trigger and blank program names", () => {
    expect(withTrigger({ media: { apps: ["vlc"] } }, "media", { apps: ["  ", ""] })).toEqual({});
    expect(withTrigger({}, "discord", { apps: [" obs64 ", ""], time: { from: 20, to: 23 } })).toEqual({ discord: { apps: ["obs64"], time: { from: 20, to: 23 } } });
  });

  it("accepts only valid triggers in the profile and leaves older profiles valid", () => {
    const views = ["gaming", "development", "discord", "media", "standby"];
    expect(validModeTriggers({}, views)).toBe(true);
    expect(validModeTriggers({ media: { apps: ["vlc"], time: { from: 21, to: 7 } } }, views)).toBe(true);
    expect(validModeTriggers({ standard: { apps: ["vlc"] } }, views)).toBe(false);
    expect(validModeTriggers({ media: { time: { from: 24, to: 7 } } }, views)).toBe(false);
    expect(validModeTriggers({ media: { time: { from: 7.5, to: 9 } } }, views)).toBe(false);
    expect(validModeTriggers({ media: { apps: Array(51).fill("x") } }, views)).toBe(false);
    expect(validModeTriggers({ media: { apps: ["x".repeat(101)] } }, views)).toBe(false);
    expect(validModeTriggers([], views)).toBe(false);
    const profile = defaultProfile();
    profile.settings.modeRules = { triggers: { media: { apps: ["vlc"], time: { from: 21, to: 7 } } } };
    expect(() => validateProfile(profile)).not.toThrow();
    const broken = defaultProfile();
    broken.settings.modeRules = { triggers: { media: { time: { from: -1, to: 7 } } } };
    expect(() => validateProfile(broken)).toThrow();
  });
});
