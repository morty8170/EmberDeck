// The shelf of the shortcuts: every kind of the catalogue is on it, one tap makes a complete step, German and English everyday words
// find it, and only what is set up on this PC is offered. Invented programs, games and devices.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { catalogue, readyKeys } from "../../actions/catalogue";
import { chainProblem, stepProblem, type StepFields } from "../../actions/stepCheck";
import { language, setLanguage } from "../../i18n";
import type { Shortcut } from "../../types";
import { signs, signNameOf } from "../signs";
import { signNames } from "../signNames";
import { deedBoards, deedsOf, findDeeds, playlistOf, type Can, type DeedArea } from "./deeds";
import { asStep, buttonOf, dressed, endsSession, labelOf, ownPicture, say, signOf, stepsOf, withSteps, type Known } from "./steps";

const known = (): Known => ({
  programs: [{ id: "p1", name: "Browser", type: "app", target: "C:\\Apps\\Browser\\browser.exe", process: "browser", open: true }, { id: "p2", name: "Notizen", type: "package", target: "Example.Notes_abcdefghjkmnp!App", open: false },
    { id: "p3", name: "Editor", type: "app", target: "C:\\Apps\\A\\editor.exe", arguments: "--new", process: "editor", open: false }, { id: "p4", name: "Editor", type: "app", target: "C:\\Apps\\B\\editor.exe", process: "editor", open: false }],
  games: [{ id: "steam:1", title: "Skyline Drift", source: "steam", lastPlayed: null, manual: false }], ha: [{ id: "light.desk", domain: "light", state: "on", name: "Schreibtisch" }, { id: "scene.film", domain: "scene", state: "", name: "Filmabend" }, { id: "climate.flat", domain: "climate", state: "heat", name: "Heizung" }] as never,
  snapshot: { audio: { devices: [{ id: "d1", name: "Kopfhörer", flow: "Render", volume: 1, mute: false, active: true }, { id: "m1", name: "Mikro", flow: "Capture", volume: 1, mute: false, active: true }], sessions: [] },
    monitors: [{ id: "s1", deviceName: "\\\\.\\DISPLAY4", number: 1, primary: true, x: 0, y: 0, width: 1920, height: 1080 }], powerPlan: { active: null, plans: [{ id: "381b4222-f694-41f0-9685-ff5bb260df2e", name: "Ausbalanciert" }] } } as never,
  settings: { audioProfiles: [{ id: "a1", name: "Abend" }] as never, discordFavorites: [{ id: "123456789012345678", name: "Lounge", guildId: "1", guildName: "Demo" }] },
});
const all: Can = { discord: true, home: true, spotify: true, claude: true, codex: true }, none: Can = { discord: false, home: false, spotify: false, claude: false, codex: false };
const inputs = { url: "https://example.com/", text: "Hallo", keys: "CTRL+SHIFT+M", playlist: "spotify:playlist:abc123", claude: "C:\\Demo\nTests ausführen", codex: "C:\\Demo\nTests ausführen", program: "C:\\Demo\\a.exe", folder: "C:\\Demo", file: "C:\\Demo\\a.pdf", script: "C:\\Demo\\a.ps1" };
let before = language();
beforeEach(() => { before = language(); setLanguage("de"); });
afterEach(() => setLanguage(before));

describe("the shelf", () => {
  it("has every kind of the catalogue that works already, each complete at once", () => {
    const deeds = deedsOf(known(), all), kinds = new Set(deeds.flatMap((deed) => (deed.steps ? [] : [deed.make(deed.asks && inputs[deed.asks]).type])));
    expect(catalogue.map((e) => e.kind).filter((kind) => !kinds.has(kind))).toEqual([]);
    for (const deed of deeds) if (!deed.steps && !deed.several && !deed.shortcut) expect([deed.id, stepProblem(deed.make(deed.asks && inputs[deed.asks]))]).toEqual([deed.id, null]);
    for (const deed of deeds) if (deed.steps) expect([deed.id, chainProblem(deed.steps())]).toEqual([deed.id, null]);
    // Every fixed target as well, not only one of each kind.
    const targets = new Set(deeds.map((deed) => { const step = deed.make(deed.asks && inputs[deed.asks]); return `${step.type}:${step.target}`; }));
    expect(catalogue.filter((e) => e.target).map((e) => e.id).filter((id) => !targets.has(id))).toEqual([]);
  });
  it("has both captures on one board, and the last seconds only where this PC can make clips", () => {
    const names = (clips: string) => deedBoards(deedsOf({ ...known(), snapshot: { ...known().snapshot, capture: { shots: "ok", clips, screens: [], missing: [], replay: {} } } } as unknown as Known, all), "capture").map(({ title, things }) => [title, things.map(({ name }) => name)]);
    expect([names("ok"), names("unchecked"), names("noEncoder")]).toEqual([[["Aufnahme", ["Screenshot", "Letzte Sekunden"]]], [["Aufnahme", ["Screenshot", "Letzte Sekunden"]]], [["Aufnahme", ["Screenshot"]]]]);
    expect(deedsOf(known(), all).find(({ id }) => id === "capture:replay")!.make()).toEqual({ type: "capture", target: "replay" });
  });
  it("offers nothing that is not set up, and nothing that does not work yet", () => {
    const deeds = deedsOf(known(), none), kinds = deeds.map((deed) => deed.make("x").type);
    for (const kind of ["discord", "ha", "spotify", "claude", "codex"]) expect(kinds, kind).not.toContain(kind);
  });
  it("offers no thermostat: nothing could switch it with a button", () => {
    expect(deedsOf(known(), all).filter(({ name }) => name === "Heizung")).toEqual([]);
  });
  it("shows two different things never the same", () => {
    const deeds = deedsOf(known(), all);
    for (const area of ["apps", "open", "keys", "pc", "several"] as DeedArea[]) for (const { title, things } of deedBoards(deeds, area)) {
      const seen = things.map(({ name, line }) => `${name} · ${line ?? ""}`);
      expect([title, seen.filter((name, i) => seen.indexOf(name) !== i)]).toEqual([title, []]);
    }
    expect(new Set(deeds.map(({ id }) => id)).size).toBe(deeds.length);
  });
  it("puts what is open first, and the way to a file last among the apps", () => {
    const boards = deedBoards(deedsOf(known(), all, [{ id: "s1", label: "Chat" }]), "apps");
    expect(boards.map(({ title, things }) => [title, things.map(({ name }) => name).join(", ")])).toEqual([["Gerade offen", "Browser"], ["Spiele", "Skyline Drift"], ["Alle Apps", "Notizen, Editor, Editor, Nicht dabei? Datei wählen"], ["Von deinen anderen Karten", "Chat"]]);
    expect(boards[2]!.things.slice(1, 3).map(({ line }) => line)).toEqual(["--new", "B"]);
  });
  // The words the draft's review missed (reports/editors-look.md, 5).
  it.each([["bluetooth", "settings:bluetooth"], ["wlan", "settings:wifi"], ["timer", "timer"], ["wecker", "timer"], ["papierkorb", "tool:recyclebin"], ["taskmanager", "tool:taskmgr"], ["playlist", "pick:playlist"], ["herunterfahren", "power:shutdown"], ["ausschalten", "power:shutdown"], ["neustart", "power:restart"],
    ["heller", "brightness"], ["leiser", "volume:down"], ["lauter", "volume:up"], ["textbaustein", "pick:text"], ["warten", "wait:time"], ["internet", "pick:url"], ["strg c", "keys:CTRL+C"], ["tastenkombination", "pick:keys"], ["eigene tasten", "pick:keys"], ["skyline", "game:steam:1"], ["browser", "program:p1"], ["schreibtisch", "ha:light.desk"], ["mute", "volume:mute"], ["shutdown", "power:shutdown"]])("finds „%s“", (typed, id) => {
    expect(findDeeds(deedsOf(known(), all), typed).slice(0, 4).map((deed) => deed.id)).toContain(id);
  });
});

it("every symbol of the catalogue has a name a person can choose it by, and each name a symbol", () => {
  expect(catalogue.filter((e) => !signNameOf(e.icon)).map((e) => e.id)).toEqual([]);
  expect(Object.keys(signNames).sort()).toEqual(Object.keys(signs).sort());
  expect(new Set(Object.values(signNames)).size).toBe(Object.keys(signNames).length);
});
it("every ready-made key has the symbol everybody knows for it, not the keyboard", () => {
  const usual = say({ type: "hotkey", target: "CTRL+SHIFT+F9" }, known()).icon;
  expect(readyKeys.filter(({ keys }) => say({ type: "hotkey", target: keys }, known()).icon === usual).map(({ keys }) => keys)).toEqual([]);
});
it("a link to a playlist is taken however it was copied", () => {
  expect(["https://open.spotify.com/playlist/abc123?si=x", "open.spotify.com/intl-de/album/Q1", "spotify:track:zZ9", "https://example.com/playlist/abc", ""].map(playlistOf)).toEqual(["spotify:playlist:abc123", "spotify:album:Q1", "spotify:track:zZ9", null, null]);
});

describe("the search says first what people mean", () => {
  const german = { mikrofon: "mic:default", mikro: "mic:default", "mikro stumm": "mic:default", stummschalten: "volume:mute", "ton aus": "volume:mute", ton: "volume:mute", lautstärke: "volume:output", lauter: "volume:up", leiser: "volume:down", tastenkürzel: "pick:keys", "eigene tasten": "pick:keys", hotkey: "pick:keys",
    kopieren: "keys:CTRL+C", webseite: "pick:url", url: "pick:url", ordner: "pick:folder", bildschirmfoto: "capture:screenshot", screenshot: "capture:screenshot", sperren: "power:lock", herunterfahren: "power:shutdown", neustart: "power:restart", bluetooth: "settings:bluetooth", wlan: "settings:wifi", kamera: "settings:camera",
    drucker: "settings:printers", taskmanager: "tool:taskmgr", papierkorb: "tool:recyclebin", hdr: "hdr", helligkeit: "brightness", timer: "timer", "nicht stören": "dnd:deck", musik: "media:toggle", pause: "media:toggle", spielmodus: "settings:gamemode", standby: "power:sleep", "discord mikro": "discord:mute", auflegen: "discord:leave" };
  const english = { microphone: "mic:default", mic: "mic:default", mute: "volume:mute", unmute: "volume:mute", "sound off": "volume:mute", volume: "volume:output", louder: "volume:up", quieter: "volume:down", hotkey: "pick:keys", copy: "keys:CTRL+C", website: "pick:url", url: "pick:url", folder: "pick:folder", screenshot: "capture:screenshot",
    lock: "power:lock", "shut down": "power:shutdown", restart: "power:restart", bluetooth: "settings:bluetooth", wifi: "settings:wifi", camera: "settings:camera", printer: "settings:printers", "task manager": "tool:taskmgr", "recycle bin": "tool:recyclebin", hdr: "hdr", brightness: "brightness", timer: "timer", "do not disturb": "dnd:deck", "discord mute": "discord:mute" };
  for (const [lang, words] of [["de", german], ["en", english]] as const) it.each(Object.entries(words))(`${lang}: „%s“`, (word, id) => {
    setLanguage(lang);
    expect(findDeeds(deedsOf(known(), all), word)[0]?.id).toBe(id);
  });
  it("„discord“ finds everything Discord can do, and two things never look the same", () => {
    const found = findDeeds(deedsOf(known(), all), "discord").map(({ id }) => id);
    expect(found).toEqual(expect.arrayContaining(["discord:mute", "discord:deafen", "discord:leave"]));
    const seen = deedsOf(known(), all).filter(({ program, game }) => !program && !game).map(({ name, line }) => `${name} · ${line ?? ""}`);
    expect(seen.filter((one, i) => seen.indexOf(one) !== i)).toEqual([]);
  });
});

describe("a step in words", () => {
  it.each<[StepFields, string, string | undefined]>([
    [{ type: "app", target: "C:\\Apps\\Browser\\browser.exe" }, "Browser", undefined], [{ type: "app", target: "D:\\Tools\\Ding.exe" }, "Ding", undefined], [{ type: "url", target: "https://www.example.com/a/" }, "Example", "example.com/a"], [{ type: "folder", target: "D:\\Demo\\Downloads" }, "Downloads", "Ordner"],
    [{ type: "hotkey", target: "CTRL+C" }, "Kopieren", "Strg + C"], [{ type: "hotkey", target: "CTRL+SHIFT+M" }, "Strg + Umschalt + M", undefined], [{ type: "volume", target: "output", value: 30 }, "Lautstärke", "30 %"], [{ type: "mic", target: "default", value: "off" }, "Mikro aus", "Aus"],
    [{ type: "dnd", target: "deck", value: "on" }, "Nicht stören", "An"], [{ type: "brightness", target: "s1", value: 60 }, "Helligkeit", "60 % · Monitor 1"], [{ type: "game", target: "steam:1" }, "Skyline Drift", undefined], [{ type: "ha", target: "light.desk", value: 40 }, "Schreibtisch", "40 %"],
    [{ type: "wait", target: "time", value: 1.5 }, "Pause", "1,5 s"], [{ type: "discord", target: "join", value: "123456789012345678" }, "Discord: Kanal beitreten", "Lounge"], [{ type: "discord", target: "leave" }, "Auflegen", undefined],
  ])("%j", (step, name, line) => { const said = say(step, known()); expect([said.name, said.line?.replace(/[\u00a0\u202f]/g, " ")]).toEqual([name, line]); });
  it("says calmly what is not there now, or not known yet", () => {
    expect([say({ type: "game", target: "steam:9" }, known()).gone, say({ type: "powerplan", target: "00000000-0000-0000-0000-000000000000" }, known()).line, say({ type: "url", target: "" }, known()).line]).toEqual([true, "Gerade nicht da", "Noch nichts gewählt"]);
    expect(say({ type: "hologram", target: "x" }, known()).name).toBe("Braucht ein neueres EmberDeck.");
  });
});

describe("one step or several", () => {
  const button = (over: Partial<Shortcut> = {}): Shortcut => ({ id: "s", label: "Mein Knopf", type: "app", target: "C:\\a.exe", arguments: "-x", group: "Work", icon: "data:image/png;base64,AA==", ...over });
  const dnd: StepFields = { type: "dnd", target: "deck", value: "on" };
  it("goes there and back without losing anything", () => {
    const one = button(), two = withSteps(one, [...stepsOf(one), dnd]);
    expect(two).toEqual({ id: "s", label: "Mein Knopf", group: "Work", icon: one.icon, type: "app", target: "", steps: [{ type: "app", target: "C:\\a.exe", arguments: "-x" }, dnd] });
    expect(withSteps(two, [stepsOf(two)[0]!])).toEqual(one);
  });
  it("„Jedes Mal fragen“ belongs to the button, whatever its steps are", () => {
    const one = button({ confirm: true }), two = withSteps(one, [{ type: "app", target: "C:\\a.exe" }, dnd]);
    expect([two.confirm, withSteps(two, [dnd]).confirm]).toEqual([true, true]);
    expect(withSteps(button(), [dnd]).confirm).toBeUndefined();
  });
  it("keeps fields nobody here knows, of the button and of its steps", () => {
    const strange = { ...button(), later: 1 } as Shortcut, step = { ...dnd, later: { a: 1 } } as StepFields;
    expect(withSteps(strange, [step, dnd])).toMatchObject({ later: 1, steps: [{ later: { a: 1 } }, {}] });
  });
  it("an old Windows page becomes the step for the same page, except the one that only works alone", () => {
    expect([asStep({ type: "system", target: "audio" }), asStep({ type: "system", target: "discord" }), asStep(dnd)]).toEqual([{ type: "settings", target: "sound" }, null, dnd]);
  });
  it("ends the session: the ones that do", () => {
    expect(["lock", "displayoff", "sleep", "shutdown"].map((target) => endsSession({ type: "power", target }))).toEqual([false, false, true, true]);
  });
});

describe("name and symbol", () => {
  const link = (host: string): StepFields => ({ type: "url", target: `https://${host}/` }), mic: StepFields = { type: "mic", target: "default", value: "toggle" };
  it("come by themselves with the button", () => {
    expect(buttonOf("s", mic, known())).toEqual({ id: "s", label: "Mikro stumm", type: "mic", target: "default", value: "toggle", sign: "micOff" });
    expect(buttonOf("s", { type: "app", target: "C:\\Apps\\Browser\\browser.exe" }, known())).toMatchObject({ label: "Browser", sign: "app" });
  });
  it("come anew with something else to do, unless the person set them", () => {
    const made = buttonOf("s", link("example.com"), known()), change = (over: Partial<Shortcut>) => { const now = { ...made, ...over }; return dressed(withSteps(now, [mic]), stepsOf(now), known()); };
    expect(change({})).toMatchObject({ label: "Mikro stumm", sign: "micOff" });
    expect(change({ label: "Ruhe" })).toMatchObject({ label: "Ruhe", sign: "micOff" });
    expect(change({ sign: "heart" })).toMatchObject({ label: "Mikro stumm", sign: "heart" });
  });
  it("of several steps are those of the first, whatever comes after it", () => {
    const steps: StepFields[] = [{ type: "dnd", target: "deck", value: "on" }, { type: "wait", target: "time", value: 2 }, { type: "game", target: "steam:1" }];
    expect([labelOf(steps, known()), labelOf(steps.slice(0, 2), known()), signOf(steps[2]!, known())]).toEqual(["Nicht stören", "Nicht stören", "game"]);
  });
  /** The head of a PNG that is so many pixels wide and high. */
  const png = (size: number) => "data:image/png;base64," + btoa("\x89PNG\r\n\x1a\n\0\0\0\rIHDR" + String.fromCharCode(0, 0, size >> 8, size & 255, 0, 0, size >> 8, size & 255) + "\x08\x06\0\0\0");
  const tool: StepFields = { type: "app", target: "C:\\Demo\\tool.exe" };
  it("the picture of a program goes with it", () => {
    const own = { ...buttonOf("s", tool, known()), icon: png(64) };
    expect([ownPicture(own), dressed(withSteps(own, [mic]), stepsOf(own), known())]).toEqual([false, expect.not.objectContaining({ icon: expect.anything() })]);
  });
  it("a picture the person chose stays, from before 0.36 as well, whatever is added or changed", () => {
    const old = { id: "k", label: "Szene", type: "hotkey", target: "CTRL+F1", icon: png(256) } as Shortcut, was = stepsOf(old);
    expect(dressed(withSteps(old, [...was, tool]), was, known()).icon).toBe(old.icon);
    expect(dressed(withSteps(old, [link("example.com")]), was, known())).toMatchObject({ icon: old.icon });
    // A program had its own small one by itself then; a large one was chosen.
    const program = (size: number) => ({ id: "p", label: "Tool", ...tool, icon: png(size) }) as Shortcut;
    expect([ownPicture(program(16)), ownPicture(program(32)), ownPicture(program(256)), ownPicture({ ...program(256), icon: "data:image/jpeg;base64,AAAA" })]).toEqual([false, false, true, true]);
    expect(dressed(withSteps(program(16), [mic]), [tool], known())).toMatchObject({ sign: "micOff" });
    expect(dressed(withSteps(program(16), [mic]), [tool], known()).icon).toBeUndefined();
  });
});
