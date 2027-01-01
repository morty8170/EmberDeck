// The panel's side of the live preview of a phone or tablet (PreviewFrame.tsx): the real phone page (remote.html#preview) runs
// in a frame and gets everything from the panel window, never from the host (the host ignores that frame,
// BridgeDispatcher.Admit). This answers "init" with the panel's own profile, holding only the chosen device layout, and
// the state cut to the device's data areas; it forwards the panel's live data (only changed keys) and answers the read
// commands a device that may only look gets ("View"), with the leases under the holder "preview". Anything else is
// refused with a preview text. It also tells the page the safe area of the device frame drawn around it (bezel.ts).
// Messages are accepted only from that frame and this origin, and sent only to it. The frame changes nothing on the PC: what
// is not one of these reads is refused, and what is not a request at all is not heard. Arranging the pages happens in the
// panel's own document, over the frame (devices/studio/StageOverlay.tsx).
// One preview at a time: every preview shares the host's lease holder "preview", so a second one would replace the
// first one's Home Assistant set and end its leases when it closes. The host also gives back the preview's leases when
// the page starts again ("init").
import "../locales/en-remote-pc";
import type { AppInfo } from "../DeckContext";
import type { Command, InitResult, RemoteTierName } from "../commands";
import { msg } from "../i18n";
import type { Insets } from "../shell/useSwipes";
import type { SnapshotStore } from "../snapshotStore";
import type { AgentActivity, Profile, Snapshot } from "../types";

/** The dashboard's origin: the preview page is one of its pages (UiSecurity.PreviewPage in the host). */
export const PREVIEW_ORIGIN = "https://emberdeck.local";
export const PREVIEW_SRC = `${PREVIEW_ORIGIN}/remote.html#preview`;

/** Data areas of a device (RemoteScopes in the host, in camelCase). */
export type PreviewScope = "system" | "media" | "weather" | "games" | "homeAssistant" | "agents" | "calendar" | "notes" | "photos" | "notifications" | "discordVoice" | "friends" | "windows";
/** What a newly paired device sees (RemoteScopes.Default). */
export const defaultPreviewScopes: readonly PreviewScope[] = ["system", "media", "weather", "games", "homeAssistant", "agents"];

/** The state's keys per data area, exactly the host's for a device (RemoteFieldPolicy.SnapshotKeys; remoteContract.test.ts
 * compares both). Everything else stays on the PC (window titles and idle time, security, updates, monitors, the OLED
 * cover, the panel's device name, Home Assistant's check lines, EmberDeck's own resources); only the clock is always
 * there. Within the keys the preview passes the panel's values, except drive labels, the connection name, battery
 * device names and two marks of the mixer's programs (below):
 * the sensor ids keep the structure the device gets too (RemoteProjection.SensorId), so the hardware card shows the same
 * (hardwareProjection.test.tsx). Other values (agent sessions, Home Assistant entities …) are the panel's (BUGS.md). */
export const previewScopeKeys: Readonly<Record<PreviewScope, readonly (keyof Snapshot)[]>> = {
  system: ["sensors", "sensorError", "sensorsAt", "sensorsStale", "cpuTemperatureIssue", "hardwareNames", "network", "storage", "batteries", "powerPlan", "speedtest"],
  media: ["media", "mediaError", "mediaLast", "audio", "audioError", "sleepTimer"],
  games: ["game", "fps"],
  homeAssistant: ["haStatus", "haControls"],
  agents: ["codex", "claude", "agentActivity"],
  discordVoice: ["discord", "discordSpeaking"],
  // The hardware detail views' top programs: with "system" as well (previewSnapshot, RemoteProjection.Processes).
  windows: ["processes"],
  weather: [], calendar: [], notes: [], photos: [], notifications: [], friends: [],
};
/** Keys that need a second data area besides the one they are listed under (the host's projection checks it too). */
const alsoNeeds: Partial<Record<keyof Snapshot, PreviewScope>> = { processes: "system" };
export const previewAlwaysKeys: readonly (keyof Snapshot)[] = ["time"];

/** Commands a device that may only look gets (the "View" tier of RemoteCommands.cs, remoteContract.test.ts compares
 * both); the panel forwards them to the host. Not "feeds.images": the preview's news pictures come from the panel's own
 * picture addresses, never through the frame. */
export const previewReads: ReadonlySet<string> = new Set<Command>([
  "demand.set", "audio.spectrum", "network.ping", "ha.watch",
  "games.library", "games.cover", "media.apps", "weather.read", "feeds.read", "markets.quotes",
  "github.repos", "github.details", "github.stars", "spotify.read", "photos.list", "ha.events",
  // "PC-Steuerung" (lane L8a): the kitchen timers, the monitors for the PC controls and, with the data area, the windows.
  "timer.read", "display.list", "windows.list", "capture.read",
  "notifications.list", "steam.friends",
  // The hardware detail views (widgets/hardware/): the hour of history and the speed test's results.
  "hardware.history", "speedtest.history",
  // When the agents worked and waited (reduced below); who sits in the voice channels.
  "agents.activity", "discord.members",
]);
/** Read commands that need data areas of the device, all of them, as on the device itself (the calendars come from Home
 * Assistant: both areas). */
export const readScopes: Readonly<Partial<Record<string, readonly PreviewScope[]>>> = {
  "hardware.history": ["system"],
  "speedtest.history": ["system"],
  "photos.list": ["photos"],
  "ha.events": ["homeAssistant", "calendar"],
  "windows.list": ["windows"],
  "notifications.list": ["notifications"],
  "steam.friends": ["friends"],
  "agents.activity": ["agents"],
  "discord.members": ["discordVoice"],
};
/** What the device gets less of an answer than the panel: which task a stretch belongs to stays on the PC (RemoteProjection.AgentActivity). */
const deviceAnswer: Readonly<Partial<Record<string, (result: any) => unknown>>> = {
  "agents.activity": (result: AgentActivity) => ({ ...result, spans: result.spans.map(({ session: _, ...span }) => span) }),
};
/** Leases: forwarded with the preview's own holder, so they never replace the panel's. */
const leaseCommands: ReadonlySet<string> = new Set<Command>(["demand.set", "audio.spectrum", "network.ping", "ha.watch"]);
const HOLDER = "preview";

/** Values the host's projection changes within the keys in a way a card shows (ruling R46): the device gets no drive
 * label (it shows the model or kind), no connection name and no battery device names (it shows the kind); of the mixer's
 * programs it never learns which one uses the microphone, and which one is the game only with that data area; of an agent
 * never how it is set up. The same
 * input gives the same object (kept apart with and without the games), so the preview still sends only what changed. */
const reduced = { games: new WeakMap<object, unknown>(), others: new WeakMap<object, unknown>() };
const unnamed = (list: unknown) => Array.isArray(list) ? list.map((item) => ({ ...(item as object), name: "" })) : list;
const without = (value: object, ...keys: string[]) => Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));
const deviceValue: Partial<Record<keyof Snapshot, (value: Record<string, unknown>, games: boolean) => unknown>> = {
  storage: (storage) => Array.isArray(storage.drives) ? { ...storage, drives: storage.drives.map((drive) => ({ ...(drive as object), label: "" })) } : storage,
  network: (network) => without(network, "name"),
  // Setting an agent up (a sign-in's one-time code) is for the panel alone.
  codex: (agent) => without(agent, "connection"),
  claude: (agent) => without(agent, "connection"),
  audio: (audio, games) => Array.isArray(audio.sessions) ? { ...audio, sessions: audio.sessions.map((session) => without(session as object, "mic", ...(games ? [] : ["game"]))) } : audio,
  batteries: (batteries) => ({ ...batteries, devices: unnamed(batteries.devices), unsupported: unnamed(batteries.unsupported) }),
};

/** The state as the device would see it: only the keys of its data areas. */
export function previewSnapshot(snapshot: Snapshot, scopes: readonly PreviewScope[]): Partial<Snapshot> {
  const out: Record<string, unknown> = {};
  const all = snapshot as unknown as Record<string, unknown>, games = scopes.includes("games"), known = games ? reduced.games : reduced.others;
  for (const key of [...previewAlwaysKeys, ...scopes.flatMap((scope) => previewScopeKeys[scope] ?? [])]) {
    const value = all[key];
    if (value === undefined) continue;
    const second = alsoNeeds[key];
    if (second && !scopes.includes(second)) continue;
    const reduce = deviceValue[key];
    if (!reduce || !value || typeof value !== "object") { out[key] = value; continue; }
    if (!known.has(value)) known.set(value, reduce(value as Record<string, unknown>, games));
    out[key] = known.get(value);
  }
  return out as Partial<Snapshot>;
}

/** The panel's profile with only the chosen device layout (none when it is missing). */
export function previewProfile(profile: Profile, layoutId: string | null): Profile {
  const layout = layoutId ? profile.deviceLayouts?.find((l) => l.id === layoutId) : undefined;
  return { ...profile, deviceLayouts: layout ? [layout] : [] };
}

/** The rights of the paired device the preview shows, as its own ready frame names them: its tier (launch tiles live with
 * "Programme und Shortcuts starten", over Wi-Fi too since R44), its stored name and its rights of their own ("PC-Aktionen",
 * R42; "PC-Steuerung", "Discord bedienen", "KI-Freigaben", E10, ruling R15; "Dateien an den PC senden") – so the preview shows the same widgets and the
 * same way to a refused right (R43) as the device. */
export interface PreviewRights {
  name: string; tier: RemoteTierName; haScripts: boolean; pcActions: boolean; pcControl?: boolean; discordControl?: boolean; agentApprovals?: boolean;
  files?: boolean;
}

export interface PreviewConfig {
  /** Whose pages these are. With another one the page starts over: no message, open sheet or counter of the device before
   * stays. Missing: always the same one. */
  device?: string;
  profile: Profile;
  /** The device layout to show (profile.deviceLayouts); null: none chosen. */
  layoutId: string | null;
  scopes: readonly PreviewScope[];
  /** A paired device's rights, the one source of what the preview may show live ({t:"scopes"} carries them with every
   * change): "Nur ansehen" shows volumes read-only (remote/deviceControl.ts), "Bedienen" operable, launch tiles and PC
   * actions only with their right (the preview itself never sends a start or a PC action). None: a typical size without
   * a device (the setup's preview), no tier at all: the page acts and the preview refuses commands itself. */
  rights?: PreviewRights;
  version: string;
  app: AppInfo | null;
  /** On the studio's stage: the page of the Start view to keep showing ({t:"stage"}); missing or null: as on the device. */
  stage?: number | null;
  /** The safe area of the frame drawn around the page (bezel.ts): the page keeps its content clear of the drawn camera
   * cut-out and bars ({t:"insets"}, remote/previewInsets.ts). None: no frame. */
  insets?: Insets;
}
export interface PreviewHostDeps {
  /** The preview frame's window, null while it is not there. */
  target(): Window | null;
  /** The panel window, where the frame's messages arrive. */
  events: Pick<Window, "addEventListener" | "removeEventListener">;
  /** The panel's live data (DeckContext). */
  store: SnapshotStore;
  /** The panel's own way to the host (bridge.ts call). */
  call(method: Command, args: unknown): Promise<unknown>;
  /** The audio bands the host sends the panel ("spectrum"). */
  onSpectrum(listener: (bands: number[]) => void): () => void;
  /** The page asked for its start ("init") and got it: it is there and about to draw (the frame shows a calm surface until then). */
  onStarted?(): void;
}
export interface PreviewHost {
  /** Another device or layout, other data areas or a changed profile: the frame gets the new profile and, for other
   * areas, the whole state again. */
  configure(config: PreviewConfig): void;
  /** The frame is gone: stops listening and gives back the preview's leases. */
  dispose(): void;
}

type Request = { id: string; method: string; args: unknown };
const isRequest = (data: unknown): data is Request =>
  !!data && typeof data === "object" && typeof (data as Request).id === "string" && typeof (data as Request).method === "string";
const sameScopes = (a: readonly PreviewScope[], b: readonly PreviewScope[]) => a.length === b.length && a.every((scope) => b.includes(scope));
const sameRights = (a?: PreviewRights, b?: PreviewRights) =>
  a === b || (!!a && !!b && a.name === b.name && a.tier === b.tier && a.haScripts === b.haScripts && a.pcActions === b.pcActions
    && a.pcControl === b.pcControl && a.discordControl === b.discordControl && a.agentApprovals === b.agentApprovals && a.files === b.files);
const noInsets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
const sameInsets = (a: Insets = noInsets, b: Insets = noInsets) => a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;

export function createPreviewHost(deps: PreviewHostDeps, initial: PreviewConfig): PreviewHost {
  let config = initial;
  let started = false, disposed = false;
  let sent: Record<string, unknown> = {};
  // The preview's leases, to give back when it closes.
  const held = { topics: new Set<string>(), spectrum: false, ping: false, ha: false };

  /** What belongs together goes as one message, and the page draws it at once: the cards of one device never stand under
   * the rights of another, where they would ask for what is not theirs. */
  const post = (...frames: unknown[]) => { if (frames.length) deps.target()?.postMessage(frames.length === 1 ? frames[0] : frames, PREVIEW_ORIGIN); };
  const reply = (id: string, result: unknown, error?: string) => post(error === undefined ? { id, result } : { id, error });
  const cut = () => previewSnapshot(deps.store.get(), config.scopes) as Record<string, unknown>;
  // No `secure`: since ruling R44 the tier alone decides the launch tiles, and a preview is never a USB session.
  const scopesFrame = () => {
    const rights = config.rights;
    return rights
      ? { t: "scopes", scopes: config.scopes, name: rights.name, tier: rights.tier, haScripts: rights.haScripts, pcActions: rights.pcActions,
        pcControl: rights.pcControl === true, discordControl: rights.discordControl === true, agentApprovals: rights.agentApprovals === true,
        files: rights.files === true }
      : { t: "scopes", scopes: config.scopes };
  };

  const remember = (method: string, args: Record<string, unknown>) => {
    const on = args.enabled === true;
    if (method === "demand.set" && typeof args.topic === "string") { if (on) held.topics.add(args.topic); else held.topics.delete(args.topic); }
    else if (method === "audio.spectrum") held.spectrum = on;
    else if (method === "network.ping") held.ping = on;
    else if (method === "ha.watch") held.ha = Array.isArray(args.entities) && args.entities.length > 0;
  };

  // Same shape as the host sends a device (RemoteSession: the projected profile and the id of its layout).
  const profileFrame = () => ({ event: "profile", data: { profile: previewProfile(config.profile, config.layoutId), layout: config.layoutId } });
  const stageFrame = () => ({ t: "stage", page: config.stage ?? null });

  const onMessage = (event: MessageEvent) => {
    const frame = deps.target();
    if (disposed || !frame || event.source !== frame || event.origin !== PREVIEW_ORIGIN || !isRequest(event.data)) return;
    const { id, method } = event.data;
    if (method === "init") {
      sent = cut();
      started = true;
      const result: InitResult & { layoutId: string | null } = {
        profile: previewProfile(config.profile, config.layoutId) as unknown as InitResult["profile"],
        snapshot: sent as unknown as Snapshot, requests: [], notifications: [], version: config.version,
        app: config.app as AppInfo, profileError: null, profileRecovered: null, layoutId: config.layoutId,
      };
      // Before the answer comes what its first picture needs: the room of the drawn cut-out and bars, the page to show, and
      // the rights (it says "Für dieses Gerät nicht freigegeben" for widgets of areas that are off, remote/remoteLink.ts).
      post(...(config.insets ? [{ t: "insets", insets: config.insets }] : []), ...(typeof config.stage === "number" ? [stageFrame()] : []), scopesFrame(), { id, result });
      deps.onStarted?.();
      return;
    }
    if (!previewReads.has(method)) { reply(id, undefined, msg("In der Vorschau nicht verfügbar.")); return; }
    const given = event.data.args && typeof event.data.args === "object" && !Array.isArray(event.data.args) ? event.data.args as Record<string, unknown> : {};
    const needed = readScopes[method];
    // The frame rate's hour needs the area of the frame rate too (RemoteCommands.cs, HistoryArgs).
    const alsoGames = method === "hardware.history" && given.group === "fps" && !config.scopes.includes("games");
    if (alsoGames || (needed && !needed.every((scope) => config.scopes.includes(scope)))) { reply(id, undefined, msg("Für dieses Gerät nicht freigegeben.")); return; }
    // Whether the PC waits for a game: only with that data area, as on the device.
    const args = leaseCommands.has(method) ? { ...given, holder: HOLDER } : method === "capture.read" ? { ...given, games: config.scopes.includes("games") } : given;
    if (leaseCommands.has(method)) remember(method, given);
    deps.call(method as Command, args).then(
      (result) => reply(id, deviceAnswer[method] ? deviceAnswer[method](result) : result),
      (error: unknown) => reply(id, undefined, error instanceof Error ? error.message : String(error)),
    );
  };

  const unsubscribeStore = deps.store.subscribe(() => {
    if (!started || disposed) return;
    const next = cut();
    const delta: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(next)) if (sent[key] !== value) delta[key] = value;
    for (const key of Object.keys(sent)) if (!(key in next)) delta[key] = null;
    sent = next;
    if (Object.keys(delta).length) post({ event: "delta", data: delta });
  });
  const unsubscribeSpectrum = deps.onSpectrum((bands) => {
    if (started && !disposed && held.spectrum && config.scopes.includes("media")) post({ event: "spectrum", data: bands });
  });
  deps.events.addEventListener("message", onMessage);

  return {
    configure(next) {
      const before = config;
      config = next;
      if (!started || disposed) return;
      const frames: unknown[] = [], cutAnew = !sameScopes(next.scopes, before.scopes);
      if (next.device !== before.device) frames.push({ event: "restart", data: null });
      // The rights and the state before the cards that need them.
      if (cutAnew || !sameRights(next.rights, before.rights)) frames.push(scopesFrame());
      if (cutAnew) { sent = cut(); frames.push({ event: "snapshot", data: sent }); }
      if (next.profile !== before.profile || next.layoutId !== before.layoutId) frames.push(profileFrame());
      if (!sameInsets(next.insets, before.insets)) frames.push({ t: "insets", insets: next.insets ?? noInsets });
      // After the profile, so a page asked for (a page just added) is already there.
      if ((next.stage ?? null) !== (before.stage ?? null)) frames.push(stageFrame());
      post(...frames);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      deps.events.removeEventListener("message", onMessage);
      unsubscribeStore();
      unsubscribeSpectrum();
      // A failed release needs no handling: demand, spectrum and ping leases end by themselves (25, 10, 15 s), a kept
      // Home Assistant set only sends a few more entities, and the host logs a failed command itself.
      const release = (method: Command, args: Record<string, unknown>) => void deps.call(method, { ...args, holder: HOLDER }).catch(() => undefined);
      for (const topic of held.topics) release("demand.set", { topic, enabled: false });
      if (held.spectrum) release("audio.spectrum", { enabled: false });
      if (held.ping) release("network.ping", { enabled: false });
      if (held.ha) release("ha.watch", { entities: [] });
    },
  };
}
