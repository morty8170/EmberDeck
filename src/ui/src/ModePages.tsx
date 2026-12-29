// Fixed pages for every view except Start. They are designed for their purpose instead of being a widget grid;
// "Layout anpassen" applies to Start only. Cards are glass surfaces like the widgets on Start.
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  Activity, AppWindow, Bell, Bot, ChevronRight, CloudSun, Cpu, Gauge, Headphones, LoaderCircle, MemoryStick, MonitorUp,
  Music2, Play, Radio, Rocket, ShieldCheck, Star, Wifi,
  Thermometer, LayoutGrid, Users,
} from "lucide-react";
import { useDeckActions, useInbox, useProfile, useSnapshot, useSnapshotOf } from "./DeckContext";
import { shallowEqual } from "./snapshotStore";
import { MediaPage } from "./NowPlaying";
import { hostNow } from "./kitchenTimer";
import { clock } from "./SleepTimer";
import { GlassSurface } from "./GlassSurface";
import { WidgetBoundary } from "./ErrorBoundary";
import { RateGraph } from "./extraWidgets";
import { CalendarWidget } from "./extraWidgets";
import { GpuIcon, VramIcon } from "./DeckIcons";
import { GamesLibraryDialog, useLaunch, useLibrary } from "./GamesLibrary";
import { sortGames } from "./gameLibrary";
import { FriendRow, useFriends } from "./SteamFriends";
import { defaultSensorIds, graphicsTemperature, memoryInUse, processorTemperature, vramLoad } from "./hardware";
import { usePingDemand } from "./pingDemand";
import { useFpsPermit } from "./FpsPermit";
import { useDemand, useMinuteTick } from "./featureHooks";
import { claudeProbeStatus, codexPlan, limitsFreshness, limitWindows } from "./agentLimits";
import { openSettingsTab } from "./IntegrationGuide";
import { hostRole } from "./transport";
import {
  AgentBadge, ClockWidget, DiscordWidget, DndTile, GameCover, GuildBadge, LimitGauge, MicTile, MixerWidget,
  OledWidget, readRecent, rememberRecent, stepLabel, VolumeTile, WeatherWidget, type LibraryGame, type RecentChannel,
} from "./widgets";
import { allPages } from "./deviceLayouts";
import { mixerSelection } from "./mixer";
import type { GamingStat, Mode, Widget } from "./types";
import { locale, t } from "./i18n";
import { unitText } from "./numberFormat";
import { heroCache } from "./artworkCache";
/** Stats on the Gaming page unless chosen otherwise in the settings. */
export const defaultGamingStats: GamingStat[] = ["fps", "cpu", "gpu", "ram"];

export type PanelOpener = (panel: string) => void;

/** A card on a mode page: same glass surface and container queries as a widget on Start. */
function Card({ className = "", label, children }: { className?: string; label?: string; children: ReactNode }) {
  return <GlassSurface className={`widget mode-card ${className}`} role="region" aria-label={label}><div className="widget-body mode-card-body"><WidgetBoundary>{children}</WidgetBoundary></div></GlassSurface>;
}
const isNarrow = (limit: number, tall: boolean) => window.innerWidth <= limit && !(tall && window.innerHeight >= Math.max(900, window.innerWidth));
/** Narrow panels (800 px) leave out secondary cards instead of hiding them (hidden glass cards have no lens). `tall`: a
 * page that stacks its cards in portrait has room for them on a high screen, however narrow. */
function useNarrow(limit = 900, tall = false) {
  const [narrow, setNarrow] = useState(() => isNarrow(limit, tall));
  useEffect(() => {
    const update = () => setNarrow(isNarrow(limit, tall));
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [limit, tall]);
  return narrow;
}
const pseudoWidget = (kind: Widget["kind"], config: Widget["config"] = {}): Widget => ({ id: `page-${kind}`, kind, x: 0, y: 0, w: 2, h: 2, config });

export function ModePage({ mode, onOpen }: { mode: Mode; onOpen: PanelOpener }) {
  switch (mode) {
    case "gaming": return <GamingPage />;
    case "media": return <MediaPage onOpen={onOpen} />;
    case "discord": return <DiscordPage onOpen={onOpen} />;
    case "development": return <DevelopmentPage onOpen={onOpen} />;
    case "standby": return <StandbyPage />;
    default: return null;
  }
}

/* ===================================== Gaming ===================================== */
const ago = (seconds: number) => {
  const days = Math.floor((Date.now() / 1000 - seconds) / 86_400);
  return days <= 0 ? t("heute") : days === 1 ? t("gestern") : t("vor {days} Tagen", { days: days });
};
function useHistory(value: number | null | undefined, length = 40) {
  const history = useRef<number[]>([]);
  const [, redraw] = useState(0);
  useEffect(() => {
    if (value == null) return;
    history.current = [...history.current, value].slice(-length);
    redraw((n) => n + 1);
  }, [value, length]);
  return history.current;
}
/** Graphs on the Gaming page are drawn again only when their values changed (a running game sends a new update every
 * two seconds, often with the same frame times). */
const StableRateGraph = memo(RateGraph, (a, b) => a.values.length === b.values.length && a.values.every((v, i) => v === b.values[i]));
function Stat({ icon, label, value, unit, detail, history, tone = "" }: {
  icon: ReactNode; label: string; value: string; unit?: string; detail?: string; history?: number[]; tone?: string;
}) {
  return <Card className={`stat-card ${tone}`} label={label}>
    {history && <StableRateGraph values={history} />}
    <span className="stat-label">{icon}{label}</span>
    <strong className={`stat-value ${value === "—" ? "none" : ""}`}>{value}{unit && value !== "—" && <small data-sign={unit === "%" || undefined}>{unitText(unit)}</small>}</strong>
    <span className="stat-detail">{detail ?? " "}</span>
  </Card>;
}
function GamingPage() {
  const { run } = useDeckActions();
  const profile = useProfile();
  const fpsPermit = useFpsPermit();
  const [hero, setHero] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const running = useSnapshot((s) => s.game);
  const { games: corrected } = useLibrary(running?.id ? 1 : 0);
  const library: LibraryGame[] | null = corrected ? sortGames(corrected, "recent", profile.settings.games?.favorites ?? []) : null;
  const launch = useLaunch();
  // Friends get their own column next to the covers, only where three columns fit.
  const friends = useFriends(!useNarrow(1400));
  const last = library?.[0];
  const game = running ? { id: running.id, title: running.title } : last ? { id: last.id, title: last.title } : null;
  useEffect(() => {
    if (!game) { setHero(null); return; }
    if (heroCache.has(game.id)) { setHero(heroCache.get(game.id) ?? running?.artwork ?? null); return; }
    let live = true;
    void run("games.hero", { id: game.id }).then((result) => {
      // Only image data counts; a failed or unknown command must not become a broken background URL.
      const image = typeof result === "string" && result.startsWith("data:image/") ? result : null;
      heroCache.set(game.id, image);
      if (live) setHero(image ?? running?.artwork ?? null);
    });
    return () => { live = false; };
  }, [game?.id, run, running?.artwork]);

  const recent = (library ?? []).filter((g) => g.id !== game?.id).slice(0, 24);
  const narrow = useNarrow();
  const options = profile.settings.pages ?? {};
  const stats = (options.gamingStats ?? defaultGamingStats).slice(0, narrow ? 5 : 6);

  return <div className="mode-page gaming-page">
    <div className={`gaming-art ${hero ? "" : "empty"}`} style={hero ? { backgroundImage: `url("${hero}")` } : undefined} aria-hidden="true" />
    <div className="gaming-shade" aria-hidden="true" />
    <header className="gaming-head">
      <div className="gaming-title" title={game?.title}>
        <span className="gaming-kicker">{running ? <><span className="live-dot" aria-hidden="true" />{t("Läuft gerade")}</> : last ? t("Zuletzt gespielt{v}", { v: last.lastPlayed ? " · " + ago(last.lastPlayed) : "" }) : library ? t("Keine Spiele gefunden") : t("Spiele werden gelesen …")}</span>
        <h1>{game?.title ?? "Gaming"}</h1>
      </div>
      {!running && game && <button className="primary-button gaming-play" onClick={() => void launch(game)}><Play size={30} fill="currentColor" />{t("Spielen")}</button>}
      <button className="secondary-button gaming-library-button" onClick={() => setLibraryOpen(true)}><LayoutGrid size={20} />{t("Bibliothek")}</button>
    </header>
    {libraryOpen && <GamesLibraryDialog onClose={() => setLibraryOpen(false)} />}
    {fpsPermit.dialog}
    <GamingStats stats={stats} running={!!running} onPermit={fpsPermit.ask} />
    <section className="gaming-bottom">
      {(options.gamingQuick ?? true) && <div className="gaming-quick">
        <Card className="tile-card"><MicTile solo /></Card>
        <Card className="tile-card"><DndTile solo /></Card>
        <Card className="tile-card"><OledWidget widget={pseudoWidget("oled")} compact /></Card>
      </div>}
      {recent.length > 0 && !narrow && (options.gamingLibrary ?? true) && <Card className="gaming-library" label={t("Weitere Spiele")}>
        {/* Large covers, swiped sideways; tapping one starts the game. */}
        <div className="gaming-library-list">
          {recent.map((g) => <button key={g.id} title={g.title} aria-label={t("{title} starten", { title: g.title })} onClick={() => void launch(g)}>
            <GameCover game={g} /><span>{g.title}</span></button>)}
        </div>
      </Card>}
      {friends?.ready && friends.friends.some((f) => f.game || f.state !== "offline") && <Card className="gaming-friends" label={t("Steam-Freunde")}>
        <span className="stat-label"><Users size={18} />{t("Freunde online")}</span>
        <div className="friend-list">{friends.friends.filter((f) => f.game || f.state !== "offline").sort((a, b) => Number(!!b.game) - Number(!!a.game)).slice(0, 6)
          .map((f) => <FriendRow key={f.id} friend={f} favorite={false} />)}</div>
      </Card>}
    </section>
  </div>;
}
/** The stat cards: the only part of the Gaming page that follows the sensors (nearly every host update), so the
 * artwork, the library, the friends and the quick tiles do not render with them. */
function GamingStats({ stats, running, onPermit }: { stats: GamingStat[]; running: boolean; onPermit: () => void }) {
  const snapshot = useSnapshotOf("sensors", "network", "fps");
  const sensors = snapshot.sensors;
  const value = (id?: string) => sensors.find((s) => s.id === id)?.value ?? null;
  const [, gpuId] = defaultSensorIds(sensors);
  const gpu = sensors.find((s) => s.id === gpuId);
  const cpuLoad = value("windows/cpu/load"), gpuLoad = gpu?.value ?? null, ram = value("windows/ram/load");
  const cpuTemp = processorTemperature(sensors)?.value, gpuTemp = gpu ? graphicsTemperature(sensors, gpu.group)?.value : null;
  const ping = snapshot.network?.pingInternet ?? null;
  const fps = snapshot.fps;
  const fpsHistory = useHistory(running ? fps?.value : null);
  const cpuHistory = useHistory(cpuLoad), gpuHistory = useHistory(gpuLoad);
  const pct = (v: number | null) => v == null ? "—" : String(Math.round(v));
  usePingDemand(stats.includes("ping"));
  // Load and temperatures follow every update while the Gaming view is shown.
  useDemand("sensors");
  const frames = running ? fps?.frames ?? [] : [];
  const vram = vramLoad(sensors, gpuId);
  const degrees = (v: number | null | undefined) => v == null ? "—" : String(Math.round(v));
  const statCards: Record<GamingStat, () => ReactNode> = {
    fps: () => <Card key="fps" className="stat-card fps" label={t("Bilder pro Sekunde")}>
      {fpsHistory.length > 1 && <StableRateGraph values={fpsHistory} />}
      <span className="stat-label"><Gauge size={18} />FPS</span>
      <strong className={`stat-value ${running && fps?.value != null ? "" : "none"}`}>{running && fps?.value != null ? fps.value : "—"}</strong>
      <span className="stat-detail">{!running ? t("Startet mit dem Spiel") : fps?.low1 != null ? t("1 %: {low1} · 0,1 %: {low01}", { low1: Math.round(fps.low1), low01: Math.round(fps.low01 ?? 0) }) : fps?.status ? t(fps.status) : t("Hauptbildschirm")}</span>
      {fps?.needsPermission && <button className="secondary-button fps-permit" onClick={onPermit}><ShieldCheck size={18} />{t("FPS freischalten")}</button>}
    </Card>,
    frametime: () => <Stat key="frametime" icon={<Activity size={18} />} label="Frametime" value={running && fps?.frameTime != null ? fps.frameTime.toLocaleString(locale(), { maximumFractionDigits: 1 }) : "—"}
      unit="ms" history={frames.length > 1 ? frames : undefined} detail={running && frames.length ? `max. ${Math.max(...frames).toLocaleString(locale(), { maximumFractionDigits: 1 })} ms` : t("Zeit je Bild")} />,
    cpu: () => <Stat key="cpu" icon={<Cpu size={18} />} label="CPU" value={pct(cpuLoad)} unit="%" detail={cpuTemp != null ? `${Math.round(cpuTemp)} °C` : undefined} history={cpuHistory} />,
    gpu: () => <Stat key="gpu" icon={<GpuIcon size={18} />} label="GPU" value={pct(gpuLoad)} unit="%" detail={gpuTemp != null ? `${Math.round(gpuTemp)} °C` : undefined} history={gpuHistory} />,
    ram: () => <Stat key="ram" icon={<MemoryStick size={18} />} label="RAM" value={pct(ram)} unit="%" detail={t("Arbeitsspeicher")} />,
    ping: () => <Stat key="ping" icon={<Wifi size={18} />} label={t("Ping")} value={ping == null ? "—" : String(Math.round(ping))} unit={ping == null ? undefined : "ms"}
      tone={ping == null ? "bad" : ping > 80 ? "high" : ""} detail={snapshot.network?.lossPercent ? t("{loss} % Verlust", { loss: snapshot.network.lossPercent }) : ping == null ? t("Keine Antwort") : t("Internet")} />,
    cputemp: () => <Stat key="cputemp" icon={<Thermometer size={18} />} label={t("CPU-Temp.")} value={degrees(cpuTemp)} unit="°C" tone={(cpuTemp ?? 0) > 90 ? "bad" : (cpuTemp ?? 0) > 80 ? "high" : ""} detail={t("Prozessor")} />,
    gputemp: () => <Stat key="gputemp" icon={<Thermometer size={18} />} label={t("GPU-Temp.")} value={degrees(gpuTemp)} unit="°C" tone={(gpuTemp ?? 0) > 88 ? "bad" : (gpuTemp ?? 0) > 80 ? "high" : ""} detail={t("Grafikkarte")} />,
    vram: () => <Stat key="vram" icon={<VramIcon size={18} />} label="VRAM" value={pct(vram?.value ?? null)} unit="%" detail={(vram && memoryInUse(sensors, vram.id)?.text) ?? t("Grafikspeicher")} />,
  };
  return <section className="gaming-stats" aria-label={t("Leistung")} style={{ "--stat-count": stats.length } as CSSProperties}>
    {stats.map((stat) => statCards[stat]())}
  </section>;
}

/* Media: see NowPlaying.tsx (song in the foreground, apps and output as strips). */

/* ===================================== Discord ===================================== */
function DiscordPage({ onOpen }: { onOpen: PanelOpener }) {
  const { run } = useDeckActions();
  const profile = useProfile();
  const discord = useSnapshot((s) => s.discord);
  const inCall = !!discord?.ready && !!discord.voice?.id;
  // The host notes when the call began (DiscordConnection.NoteCall), so the time counts whatever is on screen.
  const since = inCall ? Date.parse(discord.voice!.since ?? "") : NaN;
  const [, tick] = useState(0);
  useEffect(() => { if (!inCall) return; const t = window.setInterval(() => tick((n) => n + 1), 1000); return () => window.clearInterval(t); }, [inCall]);
  const [recent, setRecent] = useState<RecentChannel[]>(readRecent);
  const favorites = profile.settings.discordFavorites ?? [];
  const quick = [...favorites, ...recent.filter((r) => !favorites.some((f) => f.id === r.id))].slice(0, 6);
  const [busy, setBusy] = useState("");
  const join = async (channel: RecentChannel) => {
    setBusy(channel.id);
    try { if (await run("discord.action", { action: "join", id: channel.id }) !== undefined) { rememberRecent(channel); setRecent(readRecent()); } }
    finally { setBusy(""); }
  };
  const members = discord?.voice?.voice_states?.length ?? 0;
  const narrow = useNarrow();
  // The programs chosen on the mixer card count here, too.
  const chosen = useMemo(() => mixerSelection(allPages(profile).flatMap((page) => page.widgets), [], null)?.config, [profile]);
  return <div className="mode-page discord-page">
    <Card className="discord-call" label={t("Sprachkanal")}>
      <DiscordWidget onOpen={() => onOpen("discord")} />
    </Card>
    <div className="discord-side">
      {!narrow && <Card className="discord-status-card" label={t("Gespräch")}>
        <span className="stat-label"><Radio size={18} />{t("Gespräch")}</span>
        <strong className={`stat-value ${inCall ? "" : "none"}`}>{Number.isNaN(since) ? "—" : clock(Math.floor((hostNow() - since) / 1000))}</strong>
        <span className="stat-detail">{inCall ? discord?.voice?.name ? t("{members} im Kanal · {name}", { members: members, name: discord.voice.name }) : t("{length} im Sprachkanal", { length: members }) : discord?.ready ? t("Nicht in einem Sprachkanal") : t("Discord nicht verbunden")}</span>
      </Card>}
      <Card className="discord-quick-card" label={t("Schnell beitreten")}>
        <span className="stat-label"><Star size={18} />{t("Schnell beitreten")}</span>
        {quick.length ? <div className="discord-quick-list">{quick.map((c) => {
          const active = c.id === discord?.voice?.id;
          return <button key={c.id} className={active ? "active" : ""} disabled={!!busy || active || !discord?.ready} onClick={() => void join(c)} aria-label={t("{name} auf {guildName} beitreten", { name: c.name, guildName: c.guildName })}>
            <GuildBadge name={c.guildName} />
            <span><strong>{c.name}</strong><small>{active ? t("Verbunden") : c.guildName}</small></span>
            {busy === c.id ? <LoaderCircle className="spin" size={18} /> : favorites.some((f) => f.id === c.id) ? <Star size={16} fill="currentColor" /> : null}
          </button>;
        })}</div> : <p className="muted discord-quick-hint">{t("Noch keine Kanäle. Über „Server & Kanäle“ einen wählen; lange drücken merkt ihn als Favorit.")}</p>}
        <div className="discord-page-actions">
          <button className="secondary-button" onClick={() => onOpen("discord")}><AppWindow size={18} />{t("Server & Kanäle")}</button>
          <button className="secondary-button" onClick={() => onOpen("discord-stream")}><MonitorUp size={18} />{t("Stream aufs Panel")}</button>
        </div>
      </Card>
      <Card className="discord-mixer" label={t("Audiomixer")}>
        <MixerWidget untitled widget={pseudoWidget("mixer", { mixerMode: chosen?.mixerMode, mixerPinned: chosen?.mixerPinned, mixerHidden: chosen?.mixerHidden })} onOpen={() => onOpen("audio")} />
      </Card>
      {!narrow && (profile.settings.pages?.discordTiles ?? true) && <div className="discord-tiles">
        <Card className="tile-card"><VolumeTile solo onOpen={() => onOpen("audio")} /></Card>
        <Card className="tile-card"><DndTile solo /></Card>
      </div>}
    </div>
  </div>;
}

/* ===================================== Development ===================================== */
function AgentCard({ provider, onOpen }: { provider: "codex" | "claude"; onOpen: PanelOpener }) {
  const { requests } = useInbox();
  const state = useSnapshot((s) => s[provider]);
  const name = provider === "codex" ? "Codex" : "Claude Code";
  const session = state.sessions.find((s) => (s.owned || provider === "claude") && ["running", "waiting", "starting"].includes(s.status))
    ?? state.sessions.find((s) => s.owned || provider === "claude");
  const pending = requests.filter((r) => !r.stale && r.agent === name).length;
  const project = session?.cwd.split(/[\\/]/).filter(Boolean).at(-1);
  const limits = limitWindows(provider, state);
  const plan = provider === "codex" ? codexPlan(state) : undefined;
  const auto = useProfile().settings.claudeLimitsAuto === true;
  const explainClaude = provider === "claude" && hostRole() === "panel" && !limits.some((row) => row.window);
  const reason = explainClaude ? claudeProbeStatus(state) : null;
  // Same rule as the KI-Center and the limit widgets: old values stay, dimmed and with their time ("Stand 14:05"); the
  // minute tick lets them turn old while the host reports nothing new.
  useMinuteTick();
  const fresh = limitsFreshness(provider, state.limitsAt);
  const old = fresh.stale && fresh.at ? t("Stand {time}", { time: fresh.at }) : undefined;
  return <Card className={`agent-card ${pending ? "attention" : ""}`} label={name}>
    <div className="agent-card-head">
      <span className="agent-card-icon">{provider === "codex" ? <Bot size={22} /> : <Rocket size={22} />}</span>
      <div><strong>{name}{plan && ` · ${plan}`}</strong><small>{t(state.status)}</small></div>
      <button className="icon-button" aria-label={t("{name} öffnen", { name: name })} onClick={() => onOpen(provider === "claude" ? "claude" : "agents")}><ChevronRight size={22} /></button>
    </div>
    <div className="agent-card-task">
      <AgentBadge session={session} />
      <h3>{session?.title || t("Bereit für die nächste Aufgabe")}</h3>
      <small>{[project, session?.step ? stepLabel(session.step) : null].filter(Boolean).join(" · ") || t("Kein Projekt aktiv")}</small>
    </div>
    {pending > 0 && <button className="primary-button" onClick={() => onOpen(provider === "claude" ? "claude" : "agents")}><ShieldCheck size={18} />{pending === 1 ? t("1 Freigabe offen") : t("{n} Freigaben offen", { n: pending })}</button>}
    <div className={`agent-card-limits${old ? " stale" : ""}`} title={old}>
      {explainClaude ? <div className="agent-limit-info" role="status">
        <span>{reason || (auto ? t("Warte auf Claude-Limits …") : t("Automatische Aktualisierung aus"))}</span>
        {!auto && !state.limitsBlocked && state.installed !== false && state.auth?.loggedIn !== false && !state.limitsProbing &&
          <button className="secondary-button" onClick={() => openSettingsTab("agents")}>{t("Limits aktivieren")}<ChevronRight size={17} /></button>}
      </div> : limits.map(({ key, ...row }) => <LimitGauge key={key} {...row} at={state.limitsAt} />)}
      {old && !explainClaude && <small className="limits-age">{old}</small>}
    </div>
  </Card>;
}
function DevelopmentPage({ onOpen }: { onOpen: PanelOpener }) {
  const snapshot = useSnapshotOf("codex", "claude");
  // While the page is shown the host keeps checking both agents (status, limits, the automatic Claude probe).
  useDemand("agents");
  const sessions = useMemo(() => [
    ...snapshot.codex.sessions.filter((s) => s.owned).map((s) => ({ ...s, agent: "Codex" as const })),
    ...snapshot.claude.sessions.map((s) => ({ ...s, agent: "Claude Code" as const })),
  ].sort((a, b) => Date.parse(b.updatedAt ?? b.startedAt ?? "0") - Date.parse(a.updatedAt ?? a.startedAt ?? "0")).slice(0, 8), [snapshot.codex.sessions, snapshot.claude.sessions]);
  return <div className="mode-page development-page">
    <AgentCard provider="codex" onOpen={onOpen} />
    <AgentCard provider="claude" onOpen={onOpen} />
    <Card className="dev-sessions" label={t("Letzte Aufgaben")}>
      <span className="stat-label"><Activity size={18} />{t("Letzte Aufgaben")}</span>
      {sessions.length ? <div className="dev-session-list">{sessions.map((s) => <button key={`${s.agent}:${s.id}`} onClick={() => onOpen(s.agent === "Codex" ? "agents" : "claude")}>
        <span className={`dev-agent ${s.agent === "Codex" ? "codex" : "claude"}`}>{s.agent === "Codex" ? "Codex" : "Claude"}</span>
        <span className="dev-session-text" title={s.title}><strong>{s.title || t("Ohne Titel")}</strong><small>{s.cwd.split(/[\\/]/).filter(Boolean).at(-1) ?? ""}</small></span>
        <AgentBadge session={s} />
      </button>)}</div> : <p className="muted">{t("Noch keine Aufgaben. Im KI-Center eine neue starten.")}</p>}
      <button className="secondary-button dev-new" onClick={() => onOpen("agents")}><Bot size={18} />{t("KI-Center öffnen")}</button>
    </Card>
  </div>;
}

/* ===================================== Standby ===================================== */
const StandbyLine = ({ icon, text }: { icon: ReactNode; text: string }) => <span className="standby-line" title={text}>{icon}<span>{text}</span></span>;
function StandbyPage() {
  const { notifications } = useInbox();
  const profile = useProfile();
  const pages = profile.settings.pages ?? {};
  // Only what the status card shows: the position of a playing track changes with nearly every update.
  const media = useSnapshot((s) => s.media && { available: s.media.available, playing: s.media.playing, title: s.media.title, artist: s.media.artist }, shallowEqual);
  const unread = notifications.filter((n) => !n.read).length;
  const discord = useSnapshot((s) => s.discord);
  const narrow = useNarrow(900, true);
  return <div className="mode-page standby-page">
    <Card className="standby-clock" label={t("Uhr")}><ClockWidget widget={pseudoWidget("clock", { showDate: true, showSeconds: pages.standbySeconds ?? false })} /></Card>
    <div className="standby-side">
      {(pages.standbyWeather ?? true) && <Card className="standby-weather" label={t("Wetter")}><WeatherWidget /></Card>}
      {!narrow && (pages.standbyCalendar ?? true) && <Card className="standby-calendar" label={t("Termine")}><CalendarWidget /></Card>}
      <div className="standby-row">
        {(pages.standbyStatus ?? true) && <Card className="standby-info" label={t("Status")}>
          <span className="stat-label"><Bell size={18} />{unread ? (unread === 1 ? t("1 neue Meldung") : t("{n} neue Meldungen", { n: unread })) : t("Keine neuen Meldungen")}</span>
          {media?.available && media.playing && <StandbyLine icon={<Music2 size={16} />} text={media.title + (media.artist ? ` · ${media.artist}` : "")} />}
          {discord?.voice?.id && <StandbyLine icon={<Headphones size={16} />} text={discord.voice.name ?? ""} />}
          {!media?.playing && !discord?.voice?.id && <StandbyLine icon={<CloudSun size={16} />} text={t("Alles ruhig")} />}
        </Card>}
        <Card className="tile-card" label={t("OLED-Schutz")}><OledWidget widget={pseudoWidget("oled")} compact /></Card>
      </div>
    </div>
  </div>;
}
