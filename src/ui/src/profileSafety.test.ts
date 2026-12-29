// Profile safety: tolerant loading, no autosave after a failed start, import keeps this PC's device settings, and an
// export for sharing leaves personal values out.
import { describe, expect, it } from "vitest";
import { defaultProfile, loadRepairedProfile, newWidget, repairProfile, validateProfile } from "./profile";
import { newDeviceLayout } from "./deviceLayouts";
import { autosaveAllowed } from "./loadState";
import { keepDeviceSettings, shareableProfile } from "./profileShare";
import { currentValues } from "./themes";
import { modes, type Profile } from "./types";
import { setAppRepository } from "./appRepository";
import type { CustomWidget } from "./custom";

const copy = (p: Profile) => JSON.parse(JSON.stringify(p)) as Profile;

describe("an own widget with nothing in it yet", () => {
  it("is saved and read as it is; one whose content is broken is not", () => {
    const p = defaultProfile(), bare = { ...newWidget("custom"), id: "bare", config: {} };
    p.layouts.standard[0].widgets = [bare];
    expect(() => validateProfile(copy(p))).not.toThrow();
    expect(loadRepairedProfile(copy(p))).toMatchObject({ repairs: [], profile: { layouts: { standard: [{ widgets: [{ id: "bare", kind: "custom", config: {} }] }] } } });
    for (const custom of [null, {}, { layout: "row", blocks: [] }]) {
      p.layouts.standard[0].widgets = [{ ...bare, config: { custom: custom as never } }];
      expect(() => validateProfile(copy(p)), JSON.stringify(custom)).toThrow();
      expect(loadRepairedProfile(copy(p)).repairs, JSON.stringify(custom)).toContain("widget:custom");
    }
  });
});

describe("tolerant loading", () => {
  it("keeps a profile with an unknown widget kind and drops only that widget", () => {
    const p = defaultProfile();
    const before = p.layouts.standard[0].widgets.length;
    p.layouts.standard[0].widgets.push({ id: "future", kind: "hologram" as never, x: 0, y: 0, w: 2, h: 2, config: {} });
    const raw = copy(p);
    expect(() => validateProfile(copy(p))).toThrow();
    const { profile, repairs } = loadRepairedProfile(raw);
    expect(profile.layouts.standard[0].widgets).toHaveLength(before);
    expect(repairs).toContain("widget:hologram");
  });
  it("leaves out unknown dock entries, resets broken values and keeps the rest", () => {
    const p = copy(defaultProfile());
    p.settings.dockItems = ["views", "teleport" as never, "settings"];
    p.settings.accent = "#fff";
    p.settings.columns = 4 as never;
    p.settings.modeThemes = { gaming: "missing-theme" };
    p.layouts.standard[0].widgets[0].config.title = "x".repeat(61);
    p.shortcuts.push({ id: "s", label: "Tool", type: 5 as never, target: "x" });
    p.settings.fontScale = 1.2;
    const { profile, repairs } = repairProfile(p);
    expect(profile.settings.dockItems).toEqual(["views", "settings"]);
    expect(profile.settings.accent).toBe("#ffb47a");
    expect(profile.settings.columns).toBe(12);
    expect(profile.settings.modeThemes).toEqual({});
    expect(profile.settings.fontScale).toBe(1.2);
    expect(profile.shortcuts.some((s) => s.id === "s")).toBe(false);
    expect(repairs).toEqual(expect.arrayContaining(["setting:dockItems", "setting:accent", "setting:columns", "setting:modeThemes", "shortcut"]));
    expect(() => validateProfile(copy(profile))).not.toThrow();
  });
  it("gives repeated ids new ones and replaces missing views with a default page", () => {
    const p = copy(defaultProfile());
    p.layouts.media[0].widgets[1].id = p.layouts.media[0].widgets[0].id;
    (p.layouts as Record<string, unknown>).standby = "broken";
    const { profile } = repairProfile(p);
    expect(profile.layouts.media[0].widgets).toHaveLength(2);
    expect(new Set(profile.layouts.media[0].widgets.map((w) => w.id)).size).toBe(2);
    expect(profile.layouts.standby).toHaveLength(1);
  });
  it("reports nothing for a valid profile and still rejects an unknown profile version", () => {
    expect(repairProfile(copy(defaultProfile())).repairs).toEqual([]);
    expect(() => repairProfile({ ...copy(defaultProfile()), version: 2 })).toThrow();
  });
  it("editing stays strict: an invalid change is never saved", () => {
    const p = defaultProfile();
    p.settings.accent = "#fff";
    expect(() => validateProfile(p)).toThrow("Darstellung");
  });
});

describe("autosave after loading", () => {
  it("runs only after a successful start", () => {
    expect(autosaveAllowed({ ready: true, loadError: "", initError: "" })).toBe(true);
    expect(autosaveAllowed({ ready: false, loadError: "", initError: "" })).toBe(false);
    expect(autosaveAllowed({ ready: true, loadError: "unreadable", initError: "" })).toBe(false);
    // "init" failed: the default profile is shown and must not overwrite the saved one.
    expect(autosaveAllowed({ ready: true, loadError: "", initError: "timeout" })).toBe(false);
  });
});

describe("import keeps this PC's device settings", () => {
  it("keeps monitor, full screen, hotkeys, game processes and the weather place", () => {
    const mine = defaultProfile();
    mine.settings.displayId = "\\\\?\\DISPLAY#THIS-PC";
    mine.settings.fullscreen = true;
    mine.settings.gameProcesses = ["game.exe"];
    mine.settings.weather = { enabled: true, name: "Hier", latitude: 50, longitude: 8, unit: "celsius" };
    const other = defaultProfile();
    other.settings.displayId = "\\\\?\\DISPLAY#OTHER-PC";
    other.settings.fullscreen = false;
    other.settings.hotkeys = { enabled: true, bindings: { panel: "Ctrl+Alt+P" } as never };
    other.settings.gameProcesses = ["other.exe"];
    other.settings.weather = { enabled: true, name: "Dort", latitude: 10, longitude: 20, unit: "fahrenheit" };
    other.settings.accent = "#123456";
    const { profile, kept } = keepDeviceSettings(other, mine);
    expect(profile.settings.displayId).toBe(mine.settings.displayId);
    expect(profile.settings.fullscreen).toBe(true);
    expect(profile.settings.hotkeys).toBeUndefined();
    expect(profile.settings.gameProcesses).toEqual(["game.exe"]);
    expect(profile.settings.weather).toEqual({ enabled: true, name: "Hier", latitude: 50, longitude: 8, unit: "fahrenheit" });
    expect(profile.settings.accent).toBe("#123456");
    expect(kept).toEqual(["displayId", "fullscreen", "hotkeys", "gameProcesses", "weather"]);
    expect(other.settings.displayId).toContain("OTHER-PC"); // the import itself is not changed
  });
});

describe("export for sharing", () => {
  it("leaves out location, monitor, paths, notes, checklists, feeds, repositories and favourites", () => {
    const p = defaultProfile();
    p.settings.displayId = "\\\\?\\DISPLAY#THIS-PC";
    p.settings.weather = { enabled: true, name: "Zuhause", latitude: 50.1, longitude: 8.6, unit: "celsius" };
    p.settings.discordFavorites = [{ id: "1", name: "Raum", guildId: "2", guildName: "Server" }];
    p.shortcuts.push({ id: "a", label: "Tool", type: "app", target: "C:\\Users\\<user>\\tool.exe", arguments: "--secret", workingDirectory: "C:\\Users\\<user>" });
    const notes = { ...newWidget("notes", 0, 0), w: 4, h: 3 };
    notes.config.notes = [{ id: "n", title: "Privat", text: "PIN 1234" }] as never;
    const news = { ...newWidget("news", 4, 0), w: 4, h: 3 };
    news.config.newsFeeds = [{ id: "f", url: "https://example.com/feed?token=abc", name: "Feed" }] as never;
    setAppRepository("octo/demo"); // the repository a new GitHub widget starts with (from the host)
    const github = { ...newWidget("github", 8, 0), w: 4, h: 3 };
    setAppRepository(undefined);
    expect(github.config.githubRepos).toEqual(["octo/demo"]);
    p.layouts.development[0].widgets = [notes, news, github];
    const shared = shareableProfile(p);
    const text = JSON.stringify(shared);
    for (const secret of ["THIS-PC", "Zuhause", "50.1", "<user>", "--secret", "PIN 1234", "token=abc", "octo/demo", "Raum"])
      expect(text).not.toContain(secret);
    expect(shared.shortcuts.find((s) => s.id === "a")?.label).toBe("Tool");
    expect(shared.layouts.development[0].widgets).toHaveLength(3);
    expect(() => validateProfile(copy(shared))).not.toThrow();
    expect(p.settings.weather.name).toBe("Zuhause"); // the profile itself is unchanged
    for (const mode of modes) expect(shared.layouts[mode].length).toBe(p.layouts[mode].length);
  });
  it("replaces the devices of audio profiles and leaves out the chosen battery devices, the rest stays usable", () => {
    const p = defaultProfile();
    const speaker = { id: "{0.0.0.00000000}.{probe-out}", name: "Probe Speakers" }, mic = { id: "{0.0.1.00000000}.{probe-in}", name: "Probe Microphone" };
    p.settings.audioProfiles = [
      { id: "ap1", name: "Headset", mode: "gaming", output: speaker, input: mic, apps: [{ name: "player", volume: .4 }],
        devices: [{ ...speaker, flow: "Render", volume: .5, mute: false }, { ...mic, flow: "Capture", volume: .8 }] },
      { id: "ap2", name: "Leise", apps: [{ name: "player", volume: .1 }] },
    ];
    p.shortcuts = [{ id: "k", label: "Kette", type: "app", target: "", steps: [{ type: "audio", target: "ap1" }] }];
    const batteries = { ...newWidget("batteries", 0, 0), w: 4, h: 3 };
    batteries.config.batteryDevices = ["bt:probe-battery"];
    p.layouts.development[0].widgets = [batteries];
    const shared = shareableProfile(p), text = JSON.stringify(shared);
    for (const secret of ["probe-out", "probe-in", "Probe Speakers", "Probe Microphone", "probe-battery"]) expect(text).not.toContain(secret);
    // Which parts a profile sets stays, so its refresh button fills in the devices of the other PC.
    const [headset, quiet] = shared.settings.audioProfiles!;
    const out = { id: "shared", name: "Ausgabegerät" }, input = { id: "shared", name: "Mikrofon" };
    expect(headset).toEqual({ id: "ap1", name: "Headset", mode: "gaming", output: out, input, apps: [{ name: "player", volume: .4 }],
      devices: [{ ...out, flow: "Render", volume: .5, mute: false }, { ...input, flow: "Capture", volume: .8 }] });
    expect(quiet).toEqual(p.settings.audioProfiles[1]);
    // The chain still finds its profile after an import, and nothing is dropped on the way.
    const loaded = loadRepairedProfile(copy(shared));
    expect(loaded.repairs).toEqual([]);
    expect(loaded.profile.settings.audioProfiles).toEqual(shared.settings.audioProfiles);
    expect(p.settings.audioProfiles[0].output).toEqual(speaker); // the profile itself is unchanged
  });
  it("leaves out which programs a mixer shows or hides, also in a phone's layout; how it chooses stays", () => {
    const p = defaultProfile(), mixer = () => ({ ...newWidget("mixer", 0, 0), config: { mixerMode: "all" as const, mixerPinned: ["ProbePlayer"], mixerHidden: ["ProbeDating"] } });
    p.layouts.development[0].widgets = [mixer()];
    p.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
    p.deviceLayouts[0].mode = "custom";
    p.deviceLayouts[0].pages = [{ id: "d1", name: "Ton", widgets: [mixer()] }];
    const shared = shareableProfile(p);
    expect(JSON.stringify(shared)).not.toContain("Probe");
    expect([shared.layouts.development[0], shared.deviceLayouts![0].pages![0]].map((page) => page.widgets[0].config)).toEqual([{ mixerMode: "all" }, { mixerMode: "all" }]);
    expect(() => validateProfile(copy(shared))).not.toThrow();
    expect(p.layouts.development[0].widgets[0].config.mixerPinned).toEqual(["ProbePlayer"]); // the profile itself is unchanged
  });
  it("leaves out an own background picture, also the one kept in an own theme", () => {
    const p = defaultProfile(), own = (name: string) => ({ type: "image" as const, url: `https://media.emberdeck.local/${name}`, name });
    p.settings.backgroundMedia = own("probe-one.jpg");
    p.settings.themes = [{ id: "t1", name: "Meins", values: { ...currentValues(p.settings), backgroundMedia: own("probe-two.jpg") } }];
    const shared = shareableProfile(p);
    expect(JSON.stringify(shared)).not.toContain("probe-");
    expect(shared.settings.themes!.map((theme) => theme.name)).toEqual(["Meins"]);
    expect(validateProfile(copy(shared)).settings.themes).toHaveLength(1);
    expect(p.settings.themes[0].values.backgroundMedia).toEqual(own("probe-two.jpg")); // the profile itself is unchanged
  });
  it("leaves out Standby's picture folder and an own ping address, an offered public one stays", () => {
    const p = defaultProfile();
    p.settings.standby = { template: "photoFrame", background: "photo", photoSource: { id: "0123456789abcdef", name: "Probe Folder", kind: "folder" } };
    p.settings.pingTarget = "192.0.2.1";
    const shared = shareableProfile(p);
    for (const secret of ["Probe Folder", "0123456789abcdef", "192.0.2.1"]) expect(JSON.stringify(shared)).not.toContain(secret);
    expect(shared.settings.standby).toEqual({ template: "photoFrame", background: "photo" });
    expect(() => validateProfile(copy(shared))).not.toThrow();
    expect(p.settings.standby.photoSource?.name).toBe("Probe Folder"); // the profile itself is unchanged
    p.settings.pingTarget = "9.9.9.9";
    expect(shareableProfile(p).settings.pingTarget).toBe("9.9.9.9");
  });
  it("also cleans built widgets, their templates and long-press actions like the widget export", () => {
    const p = defaultProfile();
    const custom = (): CustomWidget => ({ layout: "row", blocks: [
      { id: "b1", type: "button", label: "Licht", action: { kind: "ha", entity: "light.probe_room" } },
      { id: "b2", type: "button", label: "Kamera", action: { kind: "url", url: "https://cam.example.com/view?token=PROBETOKEN#live" }, longAction: { kind: "url", url: "https://user:PROBEPASS@example.com:5001/admin" } },
      { id: "b3", type: "value", label: "Temperatur", source: { kind: "ha", entity: "sensor.probe_temp" } },
      { id: "b4", type: "value", label: "Mittel", source: { kind: "formula", expr: "a", vars: { a: { kind: "ha", entity: "sensor.probe_inner" } } } },
      { id: "b5", type: "button", label: "Stumm", action: { kind: "deck", action: "micMute" } },
    ] });
    const built = { ...newWidget("custom", 0, 0), w: 4, h: 3 };
    built.config.custom = custom();
    const clock = { ...newWidget("clock", 4, 0), w: 4, h: 3 };
    clock.config.longPress = { kind: "url", url: "https://router.example.com/admin?key=PROBEKEY" };
    const light = { ...newWidget("clock", 8, 0), w: 4, h: 3 };
    light.config.longPress = { kind: "ha", entity: "switch.probe_fan" };
    p.layouts.standard[0].widgets = [built, clock, light];
    p.settings.widgetTemplates = [{ id: "t1", name: "Vorlage", custom: custom() }];
    const shared = shareableProfile(p);
    const text = JSON.stringify(shared);
    for (const secret of ["light.probe_room", "sensor.probe_temp", "sensor.probe_inner", "switch.probe_fan", "PROBETOKEN", "PROBEPASS", "PROBEKEY", "#live"])
      expect(text).not.toContain(secret);
    const blocks = shared.layouts.standard[0].widgets[0].config.custom!.blocks;
    expect(blocks[0].action).toEqual({ kind: "ha", entity: "" });                       // the button stays
    expect(blocks[1].action).toEqual({ kind: "url", url: "https://cam.example.com/view" });
    expect(blocks[1].longAction).toEqual({ kind: "url", url: "https://example.com:5001/admin" });
    expect(blocks[4].action).toEqual({ kind: "deck", action: "micMute" });
    expect(shared.layouts.standard[0].widgets[1].config.longPress).toEqual({ kind: "url", url: "https://router.example.com/admin" });
    expect(shared.settings.widgetTemplates![0].custom.blocks[1].action).toEqual({ kind: "url", url: "https://cam.example.com/view" });
    expect(() => validateProfile(copy(shared))).not.toThrow();
    expect(JSON.stringify(p)).toContain("PROBETOKEN"); // the profile itself is unchanged
  });
});
