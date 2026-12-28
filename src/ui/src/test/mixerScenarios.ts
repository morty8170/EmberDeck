// Invented PCs for the mixer: which programs have a sound session on which output, and what the host says about them.
// Programs that mixer.ts knows by name keep it, everything else is made up. Used by the tests of the rule and of the cards.
import type { MixerChoice } from "../mixer";
import type { AudioDevice, AudioSession } from "../types";

export interface MixerScenario { text: string; devices: AudioDevice[]; sessions: AudioSession[]; choice?: MixerChoice }

type Extra = Partial<AudioSession>;
/** What the host reads from the program's file (of the owner's, if there is one). */
const titles: Record<string, string> = {
  steam: "Steam", "Skyline-Win64": "Skyline Drift", Harvest: "Harvest Kingdom", Discord: "Discord", Spotify: "Spotify", msedge: "Edge", firefox: "Firefox",
  "ms-teams": "Teams", WhatsApp: "WhatsApp", Telegram: "Telegram", obs64: "OBS Studio", DemoMail: "Demo Mail", DemoSonar: "Demo Sonar", DemoHeadset: "Demo Headset Center", SomeApp: "Some App",
};
const owners: Record<string, string> = { steamwebhelper: "steam" };
let count = 0;
export const session = (name: string, deviceId = "out", extra: Extra = {}): AudioSession => {
  const owner = extra.owner ?? owners[name];
  return { id: `s${++count}`, deviceId, name, pid: 100 + count, volume: 1, mute: false, playing: false, title: titles[owner ?? name] ?? owner ?? name, ...(owner ? { owner } : {}), ...extra };
};
export const systemSounds = (deviceId = "out"): AudioSession => ({ id: `s${++count}`, deviceId, name: "Systemklänge", pid: 0, volume: 1, mute: false, playing: false, system: true });
/** Heard in the last 30 seconds, in a call, heard a few minutes ago, the running game. */
export const now: Extra = { playing: true, heard: "now" }, call: Extra = { ...now, mic: true }, just: Extra = { heard: "recent" }, game: Extra = { game: true };

export const output = (id: string, name: string, extra: Partial<AudioDevice> = {}): AudioDevice => ({ id, name, flow: "Render", volume: .62, mute: false, active: false, ...extra });
export const microphone = (extra: Partial<AudioDevice> = {}): AudioDevice => ({ id: "mic", name: "Mikrofon (Demo Headset)", flow: "Capture", volume: .8, mute: false, active: true, ...extra });
export const plain = [output("out", "Lautsprecher (Demo Audio)", { active: true, communications: true }), microphone()];

/** A headset program: five outputs of its own beside the real one; calls go to "Chat". */
const own = "Demo Virtual Audio Device";
export const virtual: AudioDevice[] = [
  output("g", `Demo Sonar - Gaming (${own})`, { active: true, volume: .7 }), output("c", `Demo Sonar - Chat (${own})`, { communications: true, volume: .55 }), output("m", `Demo Sonar - Media (${own})`, { volume: .4 }),
  output("a", `Demo Sonar - Aux (${own})`), output("x", `Demo Sonar - Microphone (${own})`), output("h", "Kopfhörer (Demo Headset)"), microphone({ name: `Demo Sonar - Microphone (${own})` }),
];
const idle = () => [
  ...["g", "m", "h"].map((d) => session("steam", d)), session("steamwebhelper", "g"), ...["g", "x", "h", "c"].map((d) => session("Discord", d, { volume: .8 })),
  ...["g", "m"].map((d) => session("msedge", d, { volume: .6 })), ...["g", "m"].map((d) => session("Spotify", d, { volume: .5 })),
  session("DemoSonar", "h"), session("msedgewebview2", "g", { owner: "DemoHeadset", helper: true }), ...["g", "c", "m", "a", "x", "h"].map(systemSounds),
];
const playing = () => [session("Skyline-Win64", "g", { volume: .65, ...now, ...game }), ...idle().map((s): AudioSession =>
  s.name === "Discord" && s.deviceId === "c" ? { ...s, ...call, lead: true } : s.name === "Spotify" && s.deviceId === "m" ? { ...s, ...now, lead: true }
    // It passes everything on to the real headset: heard, and it uses the microphone.
    : s.name === "DemoSonar" ? { ...s, ...call } : s)];
const background = ["DemoBroker", "armouryagent", "Backup", "Cleaner64", "Dropstore", "DemoLauncher", "Everyfile", "DriveSync", "iCUE", "KeySafe", "lghub", "Screenshots", "nvidia overlay", "SyncDrive", "PhoneHost", "PowerKeys",
  "RazerEngine", "realtekapp", "ShareTool", "slack", "steam", "Telegram", "WhatsApp", "wallpaper64", "ms-teams"];

export const scenarios = {
  headsetGame: { text: "headset program: game, call and music", devices: virtual, sessions: playing() },
  headsetQuiet: { text: "the same PC, nothing plays", devices: virtual, sessions: idle() },
  headsetKeptSteam: { text: "the same, quiet, Steam pinned", devices: virtual, sessions: idle(), choice: { pinned: ["steam"] } },
  headsetAll: { text: "the same with a game, all apps", devices: virtual, sessions: playing(), choice: { mode: "all" } },
  headsetOldPin: { text: "the same with a game, Steam pinned and silent", devices: virtual, sessions: playing(), choice: { pinned: ["steam"] } },
  gamer: { text: "the game is silent for a moment, a call, a launcher with a silent running stream, a wallpaper with sound", devices: plain,
    sessions: [systemSounds(), session("Skyline-Win64", "out", { ...game, playing: true }), session("Discord", "out", call), session("steam"), session("steamwebhelper", "out", { playing: true }), session("msedge"), session("DemoLauncher"), session("wallpaper64", "out", now)] },
  background: { text: "25 programs in the background, music", devices: plain, sessions: [systemSounds(), ...background.map((name) => session(name, "out", name === "wallpaper64" ? { playing: true } : {})), session("Spotify", "out", now)] },
  quietPc: { text: "an ordinary PC, quiet", devices: [plain[0], output("o2", "Demo Monitor (Demo Grafik)"), output("o3", "Digitalausgang (Demo Audio)"), microphone()], sessions: [...["out", "o2", "o3"].map(systemSounds), session("Discord"), session("Discord")] },
  afterVideo: { text: "an ordinary PC in a call, a video ended two minutes ago", devices: plain, sessions: [systemSounds(), session("Discord", "out", call), session("Discord"), session("msedge", "out", just)] },
  videoCall: { text: "a video call, music paused six minutes ago", devices: plain, sessions: [systemSounds(), session("ms-teams", "out", call), session("Spotify"), session("msedge"), session("explorer", "out", { helper: true })] },
  browserCall: { text: "a meeting in the browser, only you have spoken for ten minutes", devices: plain, sessions: [systemSounds(), session("msedge", "out", call), session("steam")] },
  ping: { text: "the moment of a ping during music", devices: plain, sessions: [systemSounds(), session("Telegram", "out", { playing: true }), session("Spotify", "out", now)] },
  quietStreams: { text: "a quiet evening, two programs hold a silent running stream", devices: plain, sessions: [systemSounds(), session("steamwebhelper", "out", { playing: true }), session("SomeApp", "out", { playing: true }), session("Spotify")] },
  streamer: { text: "a streamer: game, call, music, a recording program on two outputs", devices: [plain[0], output("o2", "Kopfhörer (Demo Headset)"), microphone()],
    sessions: [systemSounds(), systemSounds("o2"), session("Skyline-Win64", "out", { ...now, ...game }), session("Discord", "out", now), session("Discord", "o2"), session("obs64"), session("obs64", "o2", now), session("Spotify", "out", now),
      session("msedge"), session("msedge", "o2"), session("steam"), session("firefox")] },
  mutedBrowser: { text: "a browser muted on the card plays on", devices: plain, sessions: [systemSounds(), session("msedge", "out", { mute: true, playing: true, ...just }), session("steam")] },
  oldMute: { text: "a program muted in Windows months ago holds a running stream; music", devices: plain, sessions: [session("SomeApp", "out", { mute: true, playing: true }), session("Spotify", "out", now)] },
  hiddenCall: { text: "Discord hidden, then a call; music", devices: plain, sessions: [session("Discord", "out", call), session("Spotify", "out", now)], choice: { hidden: ["Discord"] } },
  webView: { text: "three programs through the web view, which was once hidden", devices: plain, choice: { hidden: ["msedgewebview2"] },
    sessions: [session("msedgewebview2", "out", { ...call, owner: "ms-teams" }), session("msedgewebview2", "out", { ...now, owner: "WhatsApp" }), session("msedgewebview2", "out", { ...now, owner: "DemoMail" })] },
  twoGames: { text: "game A idle in the background, game B played, a call", devices: plain, sessions: [session("Skyline-Win64", "out", { ...game, playing: true }), session("Harvest", "out", now), session("Discord", "out", call)] },
  keptOrder: { text: "pinned first Spotify, then Discord; a game and a browser play", devices: plain, choice: { pinned: ["Spotify", "Discord"] },
    sessions: [session("Discord"), session("Spotify"), session("Skyline-Win64", "out", { ...now, ...game }), session("msedge", "out", now)] },
  wrongNoise: { text: "programs whose names only contain a word of the helper list", devices: plain, sessions: [session("dialogix", "out", now), session("Auralis", "out", now), session("Sonarra", "out", now)] },
  nothing: { text: "no program, no microphone", devices: [plain[0]], sessions: [] },
} satisfies Record<string, MixerScenario>;
