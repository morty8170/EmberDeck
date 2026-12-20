// Bridge shim for the showcase. Injected as an init script (DevTools) into the REAL EmberDeck host, which runs with
// its own empty --data-dir. The page keeps talking to the host for its profile and backups only (allowlist below);
// every event the host pushes (sensors, media, audio devices, monitors, notifications, agent accounts …) is dropped and
// replaced by the invented demo bundle, and every other command is answered here, so nothing done in the showcase page
// can change the volume, open an overlay, start a program, call Home Assistant or start an AI task. (The host process
// itself still runs its own background services; see docs/development.md.)
// Runs inside the page: the function must stay self-contained (no imports, no outer variables).
import type { DemoBundle } from "./demo-data";

export function installShim(demo: DemoBundle & { forward?: string[] }) {
  type Msg = { id?: string; event?: string; data?: unknown; result?: unknown; error?: string };
  const w = window as unknown as Record<string, any>;
  const real = w.chrome?.webview;
  if (!real || w.__showcase) return;
  // `demo.forward`: further commands a capture lets the real (isolated) host answer, e.g. the anonymous usage numbers'
  // own commands against a local test server (Debug host with --usage-preview --stats-url).
  const forward = new Set(["init", "profile.save", "profile.preserve", "profiles.list", "profiles.create", "profiles.switch",
    "profiles.confirm", "profiles.rename", "profiles.delete", "backups.list", "backups.read", "fonts.list", ...(demo.forward ?? [])]);
  const listeners: ((event: { data: unknown }) => void)[] = [];
  const pendingInit = new Set<string>();
  const state = { version: "", gaming: false, fresh: false, playing: true, media: true, volume: 0.62, mute: false, mic: false, oled: false, spectrum: 0, dropped: 0, calls: [] as string[], verbose: 0,
    plan: demo.features.powerPlan.active, sleep: null as null | { endsAt: number; total: number; mode: string; fade: number; paused: number | null },
    // The phone pictures: a fuller Discord call, and the kitchen timers by widget id (timer.read, as TimerService.Read).
    crowd: false, timers: {} as Record<string, { duration: number; end: number | null; remaining: number; dndSet: boolean }>,
    // The anonymous usage numbers: the demo copy never sends and never asks. Public pictures show no community numbers
    // (they would be invented): the statistic shows its calm "not reachable" line unless a scene sets `community`.
    usageConsent: "unknown" as "unknown" | "granted" | "denied", usageAt: null as string | null,
    community: null as null | { live: number; day: number; week: number; month: number } };
  w.__showcase = state;
  const emit = (data: unknown) => listeners.slice().forEach((fn) => { try { fn({ data }); } catch (e) { console.error(e); } });
  const t0 = Date.now();
  const snapshot = () => {
    const base = structuredClone(state.gaming ? demo.gamingSnapshot : demo.snapshot) as any;
    const t = (Date.now() - t0) / 1000;
    base.time = new Date().toISOString();
    base.sensors = base.sensors.map((s: any, i: number) => {
      const a = demo.wobble[s.id] ?? 0;
      return { ...s, value: Math.round((s.value + a * (Math.sin(t / 3.1 + i) * .6 + Math.sin(t / 1.3 + i * 2) * .4)) * 10) / 10 };
    });
    base.oledActive = state.oled;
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
    const out = base.audio.devices.find((d: any) => d.id === "demo-speakers"); out.volume = state.volume; out.mute = state.mute;
    base.audio.devices.find((d: any) => d.id === "demo-mic").mute = state.mic;
    if (base.fps) base.fps.value = Math.round(144 + Math.sin(t) * 6);
    base.network.downBytes = Math.round(3_150_000 + Math.sin(t / 2) * 900_000);
    // An installed copy that is up to date (the showcase never asks GitHub).
    base.update = { status: "current", current: state.version, canInstall: true, checkedAt: new Date(t0 - 20 * 60_000).toISOString() };
    // Invented Windows protection state (the host's real check never reaches the page).
    base.security = structuredClone(demo.security);
    base.security.checkedAt = new Date(t0 + 30_000).toISOString();
    base.security.components.forEach((c: any) => { if (c.lastBlocked === "") c.lastBlocked = new Date(t0 - 9 * 60_000).toISOString(); });
    // Newer widgets: drives, batteries and power plans (demo values; the host's own readers never reach the page).
    base.storage = structuredClone(demo.features.storage);
    base.storage.drives[0].read = Math.round(14_000_000 + Math.sin(t / 2) * 6_000_000);
    base.batteries = structuredClone(demo.features.batteries);
    base.powerPlan = { ...structuredClone(demo.features.powerPlan), active: state.plan };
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
    // "Fernzugriff": the VPN listener runs as on the host only with the server, its switch, Tailscale's adapter and its own
    // rule; only then does the pairing offer the VPN address too.
    const vpnOn = on && s.vpn.enabled && s.vpn.adapterUp && !!s.vpn.address && s.vpn.firewall === "ok";
    s.vpn.listening = vpnOn;
    s.vpn.reason = vpnOn ? null : !on || !s.vpn.enabled ? "off" : !s.vpn.adapterUp ? "noVpnAdapter" : !s.vpn.address ? "noVpnAddress" : "noFirewallRule";
    if (s.pairing) { if (vpnOn && s.demoPairing.vpnUrl) s.pairing.vpnUrl = s.demoPairing.vpnUrl; else delete s.pairing.vpnUrl; }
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
      w.__showcaseRealInit = { snapshot: r.snapshot, app: r.app, notifications: r.notifications };
      state.version = r.version ?? r.app?.version ?? "";
      emit({ ...m, result: { ...r, snapshot: snapshot(), notifications: structuredClone(demo.notifications), requests: [],
        app: r.app && { ...r.app, isolated: false, portable: false, perUser: false, cpuSensorService: true, touch: true, dataDir: "%LOCALAPPDATA%\\EmberDeck" } } });
      return;
    }
    emit(m);
  });
  const answer = (method: string, args: any): unknown => {
    switch (method) {
      case "weather.read": return demo.weather;
      case "weather.search": return [{ id: 1, name: "Sampletown", admin1: "Demo", country: "Demo", latitude: 50, longitude: 10 }];
      case "games.library": return demo.library;
      case "games.cover": return demo.covers[args?.id] ?? null;
      case "games.hero": return demo.heroes[args?.id] ?? null;
      case "ha.events": return demo.calendar;
      case "windows.list": return demo.windows;
      case "media.apps": return [{ id: "demo-player", name: "Demo-Player", icon: null, running: true }];
      case "media.control": if (args?.action === "play" || args?.action === "pause" || args?.action === "toggle") state.playing = !state.playing; return true;
      case "audio.set":
        if (args?.deviceId === "demo-mic" && typeof args.mute === "boolean") state.mic = args.mute;
        else { if (typeof args?.volume === "number") state.volume = args.volume; if (typeof args?.mute === "boolean") state.mute = args.mute; }
        return true;
      case "oled.toggle": state.oled = !state.oled; return true;
      case "audio.spectrum": state.spectrum = args?.enabled ? Date.now() : 0; return true;
      case "settings.read": return { autostartEnabled: true, autostartAvailable: true, integrations: { games: { steamGridDb: false }, discord: { configured: !state.fresh, consoleFallback: false } } };
      case "discord.action": return args?.action === "servers" ? { guilds: [{ id: "3001", name: "Demo server" }] } : args?.action === "channels" ? { channels: [{ id: "2001", name: "Game night", type: 2 }, { id: "2002", name: "Lounge", type: 2 }] } : true;
      case "discord.windows": return [];
      case "display.brightness": return 70;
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
          T("== EmberDeck Fehlerbericht ==", "== EmberDeck problem report =="), "schema: 1", "ID: ED-261213-K7QF",
          T("Erstellt: 2026-12-13, 14 Uhr (UTC+1)", "Created: 2026-12-13, 14:00 (UTC+1)"),
          `Version: ${version} (Setup) | ${T("seit", "since")}: 2 d, ${T("vorher", "before")} ${before}`,
          `${T("Bereich", "Area")}: ${areaName} (${area}) | ${T("Häufigkeit", "Frequency")}: ${freq} | ${T("Quelle", "Source")}: ${args?.source ?? "panel"}`,
          `${T("Was ist passiert", "What happened")}: ${args?.what || T("(keine Angabe)", "(not given)")}`,
          findings.length ? `${T("Kurzfazit", "In short")}: ${T("1 Verdachtsursache", "1 suspected cause")} – HA-TOKEN: ${finding.title} (${T("sicher", "sure")})`
            : `${T("Kurzfazit", "In short")}: ${T("Keine bekannte Ursache erkannt", "No known cause detected")}`,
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
          "", T("== Ende ED-261213-K7QF ==", "== End ED-261213-K7QF =="),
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
      case "photos.list": return demo.features.photos;
      case "photos.info": return { name: demo.features.photos.items.find((p: any) => p.url === args?.url)?.name ?? "", taken: null };
      case "photos.pickFolder": case "photos.pickFiles": case "games.pick": return null;
      case "games.scanFolder": return { canceled: true };
      case "games.owned": return { ready: false, games: [] };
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
      case "github.details": return { items: [] };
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
      // "Handy & Tablet" (see remote above): demo answers in the shape of RemoteStatus.
      case "remote.status": case "remote.adb.choose": return remoteNow();
      case "remote.usage": if (["panel", "devices", "both"].includes(args?.usage)) remote.usage = args.usage; return remoteChanged();
      case "remote.configure":
        if (typeof args?.enabled === "boolean") remote.enabled = args.enabled;
        if (typeof args?.startHidden === "boolean") remote.startHidden = args.startHidden;
        if (typeof args?.port === "number") remote.port = args.port;
        if (args && "interfaceId" in args) remote.interfaceId = args.interfaceId ?? null;
        return remoteChanged();
      case "remote.firewall": remote.firewall = args?.action === "remove" ? "missing" : "ok"; return remoteChanged();
      // "Fernzugriff": the demo switch, MagicDNS name and VPN rule (the host's own rule and listener stay untouched).
      case "remote.vpn":
        if (typeof args?.enabled === "boolean") remote.vpn.enabled = args.enabled;
        if (args && "name" in args) remote.vpn.name = args.name || null;
        return remoteChanged();
      case "remote.vpn.firewall": remote.vpn.firewall = args?.action === "remove" ? "missing" : "ok"; return remoteChanged();
      case "remote.pair.start":
        remote.pairing = { ...remote.demoPairing, expires: new Date(Date.now() + 120_000).toISOString(), manualExpires: new Date(Date.now() + 600_000).toISOString() };
        return remoteChanged();
      case "remote.pair.cancel": remote.pairing = null; return remoteChanged();
      case "remote.device.set": {
        const device = remote.devices.find((d: any) => d.id === args?.id);
        if (device) for (const key of ["name", "tier", "scopes", "haScripts", "pcActions", "pcControl", "discordControl", "agentApprovals", "layoutId"]) if (args[key] !== undefined) device[key] = args[key];
        // As the host: "Nur ansehen" turns every right of its own off.
        if (device?.tier === "view") Object.assign(device, { haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false });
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
      // Nothing is downloaded and no phone is asked to open a page: the demo tool is already there.
      case "remote.adb.download": case "remote.adb.cancel": return remoteNow();
      // What came of the page opened over the cable: the demo's chosen outcome (default: paired, confirm on the PC). As
      // the host does, the opening starts a pairing window, whose short code the address to type shows.
      case "remote.usb.open":
        remote.usb.opened = { serial: String(args?.serial ?? ""), ...(remote.demoOpen ?? { ok: true, state: "confirmed" }) };
        remote.pairing = { ...remote.demoPairing, expires: new Date(Date.now() + 120_000).toISOString(), manualExpires: new Date(Date.now() + 600_000).toISOString() };
        return remoteChanged();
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
      const result = answer(request.method, request.args);
      setTimeout(() => emit({ id: request.id, result }), 15);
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
    emit({ event: "spectrum", data: Array.from({ length: 24 }, (_, i) => Math.max(0, Math.min(1, (.75 - i * .022) * (.55 + .45 * Math.abs(Math.sin(t * (2.2 + i * .13) + i)))))) });
  }, 50);
  /** Switches the demo between desktop use and a running game (Gaming view, FPS). */
  w.__showcaseSetGaming = (on: boolean) => { state.gaming = on; emit({ event: "snapshot", data: snapshot() }); };
  /** Pauses or resumes the demo track. */
  w.__showcaseSetPlaying = (on: boolean) => { state.playing = on; emit({ event: "snapshot", data: snapshot() }); };
  /** Removes or restores the media session (no session: no music island). */
  w.__showcaseSetMedia = (on: boolean) => { state.media = on; emit({ event: "snapshot", data: snapshot() }); };
  /** Shows a copy without Home Assistant and Discord, or the fully connected demo again. */
  w.__showcaseSetFresh = (on: boolean) => { state.fresh = on; emit({ event: "snapshot", data: snapshot() }); };
  /** A fuller Discord call (more people than a phone card shows, one muted for the PC's user only), or the usual one. */
  w.__showcaseSetCrowd = (on: boolean) => { state.crowd = on; emit({ event: "snapshot", data: snapshot() }); };
  /** The demo kitchen timers by widget id (what timer.read answers). */
  w.__showcaseSetTimers = (timers: typeof state.timers) => { state.timers = structuredClone(timers); };
  /** Changes the demo "Handy & Tablet" status (for example the usage) and tells the page, as the host would. */
  w.__showcaseSetRemote = (patch: Record<string, unknown>) => { Object.assign(remote, patch); remoteChanged(); };
}
