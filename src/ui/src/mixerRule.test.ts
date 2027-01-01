// The rule of the mixer (mixer.ts) with whole PCs (test/mixerScenarios.ts, all invented): which programs a mixer shows, who
// sits where when places are short, that the row has no gaps and nobody changes the order, what a tap in the list of programs
// saves, and one level for a program with several sessions.
import { describe, expect, it } from "vitest";
import { byImportance, card, channelOrder, closedApps, helper, level, mixer, outputLine, outputName, outputsOf, programs, seat, spread, tap, validMixerList, why, type MixerChoice, type Program, type Seats } from "./mixer";
import { call, game, just, microphone, now, output, plain, scenarios, session, systemSounds, virtual, type MixerScenario } from "./test/mixerScenarios";
import type { AudioSession } from "./types";

const names = (list: Program[]) => list.map((p) => p.title);
const shown = ({ sessions, choice }: MixerScenario, levels = true) => names(mixer(sessions, choice, levels));
/** What a card with `places` shows: programs by name, the microphone, "+N". */
function text({ sessions, choice = {}, devices }: MixerScenario, places: number, { titled = true } = {}) {
  const apps = mixer(sessions, choice, true), k = card(apps, choice, places, devices.some((d) => d.flow === "Capture" && d.active), titled);
  return [...k.seats.map((key) => apps.find((p) => p.key === key)!.title), ...(k.mic ? ["Mikro"] : []), ...(k.more ? [`+${k.more}`] : [])].join(", ");
}

describe("which programs a mixer shows", () => {
  it.each<[keyof typeof scenarios, string[]]>([
    ["headsetGame", ["Skyline Drift", "Discord", "Spotify"]],
    ["headsetQuiet", []],
    ["headsetKeptSteam", ["Steam"]],
    ["headsetAll", ["Skyline Drift", "Demo Headset Center", "Demo Sonar", "Discord", "Edge", "Spotify", "Steam", "Systemklänge"]],
    ["gamer", ["Skyline Drift", "Discord"]],
    ["background", ["Spotify"]],
    ["quietPc", []],
    ["afterVideo", ["Discord", "Edge"]],
    ["videoCall", ["Teams"]],
    ["browserCall", ["Edge"]],
    ["ping", ["Spotify"]],
    ["quietStreams", []],
    ["streamer", ["Skyline Drift", "Discord", "OBS Studio", "Spotify"]],
    ["mutedBrowser", ["Edge"]],
    ["oldMute", ["Spotify"]],
    ["hiddenCall", ["Spotify"]],
    ["webView", ["Demo Mail", "Teams", "WhatsApp"]],
    ["twoGames", ["Skyline Drift", "Discord", "Harvest Kingdom"]],
    ["keptOrder", ["Spotify", "Discord", "Skyline Drift", "Edge"]],
    ["wrongNoise", ["Auralis", "dialogix", "Sonarra"]],
    ["nothing", []],
  ])("%s", (id, wanted) => expect(shown(scenarios[id]), scenarios[id].text).toEqual(wanted));

  it("takes a running stream for “heard” only where the host cannot read levels", () => {
    expect(shown(scenarios.quietStreams, true)).toEqual([]);
    expect(shown(scenarios.quietStreams, false)).toEqual(["Some App", "Steam"]);
    // What was heard before the levels went away still was.
    expect(names(mixer([session("msedge", "out", just), session("Spotify")], {}, false))).toEqual(["Edge"]);
  });

  it("shows a pinned program although it is also hidden, and one of Windows' own when pinned", () => {
    const sessions = [session("Spotify"), session("explorer", "out", { helper: true, ...now })];
    expect(names(mixer(sessions, { pinned: ["spotify"], hidden: ["Spotify"] }))).toEqual(["Spotify"]);
    expect(names(mixer(sessions, {}))).toEqual([]);
    expect(names(mixer(sessions, { pinned: ["explorer"] }))).toEqual(["explorer"]);
  });

  it("never takes EmberDeck by itself, also where the host cannot read levels; its alarm's volume is there with all apps or when pinned", () => {
    const alarm = session("msedgewebview2", "out", { ...now, owner: "EmberDeck", title: "EmberDeck", helper: true });
    for (const levels of [true, false]) expect(names(mixer([alarm, session("Spotify", "out", now)], {}, levels))).toEqual(["Spotify"]);
    expect(names(mixer([alarm], { mode: "all" }))).toEqual(["EmberDeck"]);
    expect(names(mixer([alarm], { pinned: ["EmberDeck"] }))).toEqual(["EmberDeck"]);
  });

  it("shows the system sounds once, and only with all apps or when pinned", () => {
    const sessions = [{ ...systemSounds(), heard: "now" as const }, systemSounds("o2")];
    expect(mixer(sessions, {})).toEqual([]);
    expect(names(mixer(sessions, { mode: "all" }))).toEqual(["Systemklänge"]);
    expect(names(mixer(sessions, { pinned: ["Systemklänge"] }))).toEqual(["Systemklänge"]);
  });

  it("knows background tools by their names, and lets programs through that only contain such a word", () => {
    const tools = ["logioverlay", "logioptionsplus_agent", "logi", "logi tune", "lghub_agent", "AsusAuraService", "AuraWallpaperService", "aura", "SignalRgb", "OpenRGB", "webwallpaper32", "wallpaper64", "RazerAppEngine",
      "SteelSeriesSonar", "Sonar", "iCUE", "ArmourySwAgent", "NVIDIA Overlay", "GameBarFTServer", "Realtek Audio", "audiodg"];
    expect(tools.filter((name) => !helper.test(name))).toEqual([]);
    expect(["Auralis", "dialogix", "Sonarra", "Spotify", "steam", "Discord"].filter((name) => helper.test(name))).toEqual([]);
  });
});

describe("one entry per program", () => {
  it("joins every session of a program and its parts, and names it after its owner", () => {
    const [steam, ...rest] = programs([session("steamwebhelper"), session("Steam", "o2"), session("steam", "o3", just)]);
    expect(rest).toEqual([]);
    expect([steam.title, steam.save, steam.sessions.length, steam.heard]).toEqual(["Steam", "steam", 3, "recent"]);
    expect([...steam.names].sort()).toEqual(["steam", "steamwebhelper"]);
  });
  it("is heard now when one of its sessions is", () => {
    expect(programs([session("msedge", "out", just), session("msedge", "o2", now)])[0].heard).toBe("now");
  });
  it("without a readable name has the one of its process", () => {
    expect(programs([{ ...session("Backup"), title: undefined }])[0].title).toBe("Backup");
  });
});

describe("when places are short", () => {
  const headset = ["Skyline Drift, +2", "Skyline Drift, Mikro, +2", "Skyline Drift, Discord, Mikro, +1", "Skyline Drift, Discord, Spotify, Mikro", "Skyline Drift, Discord, Spotify, Mikro"];
  const oldPin = ["Skyline Drift, +3", "Skyline Drift, Mikro, +3", "Skyline Drift, Discord, Mikro, +2", "Skyline Drift, Discord, Spotify, Mikro, +1", "Steam, Skyline Drift, Discord, Spotify, Mikro"];
  const twoGames = ["Discord, +2", "Discord, Mikro, +2", "Discord, Harvest Kingdom, Mikro, +1", "Skyline Drift, Discord, Harvest Kingdom, Mikro", "Skyline Drift, Discord, Harvest Kingdom, Mikro"];
  it.each<[keyof typeof scenarios, string[]]>([["headsetGame", headset], ["headsetOldPin", oldPin], ["twoGames", twoGames]])("%s: what you hear wins, from 2 to 6 places, and the microphone is there from 3 on", (id, wanted) => {
    expect([2, 3, 4, 5, 6].map((places) => text(scenarios[id], places))).toEqual(wanted);
  });

  it("what was heard a moment ago comes before a pin that is silent, and a pin that sounds before everything", () => {
    const [edge, steam] = [session("msedge", "out", just), session("steam")], choice = { pinned: ["steam"] };
    const seated = (...sessions: AudioSession[]) => seat([], mixer(sessions, choice), choice, 1);
    expect(seated(edge, steam)).toEqual(["msedge"]);
    expect(seated({ ...edge, ...now, ...game }, { ...steam, ...now })).toEqual(["steam"]);
    // Only what is silent and not pinned counts less.
    expect(names(byImportance(mixer([session("Spotify"), steam, edge], { ...choice, mode: "all" }), choice, []))).toEqual(["Edge", "Steam", "Spotify"]);
  });
  it("without a title line a place is kept for “+N”, so the microphone comes one place later", () => {
    expect([2, 3, 4, 5].map((places) => text(scenarios.headsetGame, places, { titled: false }))).toEqual(["+3", "Skyline Drift, +2", "Skyline Drift, Mikro, +2", "Skyline Drift, Discord, Spotify, Mikro"]);
  });

  it("never shows less on a card with more places", () => {
    for (const [id, { sessions, choice }] of Object.entries<MixerScenario>(scenarios)) for (const titled of [true, false]) {
      const counts = [2, 3, 4, 5, 6, 7, 8, 9].map((places) => { const k = card(mixer(sessions, choice, true), choice ?? {}, places, true, titled); return k.seats.length + (k.mic ? 1 : 0); });
      expect(counts, `${id}, ${titled}`).toEqual([...counts].sort((a, b) => a - b));
    }
  });

  it("the columns are as wide with 0, 1, 2 and 3 programs, and narrower only from the sixth channel on", () => {
    const all = [session("a", "out", now), session("b", "out", now), session("c", "out", now)];
    expect([0, 1, 2, 3].map((n) => { const k = card(mixer(all.slice(0, n), {}), {}, 9, true); return [k.slots, k.mic]; })).toEqual(Array(4).fill([5, true]));
    expect(card(mixer([...all, session("d", "out", now)], {}), {}, 9, true).slots).toBe(6);
  });

  it("a phone's or tablet's channels take their places in the same order: the microphone from three on", () => {
    expect([1, 2, 3, 4, 5].map((n) => channelOrder("out", ["a", "b", "c"], "mic").slice(0, n).join())).toEqual(["out", "out,a", "out,a,mic", "out,a,mic,b", "out,a,mic,b,c"]);
    expect(channelOrder("out", ["a"], "mic")).toEqual(["out", "a", "mic"]);
    expect(channelOrder("out", [], undefined)).toEqual(["out"]);
    const apps = mixer(scenarios.headsetOldPin.sessions, scenarios.headsetOldPin.choice!), choice = scenarios.headsetOldPin.choice!;
    expect(names(byImportance(apps, choice, []))).toEqual(["Skyline Drift", "Discord", "Spotify", "Steam"]);
    // The first ones by importance are the ones a card with as many seats has.
    for (const room of [1, 2, 3]) expect(new Set(byImportance(apps, choice, []).slice(0, room).map((p) => p.key))).toEqual(new Set(seat([], apps, choice, room)));
  });
});

describe("the row of programs", () => {
  const spot = (o = now) => session("Spotify", "out", o), edge = (o = now) => session("msedge", "out", o), dis = (o: Partial<AudioSession> = call) => session("Discord", "out", o), play = () => session("Skyline-Win64", "out", { ...now, ...game });
  /** One evening after the other on a card with `places`; gives who sat where, and how often two of them changed their order. */
  function evening(steps: AudioSession[][], places: number, choice: MixerChoice = {}) {
    let seats: Seats = [], moved = 0;
    const seen: Seats[] = [];
    for (const list of steps) {
      const next = card(mixer(list, choice), choice, places, true, true, seats).seats;
      const stay = seats.filter((key) => next.includes(key));
      if (stay.join() !== next.filter((key) => stay.includes(key)).join()) moved++;
      seen.push(seats = next);
    }
    return { seen, moved };
  }
  it.each([9, 5, 4, 3])("keeps its order through a whole evening with %i places: music, video, call, game, the call ends, another browser", (places) => {
    const steps = [[spot()], [spot(), edge()], [spot(), edge(), dis()], [spot(), edge(), dis(), play()], [spot(), edge(), dis(just), play()], [spot(), edge(), dis({}), play()], [spot(), edge(), session("firefox", "out", now), play()]];
    expect(evening(steps, places).moved).toBe(0);
  });
  it("closes where a program left, and a new one comes after the last one, never into the row", () => {
    expect(evening([[spot(), edge(), dis()], [spot(), dis()], [spot(), dis(), play()]], 9).seen).toEqual([["discord", "msedge", "spotify"], ["discord", "spotify"], ["discord", "spotify", "skyline-win64"]]);
  });
  it("keeps the first ones when a card gets fewer places", () => {
    const apps = mixer([spot(), edge(), dis()], {});
    expect(seat(["discord", "msedge", "spotify"], apps, {}, 2)).toEqual(["discord", "msedge"]);
  });
  it("a ping changes nothing, and a name that comes later moves nothing", () => {
    expect(evening([[spot(), session("Telegram")], [spot(), session("Telegram", "out", { playing: true })], [spot(), session("Telegram")]], 3).seen).toEqual(Array(3).fill(["spotify"]));
    const late = { ...edge(), title: undefined };
    expect(evening([[session("firefox", "out", now), late], [session("firefox", "out", now), edge()]], 6).moved).toBe(0);
  });
  it("an equally important program never takes an occupied seat", () => {
    expect(seat(["spotify"], mixer([spot(), edge()], {}), {}, 1)).toEqual(["spotify"]);
    expect(seat(["spotify"], mixer([spot(), dis()], {}), {}, 1)).toEqual(["discord"]);
  });
  it("gives the same seats when it is asked twice", () => {
    for (const { sessions, choice } of Object.values(scenarios) as MixerScenario[]) for (const room of [1, 2, 3, 7]) {
      const apps = mixer(sessions, choice), once = seat([], apps, choice ?? {}, room);
      expect(seat(once, apps, choice ?? {}, room)).toEqual(once);
    }
  });
});

describe("a tap in the list of programs", () => {
  const loud = programs([session("Spotify", "out", now)])[0], still = programs([session("Spotify")])[0];
  it("pins a program that is not shown and hides one that is", () => {
    expect(tap(still, {})).toEqual({ mode: undefined, pinned: ["Spotify"], hidden: [] });
    expect(tap(loud, {})).toEqual({ mode: undefined, pinned: [], hidden: ["Spotify"] });
    expect(tap(still, { mode: "all" })).toEqual({ mode: "all", pinned: [], hidden: ["Spotify"] });
  });
  it.each([["silent, silent", still, still], ["silent, playing", still, loud], ["playing, silent", loud, still], ["playing, playing", loud, loud]])("twice leaves nothing behind: %s", (_, first, second) => {
    expect(tap(second, tap(first, {}))).toMatchObject({ pinned: [], hidden: [] });
  });
  it("takes an old choice of a program's own part along, and never saves the web view's name", () => {
    const steam = programs(scenarios.headsetQuiet.sessions).find((p) => p.key === "steam")!;
    expect(tap(steam, { pinned: ["steamwebhelper", "Steam", "Backup"] }).pinned).toEqual(["Backup"]);
    expect(tap(programs(scenarios.webView.sessions).find((p) => p.title === "Teams")!, {}).hidden).toEqual(["ms-teams"]);
  });
  it("keeps the lists loadable: at most 60 names of 80 characters, the oldest goes", () => {
    const full = Array.from({ length: 60 }, (_, i) => `app${i}`), next = tap(still, { pinned: full }).pinned!;
    expect([next.length, next[0], next.at(-1)]).toEqual([60, "app1", "Spotify"]);
    const long = programs([session("x".repeat(120))])[0], pinned = tap(long, {}).pinned!;
    expect(validMixerList(pinned)).toBe(true);
    expect(names(mixer([session("x".repeat(120))], { pinned }))).toHaveLength(1);
  });
  it("names why a program is there or not", () => {
    const say = (s: AudioSession, choice: MixerChoice = {}) => why(programs([s])[0], choice);
    expect([say(session("a"), { pinned: ["a"] }), say(session("a", "out", now), { hidden: ["a"] }), say(session("a", "out", { ...now, mute: true })), say(session("a", "out", { ...call, ...game })), say(session("a", "out", call)),
      say(session("a", "out", now)), say(session("a", "out", just)), say(session("a"))]).toEqual(["kept", "hidden", "muted", "game", "call", "now", "recent", "silent"]);
    // A headset program always has the microphone open: that is no call.
    expect(say(session("wallpaper64", "out", call))).toBe("now");
  });
  it("lists chosen programs that are not open, so every choice can be undone; not the web view's name", () => {
    const apps = programs([session("Spotify")]);
    const closed = closedApps(apps, { pinned: ["spotify", "Backup"], hidden: ["steam", "backup", "msedgewebview2"] });
    expect(closed.map((p) => [p.title, p.sessions.length])).toEqual([["Backup", 0], ["steam", 0]]);
    expect(tap(closed[1], { pinned: ["Backup"], hidden: ["steam"] })).toMatchObject({ pinned: ["Backup"], hidden: [] });
  });
});

describe("one level for several sessions", () => {
  it("does not jump when a stream stops and starts again", () => {
    const run = [{ volume: .4, playing: true, mute: true, lead: true }, { volume: 1, playing: false, mute: false }], gap = [{ ...run[0], playing: false }, run[1]];
    expect([run, gap, run].map((list) => level(list))).toEqual(Array(3).fill({ volume: .4, mute: true }));
  });
  it("without a mark is the loudest running one, else the one on the usual output, else the loudest", () => {
    const s = (volume: number, deviceId: string, running = false) => ({ volume, deviceId, playing: running, mute: false });
    expect(level([s(.9, "a"), s(.3, "b", true), s(.5, "c", true)], "a").volume).toBe(.5);
    expect(level([s(.9, "a"), s(.3, "b")], "b").volume).toBe(.3);
    expect(level([s(.3, "a"), s(.9, "b")], "c").volume).toBe(.9);
  });
  it("is muted when every running session is", () => {
    const s = (mute: boolean, running: boolean) => ({ volume: 1, playing: running, mute });
    expect([level([s(true, true), s(false, false)]).mute, level([s(true, true), s(false, true)]).mute, level([s(true, false)]).mute]).toEqual([true, false, true]);
  });
  it("sets them in the proportions from before", () => {
    expect([spread([1, .4], .4, .2), spread([.8, .4], .8, 1), spread([0, 0], 0, .3), spread([.8, .4], .8, 0)]).toEqual([[.5, .2], [1, .5], [.3, .3], [0, 0]]);
  });
});

describe("the names of outputs", () => {
  it("are what tells outputs of the same device apart, else the device", () => {
    expect(virtual.slice(0, 6).map((d) => outputName(d, virtual))).toEqual(["Gaming", "Chat", "Media", "Aux", "Microphone", "Demo Headset"]);
    expect(outputName(plain[0], plain)).toBe("Demo Audio");
    expect(outputName(output("o", "Kopfhörer"), plain)).toBe("Kopfhörer");
  });
  it("under “Ausgabe” say that calls go elsewhere, else the device where there are several", () => {
    expect(outputLine(virtual)).toEqual({ name: "Gaming", only: true });
    expect(outputLine([output("a", "Lautsprecher (Demo Audio)", { active: true, communications: true }), output("b", "Kopfhörer (Demo Headset)")])).toEqual({ name: "Demo Audio", only: false });
    expect(outputLine(plain)).toBeNull();
    expect(outputLine([microphone()])).toBeNull();
  });
  it("under a program are the ones it plays on, and nothing when that is only the usual one", () => {
    const [skyline, discord, spotify] = mixer(scenarios.headsetGame.sessions, {});
    expect([skyline, discord, spotify].map((p) => outputsOf(p, virtual))).toEqual([[], ["Chat"], ["Media"]]);
    const both = programs([session("obs64", "g", now), session("obs64", "m", now), session("obs64", "c")])[0];
    expect(outputsOf(both, virtual)).toEqual(["Gaming", "Media"]);
  });
});
