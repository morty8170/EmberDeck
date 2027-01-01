// Bridge shim for the showcase. Injected as an init script (DevTools) into the REAL EmberDeck host, which runs with
// its own empty --data-dir. The page keeps talking to the host for its profile and backups only (allowlist below);
// every event the host pushes (sensors, media, audio devices, monitors, notifications, agent accounts …) is dropped and
// replaced by the invented demo bundle, and every other command is answered here, so nothing done in the showcase page
// can change the volume, open an overlay, start a program, call Home Assistant or start an AI task. (The host process
// itself still runs its own background services; see docs/development.md.)
// Runs inside the page: the function must stay self-contained (no imports, no outer variables).
import type { DemoBundle } from "./demo-data";
import type { DiscordDesk } from "./demo-discord";

export function installShim(demo: DemoBundle & { forward?: string[]; version?: string; agents?: Record<string, Record<string, unknown>>; /** Requests of the agents that wait. */ requests?: unknown[]; /** How many minutes ago EmberDeck started. */ activitySince?: number; discordDesk?: DiscordDesk; /** The installed music apps ("media.apps"); missing: the player alone. */ musicApps?: unknown[] }) {
  type Msg = { id?: string; event?: string; data?: unknown; result?: unknown; error?: string };
  const w = window as unknown as Record<string, any>;
  const real = w.chrome?.webview;
  if (!real || w.__showcase) return;
  // `demo.forward`: further commands a capture lets the real (isolated) host answer, e.g. the anonymous usage numbers'
  // own commands against a local test server (Debug host with --usage-preview --stats-url).
  const forward = new Set(["init", "profile.save", "profile.preserve", "profiles.list", "profiles.create", "profiles.switch",
    "profiles.confirm", "profiles.rename", "profiles.delete", "backups.list", "backups.read", "fonts.list", ...(demo.forward ?? [])]);
  const listeners: ((event: { data: unknown }) => void)[] = [];
  // Previews of captures and small pictures of photos from the phone come from hosts of their own, which have none here: the page
  // gets the demo's drawn pictures instead (a photo's id is one of demo-photos.ts, or a cover's with "~" and a number behind it).
  // (React sets a picture's address as an attribute and once more as a property.) Where a test runs this in Node as the data of
  // a demo PC (e2e/webkit-phone.spec.ts, e2e/send-look.spec.ts) there is no page and nothing to exchange.
  if (typeof HTMLImageElement !== "undefined") {
    const attribute = Element.prototype.setAttribute, address = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src")!, captureHost = "https://captures.emberdeck.local/", phoneHost = "https://phone.emberdeck.local/";
    const drawn = (value: unknown) => {
      const text = String(value);
      return (text.startsWith(captureHost) ? demo.captures.art[text.slice(captureHost.length).split("/")[0]]
        : text.startsWith(phoneHost) ? ({ ...demo.covers, ...demo.photos } as Record<string, string>)[text.slice(phoneHost.length).split("~")[0]] : undefined) ?? text;
    };
    Element.prototype.setAttribute = function (name: string, value: string) { attribute.call(this, name, name === "src" ? drawn(value) : value); };
    Object.defineProperty(HTMLImageElement.prototype, "src", { ...address, set(this: HTMLImageElement, value: string) { address.set!.call(this, drawn(value)); } });
  }
  const captures = structuredClone(demo.captures);
  /** Captures change as the host tells it: the state as a patch. */
  const captureNow = (more: Record<string, unknown>) => { Object.assign(captures.state, more, { count: more.count ?? captures.items.length }); emit({ event: "patch", data: { capture: structuredClone(captures.state) } }); };
  const pendingInit = new Set<string>();
  const state = { version: "", stopped: false, gaming: false, fresh: false, playing: true, media: true, volume: 0.62, mute: false, mic: !!demo.snapshot.audio?.devices.find((d) => d.id === "demo-mic")?.mute, oled: false, spectrum: 0, dropped: 0, calls: [] as string[], verbose: 0, apps: {} as Record<string, { volume?: number; mute?: boolean }>,
    plan: demo.features.powerPlan.active, sleep: null as null | { endsAt: number; total: number; mode: string; fade: number; paused: number | null },
    // The phone pictures: a fuller Discord call, and the kitchen timers by widget id (timer.read, as TimerService.Read).
    // The connection of Codex and Claude Code, by agent: the parts of `connection` a scene chose ("agents" in the bundle, or
    // __showcase.agent(name, { setup, … }) later on) or a button changed, and with `state` other fields of the agent. So every
    // state can be shown without a host; the code is invented.
    agents: structuredClone(demo.agents ?? {}) as Record<string, Record<string, unknown>>,
    crowd: false, timers: {} as Record<string, { duration: number; end: number | null; remaining: number; dndSet: boolean }>,
    // The anonymous usage numbers: the demo copy never sends and never asks. Public pictures show no community numbers
    // (they would be invented): the statistic shows its calm "not reachable" line unless a scene sets `community`.
    usageConsent: "unknown" as "unknown" | "granted" | "denied", usageAt: null as string | null,
    community: null as null | { live: number; day: number; week: number; month: number },
    // The speed test (0.34): a demo run started by "speedtest.start" or set by a scene (frozen at a moment of the run);
    // the stored results as the history answers them. Nothing is measured, nothing leaves the PC.
    speed: null as null | { start: number; frozen: number | null; cancelled: number | null; kept: boolean },
    speedHistory: demo.hardware.speedHistory.map(({ daysAgo, ...r }: any) => ({ ...r, at: Date.now() - Math.round(daysAgo * 86_400_000), provider: "Cloudflare" })) as any[] };
  w.__showcase = state;
  const emit = (data: unknown) => listeners.slice().forEach((fn) => { try { fn({ data }); } catch (e) { console.error(e); } });
  const t0 = Date.now();
  // The speed test's demo run (host SpeedTestService's state): ping for 2 s, download for 5 s, upload for 4 s, then the
  // demo result, which joins the history once.
  const speedNow = () => {
    const s = state.speed!;
    const r = demo.hardware.speedResult;
    const e = s.cancelled ?? s.frozen ?? (Date.now() - s.start) / 1000;
    const base = { at: s.start, source: "pc", provider: "Cloudflare", connection: r.connection, metered: false, error: null };
    const wave = (v: number) => Math.round(v * (0.94 + 0.06 * Math.sin(e * 3.7)) * 10) / 10;
    if (s.cancelled !== null) return { ...base, running: false, phase: "cancelled", progress: 0, mbps: null };
    if (e < 2) return { ...base, running: true, phase: "latency", progress: 0.15 * e / 2, mbps: null, ping: e > 0.4 ? r.ping : null };
    if (e < 7) return { ...base, running: true, phase: "download", progress: 0.15 + 0.45 * (e - 2) / 5, mbps: wave(r.download * Math.min(1, (e - 2) / 1.2)), ping: r.ping, jitter: r.jitter };
    if (e < 11) return { ...base, running: true, phase: "upload", progress: 0.6 + 0.4 * (e - 7) / 4, mbps: wave(r.upload * Math.min(1, (e - 7) / 1)), ping: r.ping, jitter: r.jitter, download: r.download };
    if (!s.kept) { s.kept = true; state.speedHistory.unshift({ ...r, at: s.start + 11_000, provider: "Cloudflare" }); }
    return { ...base, running: false, phase: "done", progress: 1, mbps: null, ...r };
  };
  // "hardware.history": the last hour drawn from each series' base value and swing, one point per 10 s, continuous
  // (no gap) so the charts read as a calm, plausible hour. The frame rate only while a demo game ran, with one drop each.
  const historyOf = (group: string) => {
    const { played, drops } = demo.hardware;
    const spec = (demo.hardware.history as Record<string, Record<string, [string, number, number]>>)[group] ?? {};
    const now = Date.now(), from = now - 3_600_000;
    const keys = Object.keys(spec);
    const times: number[] = [];
    const series: Record<string, any> = Object.fromEntries(keys.map((k) => [k, { unit: spec[k][0], values: [] as (number | null)[] }]));
    for (let i = 0; i < 360; i++) {
      const t = from + (i + 0.5) * 10_000;
      times.push(t);
      const ago = (now - t) / 60_000, drop = drops.find(([at]) => at - ago >= 0 && at - ago < 1 / 6);
      keys.forEach((k, j) => {
        if (group === "fps" && !played.some(([start, end]) => ago <= start && ago >= end)) { series[k].values.push(null); return; }
        if (k === "fps.low" && drop) { series[k].values.push(drop[1]); return; }
        const [unit, base, swing] = spec[k];
        const v = base + swing * (0.55 * Math.sin(i / 23 + j) + 0.3 * Math.sin(i / 7.3 + j * 2) + 0.15 * Math.sin(i / 2.1 + j));
        series[k].values.push(Math.round(Math.min(unit === "%" ? 100 : Infinity, Math.max(0, v)) * 100) / 100);
      });
    }
    for (const k of keys) {
      const values = series[k].values.filter((v: number | null) => v != null) as number[];
      series[k].min = Math.min(...values); series[k].max = Math.max(...values);
      series[k].avg = Math.round(values.reduce((a, b) => a + b, 0) / values.length * 100) / 100;
    }
    return { now, from, times, series };
  };
  /** An agent in another state, with the status text and fields the host sends along with it. */
  const agentAs = (agent: any, { state: more, ...connection }: Record<string, unknown>) => {
    agentSetupAs(agent, connection);
    Object.assign(agent, structuredClone(more ?? {}));
  };
  const agentSetupAs = (agent: any, connection: Record<string, unknown>) => {
    const setup = String(connection.setup ?? "ready"), codex = agent.account?.type === "chatgpt";
    agent.connection = { ...agent.connection, ...connection };
    if (setup === "ready") return;
    agent.status = ({ missing: "Nicht installiert", installing: "Wird installiert", signedOut: "Nicht angemeldet", otherAccount: "Ohne ChatGPT-Anmeldung", signingIn: "Anmeldung läuft", failed: "Startet nicht" } as Record<string, string>)[setup] ?? "Nicht verbunden";
    agent.installed = !["missing", "installing"].includes(setup);
    if (!agent.installed) agent.connection.version = null;
    if (setup !== "failed") { agent.account = setup === "otherAccount" ? { type: "apiKey" } : null; agent.limits = null; agent.limitsAt = null; }
    if (!codex) { agent.auth = ["checking", "off"].includes(setup) ? null : { loggedIn: setup === "failed", authMethod: "none" }; if (!agent.installed) agent.observationEnabled = false; }
    agent.sessions = agent.sessions.filter((s: any) => !["running", "waiting", "starting"].includes(s.status));
  };
  /** What a button of the connection does here: the state changes as on a real PC, and nothing is installed or signed in. */
  const agentNow = (name: string, connection: Record<string, unknown>) => { state.agents[name] = connection; const now = snapshot(); emit({ event: "patch", data: { codex: now.codex, claude: now.claude } }); return true; };
  (state as any).agent = agentNow;
  const snapshot = () => {
    const base = structuredClone(state.gaming ? demo.gamingSnapshot : demo.snapshot) as any;
    const t = (Date.now() - t0) / 1000;
    base.time = new Date().toISOString();
    base.sensors = base.sensors.map((s: any, i: number) => {
      const a = demo.wobble[s.id] ?? 0;
      const value = Math.round((s.value + a * (Math.sin(t / 3.1 + i) * .6 + Math.sin(t / 1.3 + i * 2) * .4)) * 10) / 10;
      return { ...s, value: s.unit === "%" ? Math.min(100, Math.max(0, value)) : value };
    });
    base.oledActive = state.oled;
    for (const [name, connection] of Object.entries(state.agents)) agentAs(base[name], connection);
    // A fresh copy: neither Home Assistant nor Discord set up yet (shows the setup guides).
    if (state.fresh) { base.haStatus = "Nicht eingerichtet"; base.haControls = []; base.discord = { ready: false }; }
    else if (state.crowd && base.discord?.voice) {
      const voice = base.discord.voice;
      voice.voice_states = [...voice.voice_states, ...structuredClone(demo.discordCrowd.joined)]
        .map((m: any) => (demo.discordCrowd.localMute.includes(m.user.id) ? { ...m, mute: true } : m));
    }
    if (!state.media) base.media = { available: false };
    else if (demo.spotifyOn && base.media) { base.media.source = "Spotify"; base.media.appName = "Spotify"; base.media.position = 96 + (state.playing ? t : 0); base.media.positionAt = Date.now(); base.media.playing = state.playing; }
    else if (base.media) { base.media.playing = state.playing; base.media.position = 96 + (state.playing ? t : 0); base.media.positionAt = Date.now(); }
    const out = base.audio.devices.find((d: any) => d.id === "demo-speakers"); if (out) { out.volume = state.volume; out.mute = state.mute; }
    const mic = base.audio.devices.find((d: any) => d.id === "demo-mic"); if (mic) mic.mute = state.mic;
    // What was set on the mixer: every session named in a command (state.apps by session id).
    for (const s of base.audio.sessions) Object.assign(s, state.apps[s.id]);
    if (base.fps?.value) base.fps.value = Math.round(base.fps.value * (1 + Math.sin(t) * .04));
    base.network.downBytes = Math.round(3_150_000 + Math.sin(t / 2) * 900_000);
    // An installed copy that is up to date (the showcase never asks GitHub).
    base.update = { status: "current", current: state.version, canInstall: true, checkedAt: new Date(t0 - 20 * 60_000).toISOString() };
    // Invented Windows protection state (the host's real check never reaches the page).
    base.security = structuredClone(demo.security);
    base.security.checkedAt = new Date(t0 + 30_000).toISOString();
    base.security.components.forEach((c: any) => { if (c.lastBlocked === "") c.lastBlocked = new Date(t0 - 9 * 60_000).toISOString(); });
    // Newer widgets: drives, batteries and power plans (demo values; the host's own readers never reach the page).
    base.storage = structuredClone(demo.features.storage);
    if (base.storage.drives[0]) base.storage.drives[0].read = Math.round(14_000_000 + Math.sin(t / 2) * 6_000_000);
    base.batteries = structuredClone(demo.features.batteries);
    base.powerPlan = { ...structuredClone(demo.features.powerPlan), active: state.plan };
    base.capture = { ...structuredClone(captures.state), game: state.gaming };
    // The hardware detail views: the demo top programs (the host reads them only while a detail view is open) and the
    // speed test's demo run once one was started.
    base.processes = { ...structuredClone(demo.hardware.processes), at: Date.now() };
    if (state.speed) base.speedtest = speedNow();
    const s = state.sleep;
    if (s) {
      const left = s.paused ?? Math.max(0, (s.endsAt - Date.now()) / 1000);
      base.sleepTimer = { active: true, mode: s.mode, paused: s.paused !== null, endsAt: s.paused === null ? s.endsAt : null, left: Math.round(left), total: s.total, fade: s.fade, fading: s.paused === null && s.fade > 0 && left <= s.fade };
    }
    return base;
  };
  // "Handy & Tablet": the demo status with three paired devices. Every remote.* command is answered here (never
  // forwarded), so the host's own server, firewall rule and device list stay untouched; the usage only changes what the
  // page shows (device centre as the main view, settings). Changes are sent as the host does, as a "remote" event.
  const remote = structuredClone(demo.remote) as any;
  remote.devices.forEach((d: any) => { d.pairedAt = new Date(t0 - d.pairedDaysAgo * 86_400_000).toISOString(); d.lastSeen = new Date(t0 - d.seenMinutesAgo * 60_000).toISOString(); });
  const remoteNow = () => {
    const s = structuredClone(remote);
    const on = s.usage !== "panel" && s.enabled;
    s.listening = on; s.reason = on ? null : "off"; s.address = on ? s.address : null;
    // The USB listener runs with the server and the switch; a device paired over the cable is connected only then.
    s.usb.listening = on && s.usb.enabled; s.usb.reverse = s.usb.listening && s.usb.reverse;
    s.devices = s.devices.filter((d: any) => !(s.hidden ?? []).includes(d.id))
      .map(({ pairedDaysAgo: _p, seenMinutesAgo: _s, ...d }: any) => ({ ...d, connected: on && d.connected && (!d.secure || s.usb.listening) }));
    // "Unterwegs (über Tailscale)": the VPN listener runs as on the host only with the server, its switch, Tailscale's
    // adapter and its own rule.
    const vpnOn = on && s.vpn.enabled && s.vpn.adapterUp && !!s.vpn.address && s.vpn.firewall === "ok";
    s.vpn.listening = vpnOn;
    s.vpn.reason = vpnOn ? null : !on || !s.vpn.enabled ? "off" : !s.vpn.adapterUp ? "noVpnAdapter" : !s.vpn.address ? "noVpnAddress" : "noFirewallRule";
    delete s.demoPairing; delete s.demoOpen; delete s.demoDiagnostics; delete s.hidden; delete s.deviceDefaults;
    if (!s.diagnostics) delete s.diagnostics;
    return s;
  };
  const remoteChanged = () => { const s = remoteNow(); setTimeout(() => emit({ event: "remote", data: structuredClone(s) }), 20); return s; };
  real.addEventListener("message", (e: MessageEvent) => {
    const m = e.data as Msg;
    // Every event the host pushes carries live data of this PC (snapshot, monitors, notifications, …): drop them all.
    if (m?.event) { state.dropped++; return; }
    if (m?.id && pendingInit.has(m.id)) {
      pendingInit.delete(m.id);
      const r = (m.result ?? {}) as any;
      // `demo.version`: what the pictures are to say, while the project still has the version before.
      if (demo.version) { r.version = demo.version; if (r.app) r.app.version = demo.version; }
      w.__showcaseRealInit = { snapshot: r.snapshot, app: r.app, notifications: r.notifications };
      state.version = r.version ?? r.app?.version ?? "";
      emit({ ...m, result: { ...r, snapshot: snapshot(), notifications: structuredClone(demo.notifications), requests: structuredClone(demo.requests ?? []),
        app: r.app && { ...r.app, isolated: false, portable: false, perUser: false, cpuSensorService: true, touch: true, dataDir: "%LOCALAPPDATA%\\EmberDeck" } } });
      return;
    }
    emit(m);
  });
  const pngOf = (drawing: string) => new Promise<string>((done) => { const picture = new Image(); picture.onload = () => { const canvas = document.createElement("canvas"), side = Math.min(picture.width, picture.height); canvas.width = canvas.height = 64; canvas.getContext("2d")!.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, 64, 64); done(canvas.toDataURL("image/png")); }; picture.src = drawing; });
  /** "Ausprobieren": each step is done after a moment; one that opens `fails.example` does not work. */
  const tryOut = async (entry: any) => {
    const steps: any[] = entry.steps ?? [entry], results = steps.map((_, index) => ({ index, state: "skipped" as string, error: undefined as string | undefined }));
    state.stopped = false;
    for (const [index, step] of steps.entries()) {
      const say = (now: string) => { results[index]!.state = now; emit({ event: "step", data: { id: entry.id, index, count: steps.length, state: now } }); };
      if (state.stopped) break;
      say("running");
      await new Promise((done) => setTimeout(done, 450));
      if (String(step.target).includes("fails.example")) { results[index]!.error = "Der Browser antwortet nicht."; say("failed"); break; }
      say("done");
    }
    return results;
  };
  const answer = (method: string, args: any): unknown => {
    switch (method) {
      case "weather.read": return demo.weather;
      case "weather.search": return [{ id: 1, name: "Sampletown", admin1: "Demo", country: "Demo", latitude: 50, longitude: 10 }];
      // The shortcut editor: the demo programs, their drawings as the PNG an icon is, and a run whose steps take a moment.
      case "programs.list": { const lang = (w.savedProfile?.settings?.language ?? document.documentElement.lang) === "en" ? "en" : "de"; return { programs: demo.programs.map((p) => ({ id: p.id, name: p[lang], type: "app", target: `C:\\Demo\\${p.en}\\${p.id}.exe`, process: p.id, open: !!p.open })) }; }
      case "programs.icon": { const drawing = demo.programs.find((p) => p.id === args?.id)?.icon ?? demo.covers[String(args?.id).replace(/^game:/, "")]; return drawing ? pngOf(drawing) : null; }
      case "shortcut.try": return tryOut(args);
      case "shortcut.cancel": state.stopped = true; return true;
      case "games.library": return demo.library;
      case "games.cover": return demo.covers[args?.id] ?? null;
      case "games.hero": return demo.heroes[args?.id] ?? null;
      case "ha.events": return demo.calendar;
      case "windows.list": return demo.windows;
      case "media.apps": return structuredClone(demo.musicApps) ?? [{ id: "demo-player", name: "Demo-Player", icon: null, running: true }];
      case "media.players": {
        const { media } = snapshot();
        return { players: [...(media?.available ? [{ source: media.source, name: media.appName ?? "", title: media.title, artist: media.artist, cover: media.cover, playing: !!media.playing }] : []), ...structuredClone(demo.players)] };
      }
      case "media.control": if (args?.action === "play" || args?.action === "pause" || args?.action === "toggle") state.playing = !state.playing; return true;
      case "audio.set":
        if (Array.isArray(args?.sessions)) for (const { sessionId, volume } of args.sessions) state.apps[sessionId] = { ...state.apps[sessionId], ...(typeof volume === "number" ? { volume } : {}), ...(typeof args.mute === "boolean" ? { mute: args.mute } : {}) };
        else if (args?.deviceId === "demo-mic" && typeof args.mute === "boolean") state.mic = args.mute;
        else { if (typeof args?.volume === "number") state.volume = args.volume; if (typeof args?.mute === "boolean") state.mute = args.mute; }
        return true;
      // The demo agents' last two hours; one that is not set up in this scene has none.
      case "agents.activity": {
        const now = snapshot(), at = (minutes: number) => new Date(t0 - minutes * 60_000).toISOString();
        return { since: new Date(Date.now() - (demo.activitySince ?? 120) * 60_000).toISOString(), spans: demo.activity.filter((span) => now[span.agent].connection.setup === "ready").map((span) => ({ ...span, from: at(span.from), to: span.to === null ? null : at(span.to) })) };
      }
      case "agents.check": { const setup = state.agents[args?.agent]?.setup ?? "ready"; return { setup }; }
      case "agents.install": agentNow(args?.agent, { setup: "installing" }); return { started: true };
      case "codex.login": { const code = args?.way === "code" ? "7KQM-4XRT" : null; agentNow("codex", { setup: "signingIn", login: { way: code ? "code" : "browser", code, since: new Date().toISOString() } }); return { way: args?.way, code }; }
      case "codex.login.open": return true;
      case "codex.login.cancel": return agentNow("codex", { setup: "signedOut" });
      case "claude.login": agentNow("claude", { setup: "signingIn", login: { way: "window", since: new Date().toISOString() } }); return { way: "window" };
      case "claude.login.cancel": return agentNow("claude", { setup: "signedOut" });
      case "claude.observe": case "claude.approvals": {
        const more = (state.agents.claude?.state ?? {}) as Record<string, unknown>, on = !!args?.enabled;
        agentNow("claude", { ...state.agents.claude, state: { ...more, ...(method === "claude.observe" ? { observationEnabled: on, ...(on ? {} : { approvalsEnabled: false }) } : { approvalsEnabled: on }) } });
        return { observationEnabled: on, preservedStatusLine: false };
      }
      case "oled.toggle": state.oled = !state.oled; return true;
      case "audio.spectrum": state.spectrum = args?.enabled ? Date.now() : 0; return true;
      case "settings.read": return { autostartEnabled: true, autostartAvailable: true, integrations: { games: { steamGridDb: false }, discord: { configured: !state.fresh, consoleFallback: false } } };
      case "discord.action": if (demo.discordDesk) {
        // The Discord places' own demo (demo-discord.ts): servers, channels and messages, and what is switched shows at once.
        const { guilds, channels, texts, messages } = demo.discordDesk, now = demo.snapshot.discord!, say = (discord: object) => { demo.snapshot.discord = { ...now, ...discord } as typeof now; emit({ event: "patch", data: { discord: structuredClone(demo.snapshot.discord) } }); return true; };
        const person = (id: string, change: object) => say({ voice: { ...now.voice, voice_states: now.voice?.voice_states?.map((one) => one.user.id === id ? { ...one, ...change } : one) } });
        switch (args?.action) {
          case "servers": return { guilds };
          case "channels": return { channels: (channels[args.id] ?? []).map(([id, name]) => ({ id, name, type: 2 })) };
          case "textChannels": return { channels: texts.map(([id, name]) => ({ id, name, type: 0 })) };
          case "messages": return { id: args.id, messages };
          case "mute": return say({ audio: { ...now.audio, mute: !now.audio?.mute } });
          case "deafen": return say({ audio: { ...now.audio, deaf: !now.audio?.deaf } });
          case "leave": return say({ voice: undefined });
          case "userMute": return person(args.id, { mute: args.mute });
          default: return true;
        }
      }
      return args?.action === "servers" ? { guilds: demo.snapshot.discord?.voice?.guild ? [demo.snapshot.discord.voice.guild] : [{ id: "3001", name: "Demo server" }] } : args?.action === "channels" ? { channels: [{ id: "2001", name: "Game night", type: 2 }, { id: "2002", name: "Lounge", type: 2 }] } : true;
      // Who sits in the demo's voice channels; the call's people come from the state, as on the PC.
      case "discord.members": {
        const call = snapshot().discord?.voice, inCall = (call?.voice_states ?? []).map((m: any) => ({ id: m.user.id, name: m.nick, mute: !!m.voice_state?.self_mute, deaf: !!m.voice_state?.self_deaf }));
        return { channels: Object.fromEntries((args?.ids ?? []).map((id: string) => [id, id === call?.id ? { count: inCall.length, people: inCall.slice(0, 25) } : structuredClone(demo.discordRooms[id] ?? null)])) };
      }
      case "discord.windows": return [];
      case "display.brightness": return 70;
      // HDR: only the demo's own state changes. A device asks for it with "hdr" (RemoteCommands.PcControl.cs).
      case "display.hdr": {
        const screen = (demo.snapshot.hdr ?? []).find((s: any) => s.id === args?.id);
        if (screen) { screen.state = args?.on ? "on" : "off"; emit({ event: "patch", data: { hdr: structuredClone(demo.snapshot.hdr) } }); }
        return screen ? { id: screen.id, state: screen.state } : null;
      }
      // A phone's or tablet's monitor list (RemoteCommands.PcControl.cs): handles and "Monitor 2", EmberDeck on the second.
      case "display.list": if (args?.hdr) return { monitors: (demo.snapshot.hdr ?? []).map(({ state: hdr, deck, ...s }: any) => ({ ...s, hdr, label: `Monitor ${s.number}`, primary: !!s.main, panel: !!deck })), oledActive: state.oled, oledTarget: null };
        return { monitors: [{ id: "demo-1", label: "Monitor 1", primary: true, panel: false }, { id: "demo-2", label: "Monitor 2", primary: false, panel: true }],
        oledActive: state.oled, oledTarget: "demo-1" };
      case "wallpaper.list": return { available: false, items: [] };
      case "diagnostics.export": return { saved: null };
      // "Problem melden": an invented report (one suspected cause, demo facts only); nothing is written or copied.
      case "report.prepare": {
        const area = String(args?.category ?? "other");
        // The host writes findings in the interface language.
        const de = document.documentElement.lang !== "en";
        // Same texts and layout as the host's rule HA-TOKEN and ReportText, with invented facts.
        const T = (g: string, e: string) => (de ? g : e);
        const finding = {
          rule: "HA-TOKEN", confidence: "sure",
          title: T("Home Assistant lehnt den Token ab", "Home Assistant refuses the token"),
          explanation: T("Der gespeicherte Zugangstoken fehlt, ist ungültig oder gehört zu einem anderen Benutzer. Nach einer Ablehnung versucht EmberDeck es nicht weiter, weil Home Assistant sonst diesen PC sperren kann.",
            "The saved access token is missing, invalid or belongs to another user. After a refusal EmberDeck stops trying, because Home Assistant could otherwise block this PC."),
          fix: T("In Home Assistant unter Profil → Sicherheit einen neuen langlebigen Zugangstoken erstellen, unter Einstellungen → Home Assistant eintragen und „Verbindung speichern“ wählen.",
            "In Home Assistant create a new long-lived access token under Profile → Security, enter it under Settings → Home Assistant and choose “Save connection”."),
          action: { kind: "settings" as const, target: "ha" }, docs: "docs/troubleshooting.md#a-token-key-or-secret-is-rejected",
        };
        const findings = args?.source === "quick" || area === "smarthome" || area === "other" ? [finding] : [];
        const version = state.version || "0.27.0";
        // The version before (patch: one patch back, otherwise the previous minor), so the demo never names a newer one.
        const [major, minor, patch] = version.split(".").map((part: string) => Number.parseInt(part, 10) || 0);
        const before = patch > 0 ? `${major}.${minor}.${patch - 1}` : `${major}.${Math.max(0, minor - 1)}.0`;
        const areaName = area === "smarthome" ? T("Smart Home", "Smart home") : area;
        const often: Record<string, [string, string]> = { always: ["immer", "always"], sometimes: ["manchmal", "sometimes"], once: ["einmal", "once"] };
        const freq = args?.frequency ? `${T(...often[args.frequency])} (${args.frequency})` : "-";
        const summary = [
          T("== EmberDeck Fehlerbericht ==", "== EmberDeck problem report =="), "schema: 1", "ID: ED-270104-K7QF",
          T("Erstellt: 2027-01-04, 14 Uhr (UTC+1)", "Created: 2027-01-04, 14:00 (UTC+1)"),
          `Version: ${version} (Setup) | ${T("seit", "since")}: 2 d, ${T("vorher", "previously")} ${before}`,
          `${T("Bereich", "Area")}: ${areaName} (${area}) | ${T("Häufigkeit", "Frequency")}: ${freq} | ${T("Quelle", "Source")}: ${args?.source ?? "panel"}`,
          `${T("Was ist passiert", "What happened")}: ${args?.what || T("(keine Angabe)", "(not given)")}`,
          findings.length ? `${T("Kurzfazit", "In short")}: ${T("1 Verdachtsursache", "1 suspected cause")} – HA-TOKEN: ${finding.title} (${T("sicher", "sure")})`
            : `${T("Kurzfazit", "In short")}: ${T("Keine bekannte Ursache erkannt", "No known cause found")}`,
          `System: Windows Pro 24H2 (Build 26100.2605, X64) | ${T("Bildschirme", "Screens")}: 2 – 2560x1440 @100 % (${T("Haupt", "primary")}), 1280x720 @100 % (Touch)`,
          `${T("Fehler 24 h", "Errors 24 h")}: 1 ${T("Arten", "kinds")}, 12 ${T("Einträge", "entries")} | ${T("Letzte Sitzung", "Last session")}: ${T("sauber beendet", "ended normally")}`,
          T("----- Ende der Kurzfassung -----", "----- End of summary -----"),
        ];
        const crumbs = (args?.breadcrumbs ?? []).slice(-6).map((c: any) => `${Math.max(0, Math.round((Date.now() - c.at) / 1000))} s | ui | ${c.area} | ${c.key} | ${c.value ?? "-"}`);
        const lines = [...summary, "",
          T("== Verdachtsursachen ==", "== Suspected causes =="),
          ...(findings.length ? [T("# Regel | Sicherheit | Titel | Lösung | Hilfe", "# Rule | Confidence | Title | Fix | Guide"),
            `HA-TOKEN | ${T("sicher", "sure")} | ${finding.title} | ${finding.fix} | ${finding.docs}`] : [T("(keine)", "(none)")]),
          "", T("== Systemfakten ==", "== System facts =="),
          `EmberDeck: ${version}`, "WebView2: 140.0.3485.54", ".NET: .NET 10.0.9",
          `Smart App Control: on | SmartScreen: on | ${T("Signatur", "Signature")}: notSigned`,
          `Home Assistant: ${T("Token ungültig", "token invalid")} | Discord: ${T("bereit", "ready")} | Codex: ${T("bereit", "ready")}`,
          "", T("== Fehlerübersicht (24 h) ==", "== Errors (24 h) =="),
          T("# Zuletzt | Stufe | Bereich | Typ | Code | Anzahl", "# Last | Level | Area | Type | Code | Count"),
          "3 min | E | home-assistant | InvalidOperationException | 0x80131509 | 12",
          "", T("== Letzte Aktionen ==", "== Recent actions =="),
          T("# Zeit | Quelle | Bereich | Schlüssel | Wert", "# Time | Source | Area | Key | Value"),
          "4 min | host | ha | status | auth", ...crumbs,
          "", T("== Ende ED-270104-K7QF ==", "== End ED-270104-K7QF =="),
        ];
        const text = lines.join("\n");
        return { id: "demo-report-1", text, summary: summary.join("\n"), findings, removedLines: 0, warnings: [], bytes: text.length };
      }
      case "report.save": return { saved: "EmberDeck-report-demo.txt" };
      case "report.copySummary": return true;
      case "report.verbose":
        if (typeof args?.on === "boolean") state.verbose = args.on ? Date.now() + 24 * 3_600_000 : 0;
        return { on: state.verbose > 0, until: state.verbose || null };
      // Never asks GitHub: the demo shows an up-to-date copy.
      case "update.check": case "update.install": case "update.page": return null;
      // The demo never sends usage numbers and never asks; the switch only remembers what it was set to here.
      case "usage.consent.set": {
        const choice = args?.choice;
        state.usageConsent = choice === "granted" ? "granted" : "denied";
        state.usageAt = new Date().toISOString().replace(/\.\d+Z$/, "Z");
      }
      // falls through
      case "usage.consent":
        return { state: state.usageConsent, at: state.usageConsent === "unknown" ? null : state.usageAt, source: state.usageConsent === "unknown" ? null : "settings", previous: null, prompt: false, sends: true };
      case "usage.community":
        return state.community ? { ok: true, at: new Date().toISOString(), ...state.community } : { ok: false, reason: "offline" };
      // The demo protection state; Windows Security is never opened.
      case "security.check": return snapshot().security;
      case "security.open": return { opened: true };
      case "project.pick": case "file.pick": case "icon.pick": case "icon.fromFile": case "background.pick": case "background.pickFolder": return null;
      // Newer widgets: demo answers only; nothing reaches the internet, the disk or Windows settings.
      // Captures: a tap takes one of the demo's own pictures; nothing is captured, copied, opened or deleted on this PC.
      case "capture.list": return { items: structuredClone(captures.items) };
      case "capture.shot": case "capture.clip": {
        const clip = method === "capture.clip", seconds = args?.seconds ?? 30, key = clip ? `clip:${seconds}` : args?.key ?? "shot", kind: "clip" | "shot" = clip ? "clip" : "shot", at = Date.now(), own = [...captures.items].reverse().filter((item) => item.kind === kind), from = own.find((item) => item.seconds === (clip ? seconds : undefined)) ?? own[0] ?? demo.captures.items.find((item) => item.kind === kind)!, id = at.toString(16).padStart(32, "0");
        demo.captures.art[id] = demo.captures.art[from.id];
        captureNow({ busy: { kind, key, at }, result: null });
        setTimeout(() => captureNow({ busy: { kind, key, at, id } }), 90);
        setTimeout(() => {
          const item = { ...from, id, at, kind, ...(clip ? { seconds } : {}) };
          captures.items = [item, ...captures.items].slice(0, 24);
          captureNow({ busy: null, last: item, result: { key, at: Date.now(), id, ...(clip ? { seconds } : { copied: true }) } });
        }, 320);
        return true;
      }
      case "capture.delete": captures.items = captures.items.filter((item) => item.id !== args?.id); captureNow({ last: captures.state.last?.id === args?.id ? null : captures.state.last }); return true;
      case "capture.copy": case "capture.open": return true;
      // As the PC tells a phone or tablet (Services/Capture/CaptureForDevices.cs), for the keys it names.
      case "capture.read": {
        const all = captures.state, kept = all.replay, off = kept.mode === "off";
        const screens = Object.fromEntries((args?.keys ?? ["screen:main", "clip:30"]).filter((k: string) => k.startsWith("screen:")).map((k: string) => {
          const found = all.screens.find((one: any) => k === "screen:main" ? one.main : `screen:${one.key}` === k);
          return [k, found ? { place: found.place, number: found.number } : { missing: true }];
        }));
        return { now: Date.now(), screens, shots: all.shots, clips: all.clips, locked: false, replay: { state: off ? "off" : kept.state, holds: kept.holds, since: kept.since, held: kept.held, place: kept.place, number: kept.number, ...(off ? { asked: kept.asked } : {}) } };
      }
      // Nobody chooses anything on this PC: the key only says that somebody could.
      case "capture.area": captureNow({ busy: { kind: "area", key: "area", at: Date.now() } }); return true;
      case "capture.cancel": captureNow({ busy: null }); return true;
      // The last seconds switched off and on again: nothing is kept, only the state says so.
      case "capture.replay": {
        const mode = args?.mode === "last" ? "always" : args?.mode, { since: _, ...before } = captures.state.replay;
        captures.settings.mode = mode;
        captureNow({ replay: { ...before, asked: true, mode, state: mode === "off" ? "off" : mode === "games" && !state.gaming ? "waiting" : "starting" } });
        if (mode !== "off" && (mode !== "games" || state.gaming)) setTimeout(() => captureNow({ replay: { ...captures.state.replay, state: "running", since: Date.now() } }), 400);
        return true;
      }
      case "capture.notNow": return true;
      case "capture.retry": return false;
      case "capture.discard": captureNow({ waiting: null, result: null }); return true;
      case "capture.folder": return args?.reset ? structuredClone(captures.settings) : null; // the dialog, closed again
      case "capture.openFolder": return true;
      case "capture.settings": return structuredClone(captures.settings);
      case "capture.configure": {
        const { hotkeys, ...rest } = args ?? {};
        Object.assign(captures.settings, rest, rest.quality ? { used: rest.quality } : {});
        if (hotkeys) { Object.assign(captures.settings.hotkeys, hotkeys); captures.settings.hotkeyStatus = Object.fromEntries(Object.entries(captures.settings.hotkeys).filter(([, key]) => key).map(([what]) => [what, "ok"])); }
        return structuredClone(captures.settings);
      }
      case "capture.screen": return { key: captures.state.screens.find((screen) => screen.monitor === args?.monitorId)?.key };
      case "photos.list": return demo.features.photos;
      case "photos.info": return { name: demo.features.photos.items.find((p: any) => p.url === args?.url)?.name ?? "", taken: null };
      case "photos.pickFolder": case "photos.pickFiles": case "games.pick": return null;
      case "games.scanFolder": return { canceled: true };
      case "games.owned": return { ready: false, games: [] };
      // A phone's or tablet's list of messages (remote/deviceInbox.ts); the PC gets them with "init" and events.
      case "notifications.list": return demo.notifications;
      case "phone.delete": case "phone.read": {
        const phone = (demo.snapshot as any).phone, items = phone.items.filter((n: any) => method === "phone.read" || (args?.id && n.id !== args.id)).map((n: any) => ({ ...n, read: n.read || method === "phone.read" }));
        Object.assign(phone, { items, count: items.length });
        emit({ event: "patch", data: { phone: structuredClone(phone) } });
        return true;
      }
      case "phone.folder": return { path: args?.action === "choose" ? "D:\\Photos\\Phone" : "C:\\Users\\Public\\Downloads\\EmberDeck", standard: args?.action !== "choose", state: "fine", refused: null };
      case "feeds.read": return demo.features.feeds;
      case "feeds.test": return { ok: true, title: "Demo feed", items: 12 };
      case "markets.quotes": return demo.features.quotes;
      case "markets.search": {
        const q = String(args?.query ?? "").toLowerCase();
        return { items: demo.features.quotes.quotes.filter((x: any) => x.kind === args?.kind && `${x.name} ${x.ticker ?? ""}`.toLowerCase().includes(q))
          .map((x: any) => ({ kind: x.kind, symbol: x.symbol, name: x.name, detail: x.ticker })) };
      }
      case "github.repos": return demo.features.github;
      case "github.check": return { ok: true, fullName: args?.repo };
      case "github.details": return { items: args?.part === "runs" ? demo.githubRuns : [] };
      case "github.stars": return { complete: false, reason: "Zu viele Sterne für den vollständigen Verlauf; EmberDeck sammelt ihn ab jetzt selbst." };
      case "github.issueUrl": return { url: "https://example.com/issue" };
      case "github.createIssue": return null;
      case "steam.friends": return demo.features.friends;
      case "integrations.status": return { github: demo.features.github.rate, markets: { coingecko: true, twelvedata: true }, steam: { key: true, steamId: "76561190000000000", detected: null },
        spotify: { clientId: null, connected: !!demo.spotifyOn, user: demo.spotifyOn ? demo.spotify.user : null, premium: demo.spotifyOn ? true : null, redirectUri: "http://127.0.0.1:43819/callback", signingIn: false }, discordText: { enabled: false } };
      case "spotify.read": {
        // A connected demo account only when the capture run asks for it (spotifyOn); otherwise nothing is connected.
        if (!demo.spotifyOn) return null;
        const sp = demo.spotify;
        switch (args?.part) {
          case "player": return { connected: true, active: true, playing: state.playing, device: sp.devices[0], track: sp.current, liked: true, premium: true, user: sp.user };
          case "queue": return { connected: true, current: sp.current, items: sp.next };
          case "liked": return { connected: true, items: sp.liked };
          case "recent": return { connected: true, items: sp.recent };
          case "playlists": return { connected: true, items: sp.playlists };
          case "devices": return { connected: true, items: sp.devices };
          case "search": return { connected: true, items: [], playlists: [] };
          default: return { connected: true, items: sp.liked };
        }
      }
      case "spotify.act": return demo.spotifyOn ? true : null;
      case "spotify.signIn": case "integrations.set": case "steam.open": case "discord.openChannel": case "games.install": return null;
      case "power.plans": return { ...demo.features.powerPlan, active: state.plan };
      case "power.setPlan": state.plan = args?.id ?? state.plan; return { ...demo.features.powerPlan, active: state.plan };
      case "sleep.start": state.sleep = { endsAt: Date.now() + (args?.mode === "track" ? 184 : (args?.minutes ?? 30) * 60) * 1000, total: args?.mode === "track" ? 184 : (args?.minutes ?? 30) * 60, mode: args?.mode ?? "time", fade: args?.fade ?? 60, paused: null }; return snapshot().sleepTimer;
      case "sleep.pause": if (state.sleep) state.sleep.paused = Math.max(0, (state.sleep.endsAt - Date.now()) / 1000); return snapshot().sleepTimer ?? {};
      case "sleep.resume": if (state.sleep?.paused != null) { state.sleep.endsAt = Date.now() + state.sleep.paused * 1000; state.sleep.paused = null; } return snapshot().sleepTimer ?? {};
      case "sleep.extend": if (state.sleep) state.sleep.endsAt += (args?.minutes ?? 10) * 60_000; return snapshot().sleepTimer ?? {};
      case "sleep.cancel": state.sleep = null; return {};
      // The kitchen timers a phone reads while it shows one (the PC's clock and the demo timers; nothing runs on the host).
      case "timer.read": return { now: Date.now(), timers: structuredClone(state.timers) };
      case "timer.set": state.timers[args.id] = { duration: args.minutes * 60, end: null, remaining: args.minutes * 60, dndSet: false }; return { now: Date.now(), timers: structuredClone(state.timers) };
      case "timer.start": { const one = state.timers[args.id]; if (one) Object.assign(one, { end: Date.now() + one.remaining * 1000, dndSet: !!args.dnd }); return { now: Date.now(), timers: structuredClone(state.timers) }; }
      // A task or note from a phone, and a tick: taken, as the PC answers.
      case "lists.add": return { list: args?.list ?? crypto.randomUUID(), id: crypto.randomUUID() };
      case "lists.tick": return true;
      case "notes.add": return { id: crypto.randomUUID() };
      // The hardware detail views: the demo hour, and the speed test's demo run and results (nothing is measured).
      case "hardware.history": return historyOf(String(args?.group ?? ""));
      case "speedtest.history": return { provider: "Cloudflare", results: structuredClone(state.speedHistory) };
      case "speedtest.start":
        // One run at a time, as on the host (a second start leaves the running one alone).
        if (state.speed && speedNow().running) return { started: true, metered: false };
        state.speed = { start: Date.now(), frozen: null, cancelled: null, kept: false };
        setTimeout(() => emit({ event: "patch", data: { speedtest: speedNow() } }), 20);
        return { started: true, metered: false };
      case "speedtest.cancel":
        if (state.speed && speedNow().running) { state.speed.cancelled = (Date.now() - state.speed.start) / 1000; emit({ event: "patch", data: { speedtest: speedNow() } }); }
        return true;
      // "Handy & Tablet" (see remote above): demo answers in the shape of RemoteStatus.
      case "remote.status": case "remote.adb.choose": return remoteNow();
      case "remote.usage": if (["panel", "devices", "both"].includes(args?.usage)) remote.usage = args.usage; return remoteChanged();
      case "remote.configure":
        if (typeof args?.enabled === "boolean") remote.enabled = args.enabled;
        if (typeof args?.startHidden === "boolean") remote.startHidden = args.startHidden;
        if (typeof args?.port === "number") remote.port = args.port;
        if (args && "interfaceId" in args) remote.interfaceId = args.interfaceId ?? null;
        return remoteChanged();
      case "remote.port.free": return remoteNow(); // the demo's port is never taken
      case "remote.firewall": remote.firewall = args?.action === "remove" ? "missing" : "ok"; return remoteChanged();
      // "Unterwegs (über Tailscale)": the demo switch, MagicDNS name and VPN rule (the host's own stay untouched).
      case "remote.vpn":
        if (typeof args?.enabled === "boolean") remote.vpn.enabled = args.enabled;
        if (args && "name" in args) remote.vpn.name = args.name || null;
        return remoteChanged();
      case "remote.vpn.firewall": remote.vpn.firewall = args?.action === "remove" ? "missing" : "ok"; return remoteChanged();
      case "remote.pair.start":
        remote.pairing = { ...remote.demoPairing, expires: new Date(Date.now() + 600_000).toISOString(), manualExpires: new Date(Date.now() + 600_000).toISOString() };
        return remoteChanged();
      case "remote.pair.cancel": remote.pairing = null; return remoteChanged();
      case "remote.device.set": {
        const device = remote.devices.find((d: any) => d.id === args?.id);
        if (device) for (const key of ["name", "tier", "scopes", "haScripts", "pcActions", "pcControl", "discordControl", "agentApprovals", "files", "phoneNotices", "layoutId", "interfaceDesign", "preferredOrientation"]) if (args[key] !== undefined) device[key] = args[key];
        // As the host: "Nur ansehen" turns every right of its own off.
        if (device?.tier === "view") Object.assign(device, { haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, files: false, phoneNotices: false });
        return remoteChanged();
      }
      // The rights new devices get (demo: everything), and the closing of the card about the update's one-time raise.
      case "remote.defaults":
        if (args?.set) remote.deviceDefaults = structuredClone(args.set);
        if (args?.noticeSeen === true) { remote.grantsRaised = null; remoteChanged(); }
        return structuredClone(remote.deviceDefaults);
      case "remote.device.identify": return true;
      case "remote.device.remove": remote.devices = remote.devices.filter((d: any) => d.id !== args?.id); return remoteChanged();
      case "remote.device.removeAll": remote.devices = []; return remoteChanged();
      case "remote.usb": remote.usb.enabled = !!args?.enabled; return remoteChanged();
      // Nothing is downloaded and no phone is asked to open the app: the demo tool is already there.
      case "remote.adb.download": case "remote.adb.cancel": return remoteNow();
      // The app on the demo phone: installed at once.
      case "remote.app.install": {
        const phone = remote.usb.devices.find((d: any) => d.serial === args?.serial);
        if (phone) phone.app = { state: "current", installed: 1, shipped: 1, code: null };
        remoteChanged();
        return { ok: !!phone };
      }
      // What came of the app opened over the cable: the demo's chosen outcome (default: paired, confirm on the PC). As the
      // host does, the opening starts a pairing window.
      case "remote.app.open":
        remote.usb.opened = { serial: String(args?.serial ?? ""), ...(remote.demoOpen ?? { ok: true, state: "confirmed" }) };
        remote.pairing = { ...remote.demoPairing, expires: new Date(Date.now() + 120_000).toISOString(), manualExpires: new Date(Date.now() + 600_000).toISOString() };
        remoteChanged();
        // As the host: Android took the start (also when nothing came of it), or it did not ("failed").
        return { ok: remote.usb.opened.ok };
      // "Es klappt nicht?": the invented diagnosis (demo-data.ts demoRemote.demoDiagnostics), finished at once.
      case "remote.diagnose":
        if (args?.run) remote.diagnostics = { ...structuredClone(remote.demoDiagnostics), running: false, lastRun: new Date().toISOString() };
        return args?.run ? remoteChanged() : remoteNow();
      default: return true;
    }
  };
  const fake = {
    addEventListener: (_type: string, fn: (event: { data: unknown }) => void) => { listeners.push(fn); },
    removeEventListener: (_type: string, fn: (event: { data: unknown }) => void) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); },
    postMessage: (request: { id: string; method: string; args?: unknown }) => {
      state.calls.push(request.method);
      if (forward.has(request.method)) { if (request.method === "init") pendingInit.add(request.id); real.postMessage(request); return; }
      void Promise.resolve(answer(request.method, request.args)).then((result) => setTimeout(() => emit({ id: request.id, result }), 15));
    },
  };
  try { Object.defineProperty(w.chrome, "webview", { value: fake, configurable: true, writable: true }); }
  catch { w.chrome = { ...w.chrome, webview: fake }; }
  if (w.chrome.webview !== fake) throw new Error("showcase shim could not replace chrome.webview");
  setInterval(() => emit({ event: "snapshot", data: snapshot() }), 2000);
  setInterval(() => emit({ event: "notifications", data: structuredClone(demo.notifications) }), 15000);
  // Live spectrum while a visualizer asks for it (24 bands, 0..1): a calm, music-like shape.
  setInterval(() => {
    if (!state.spectrum || !state.playing || Date.now() - state.spectrum > 9000) return;
    const t = (Date.now() - t0) / 1000;
    // (The same as phonePages.ts demoMusic; this function goes to the page as text and brings everything along.)
    emit({ event: "spectrum", data: Array.from({ length: 24 }, (_, i) => Math.max(0, Math.min(1, (.8 - i * .015) * (.6 + .27 * Math.sin(t * 3.1 + i * i * .37) + .13 * Math.sin(t * 5.3 - i * 1.3))))) });
  }, 50);
  /** Switches the demo between desktop use and a running game (Gaming view, FPS). */
  w.__showcaseSetGaming = (on: boolean) => { state.gaming = on; emit({ event: "snapshot", data: snapshot() }); };
  /** Pauses or resumes the demo track. */
  w.__showcaseSetPlaying = (on: boolean) => { state.playing = on; emit({ event: "snapshot", data: snapshot() }); };
  /** Changes the demo's capture state (a running capture, one that is not saved, other screens …), as the host would tell it. */
  w.__showcaseSetCapture = (more: Record<string, unknown>) => captureNow(more);
  /** Removes or restores the media session (no session: no music island). */
  w.__showcaseSetRequests = (requests: unknown[]) => { demo.requests = requests; emit({ event: "requests", data: structuredClone(requests) }); };
  w.__showcaseSetMedia = (on: boolean) => { state.media = on; emit({ event: "snapshot", data: snapshot() }); };
  /** Shows a copy without Home Assistant and Discord, or the fully connected demo again. */
  w.__showcaseSetFresh = (on: boolean) => { state.fresh = on; emit({ event: "snapshot", data: snapshot() }); };
  /** A fuller Discord call (more people than a phone card shows, one muted for the PC's user only), or the usual one. */
  w.__showcaseSetCrowd = (on: boolean) => { state.crowd = on; emit({ event: "snapshot", data: snapshot() }); };
  // A key for another view, or a button that changes it.
  w.__showcaseHotkey = (action: string) => { emit({ event: "hotkey", data: { action } }); };
  /** The demo kitchen timers by widget id (what timer.read answers). */
  w.__showcaseSetTimers = (timers: typeof state.timers) => { state.timers = structuredClone(timers); };
  /** Changes the demo "Handy & Tablet" status (for example the usage) and tells the page, as the host would. */
  w.__showcaseSetRemote = (patch: Record<string, unknown>) => { Object.assign(remote, patch); remoteChanged(); };
  // The speed test's demo run goes out as the host pushes it (a patch a few times a second while it runs).
  setInterval(() => { if (state.speed && state.speed.frozen === null && state.speed.cancelled === null && (Date.now() - state.speed.start) < 12_000) emit({ event: "patch", data: { speedtest: speedNow() } }); }, 400);
  /** Shows the speed test at a moment of its demo run (seconds since the start; 30: finished), or none (null). */
  w.__showcaseSetSpeed = (seconds: number | null) => {
    state.speed = seconds === null ? null : { start: Date.now() - seconds * 1000, frozen: seconds, cancelled: null, kept: false };
    emit({ event: "snapshot", data: snapshot() });
  };
}
