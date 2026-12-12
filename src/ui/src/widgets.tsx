import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { Dialog } from "./dialogs";
import {
  Activity,
  AudioLines,
  Bell,
  Bot,
  CalendarDays,
  ChevronRight,
  Clock3,
  CloudSun,
  ExternalLink,
  Gamepad2,
  Headphones,
  HeadphoneOff,
  LoaderCircle,
  Gauge,
  Lightbulb,
  Wifi,
  Timer,
  AppWindow,
  Monitor,
  Mic,
  MicOff,
  BellOff,
  LayoutGrid,
  Minus,
  Plus,
  Music2,
  Pause,
  PhoneOff,
  Play,
  Radio,
  Repeat2,
  RotateCcw,
  Shuffle,
  Star,
  SkipBack,
  SkipForward,
  Sun,
  Volume2,
  VolumeX,
  type LucideIcon,
  Power,
  Blocks,
  BookOpen,
  Check,
  EyeOff,
  X,
  StickyNote,
  ListChecks,
  Images,
  HardDrive,
  BatteryMedium,
  Zap,
  Newspaper,
  ChartCandlestick,
  GitBranch,
  Users,
} from "lucide-react";
import { appGroups, appKey, micMuteCalls, microphones, mixerAppNames, mixerApps, visibleMixerChannels } from "./mixer";
import { PowerWidget, TileGrid, usePowerTiles } from "./PowerWidget";
import { CustomWidgetView } from "./CustomWidget";
import { AudioProfilesSection } from "./AudioProfilesPanel";
import { useDeckActions, useInbox, useProfile, useSnapshot, useSnapshotOf } from "./DeckContext"; import { CpuIcon, DiscordLogo, GpuIcon, OledIcon, RamIcon } from "./DeckIcons";
import { AudioDevicesWidget, CalendarWidget, HomeControlsWidget, NetworkWidget, TimerWidget, WindowsWidget } from "./extraWidgets";
import { openGuidePage as openGuide } from "./GuidePage";
import { AnalogClock, msUntilNextTick } from "./AnalogClock";
import { zoneOffset } from "./featureConfig";
import { useCardSize, useDemand, useMinuteTick } from "./featureHooks";
import { sensorDisplayDue } from "./sensorDisplay";
import { forecastText, limitForecast, limitsFreshness } from "./agentLimits";
import { ChecklistWidget, NotesWidget } from "./NotesWidgets";
import { PhotoFrame } from "./PhotoFrame";
import { SleepTimerWidget } from "./SleepTimer";
import { BatteriesWidget, PowerPlanTile, PowerPlanWidget, StorageWidget } from "./SystemWidgets";
import { MarketsWidget, NewsWidget } from "./InfoWidgets";
import { GitHubWidget } from "./GitHubWidget";
import { SpotifyHeart, SpotifyLibraryButton, SpotifyNext, useSpotifyConnected } from "./Spotify";
import { spotifyExtras } from "./layoutRules";
import { FriendsWidget } from "./SteamFriends";
import { GamesLibraryDialog, useLaunch, useLibrary } from "./GamesLibrary";
import { sortGames } from "./gameLibrary";

import {processorTemperature,graphicsTemperature,defaultSensorIds,sameCardSensors,mainGpuLoad,thresholdUnit} from "./hardware";
import { forecastStart, placeTime, usableWeather, weatherCondition, weatherExpired, weatherStaleNote } from './weather';
import { fitVoiceGrid, type VoiceLayout } from "./voice";
import { DiscordVolumes } from "./DiscordVolume";
import { PlaybackTimes, usePlaybackPosition } from "./playbackTime";
export const stepLabel = (step: string | undefined) =>
  step
    ? ((
        {
          commandExecution: t("Führt Befehl aus"),
          fileChange: t("Bearbeitet Dateien"),
          mcpToolCall: t("Verwendet Werkzeug"),
          reasoning: t("Denkt nach"),
          agentMessage: t("Antwortet"),
          userMessage: t("Aufgabe übernommen"),
        } as Record<string, string>
      )[step] ?? step)
    : "";
import type {
  AudioDevice,
  AudioSession,
  ControlTile,
  AgentSession,
  DiscordVoiceMember,
  Media,
  RateWindow,
  Sensor,
  Weather,
  Widget,
  WidgetKind,
} from "./types";
import { defaultControlTiles } from "./types";
import { locale, t } from "./i18n";
import { num } from "./numberFormat";
import { coverCache } from "./artworkCache";
import { FitLabel } from "./FitLabel";
import { gpuSensorLabels, hardwareLabels } from "./hardwareNames";

const icons: Record<WidgetKind, ComponentType<{ size?: number; strokeWidth?: number }>> = {
  game: Gamepad2,
  clock: Clock3,
  weather: CloudSun,
  sensors: Activity,
  media: Music2,
  mixer: AudioLines,
  controls: Sun,
  agents: Bot,
  shortcuts: Gamepad2,
  oled: OledIcon,
  discord: DiscordLogo,
  notifications: Bell,
  limits: Gauge,
  audiodevices: Headphones,
  homecontrols: Lightbulb,
  network: Wifi,
  timer: Timer,
  calendar: CalendarDays,
  windows: AppWindow,
  volume: Volume2,
  micmute: Mic,
  dnd: BellOff,
  power: Power,
  custom: Blocks,
  notes: StickyNote,
  checklist: ListChecks,
  photos: Images,
  storage: HardDrive,
  batteries: BatteryMedium,
  powerplan: Zap,
  news: Newspaper,
  markets: ChartCandlestick,
  github: GitBranch,
  friends: Users,
};
export function WidgetIcon({ kind }: { kind: WidgetKind }) {
  const Icon = icons[kind];
  return <Icon size={17} strokeWidth={1.7} />;
}
export function Empty({
  icon: Icon = Radio,
  title,
  detail,
  action,
  actionLabel,
  actionIcon: ActionIcon = BookOpen,
}: {
  icon?: LucideIcon;
  title: string;
  detail?: string;
  action?: () => void;
  actionLabel?: string;
  actionIcon?: LucideIcon;
}) {
  return (
    <div className="empty-state">
      <Icon size={30} strokeWidth={1.4} />
      <strong>{title}</strong>
      {detail && <span>{detail}</span>}
      {action && (
        <button className="primary-button setup-cta" onClick={action}>
          <ActionIcon size={18} />{actionLabel ?? t("Anleitung und Einrichtung")}
        </button>
      )}
    </div>
  );
}
const SLIDER_HOLD_MS = 1500;
export function Slider({
  label,
  value,
  onCommit,
  disabled = false,
  stepButtons = false,
  volume = false,
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
  disabled?: boolean;
  stepButtons?: boolean;
  volume?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const dragging = useRef(false);
  const changed = useRef(false);
  // After a change the thumb stays where it was let go until Windows or the player confirms (at most 1.5 s), instead of
  // jumping back to the old value for a moment.
  const latest = useRef(value);
  latest.current = value;
  const holdUntil = useRef(0);
  const holdTimer = useRef(0);
  useEffect(() => {
    if (!dragging.current && Date.now() >= holdUntil.current) setDraft(value);
  }, [value]);
  useEffect(() => () => window.clearTimeout(holdTimer.current), []);
  const send = (next: number) => {
    onCommit(next);
    holdUntil.current = Date.now() + SLIDER_HOLD_MS;
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => { if (!dragging.current) setDraft(latest.current); }, SLIDER_HOLD_MS);
  };
  const commit = () => {
    dragging.current = false;
    if (changed.current) {
      changed.current = false;
      send(draft);
    }
  };
  const step = (amount: number) => {const next=Math.max(0,Math.min(1,Math.round((draft+amount)*100)/100));setDraft(next);send(next);};
  return (
    <div className={`slider-control ${stepButtons?"with-steps":""} ${volume ? "volume-bar" : ""}`}>
    {stepButtons&&<button className="slider-step" disabled={disabled||draft<=0} aria-label={t("{label} verringern", { label })} onClick={()=>step(-.01)}><Minus size={24}/></button>}
    <input
      className="touch-slider"
      type="range"
      aria-label={label}
      min="0"
      max="100"
      step="1"
      value={Math.round(draft * 100)}
      style={{ "--slider-fill": `${Math.round(draft * 100)}%` } as CSSProperties}
      disabled={disabled}
      onPointerDown={() => {
        dragging.current = true;
      }}
      onChange={(event) => {
        changed.current = true;
        setDraft(Number(event.target.value) / 100);
      }}
      onPointerUp={commit}
      onPointerCancel={() => {
        dragging.current = false;
        changed.current = false;
        setDraft(value);
      }}
      onKeyUp={commit}
      onBlur={commit}
    />
    {stepButtons&&<button className="slider-step" disabled={disabled||draft>=1} aria-label={t("{label} erhöhen", { label: label })} onClick={()=>step(.01)}><Plus size={24}/></button>}
    {volume && <output aria-hidden="true">{Math.round(draft*100)}%</output>}
    </div>
  );
}
export type LibraryGame = { id: string; title: string; source: string; lastPlayed?: number | null };
const playedAgo = (seconds: number) => {
  const days = Math.floor((Date.now() / 1000 - seconds) / 86_400);
  return days <= 0 ? t("Heute gespielt") : days === 1 ? t("Gestern gespielt") : days < 30 ? t("Vor {days} Tagen", { days: days }) : new Date(seconds * 1000).toLocaleDateString(locale(), { month: "short", year: "numeric" });
};
// Covers are loaded lazily per game and kept for the session (see artworkCache.ts; the backend caches them on disk).
// The widget and the library dialog share one request per game; without a cover the tile shows the initials.
export function GameCover({ game }: { game: LibraryGame }) {
  const { run } = useDeckActions();
  const [src, setSrc] = useState(coverCache.get(game.id));
  const generation = coverCache.generation;
  useEffect(() => {
    if (coverCache.has(game.id)) { setSrc(coverCache.get(game.id)); return; }
    let live = true;
    void coverCache.load(game.id, () => run<string | null>("games.cover", { id: game.id }, { quiet: true })).then((value) => {
      if (live) setSrc(value);
    });
    return () => { live = false; };
  }, [game.id, run, generation]);
  // A program icon instead of a cover (PNG, as address or data URI) is shown smaller.
  const icon = !!src && /^data:image\/png|\.png(\?|$)/.test(src);
  return <span className={`game-cover ${icon ? "is-icon" : ""} ${src === undefined ? "loading" : ""}`}>
    {src ? <img src={src} alt="" draggable={false} /> : <span className="game-initials">{game.title.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>}
  </span>;
}
export function GameLibrary() {
  const profile = useProfile();
  const [stamp, setStamp] = useState(0);
  const { games: all } = useLibrary(stamp);
  const launchGame = useLaunch();
  const [starting, setStarting] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => { const timer = setInterval(() => setStamp((n) => n + 1), 120_000); return () => clearInterval(timer); }, []);
  const favorites = profile.settings.games?.favorites ?? [];
  const games = all ? sortGames(all, "recent", favorites) : null;
  const launch = async (game: LibraryGame) => {
    setStarting(game.id);
    await launchGame(game);
    window.setTimeout(() => setStarting((current) => (current === game.id ? "" : current)), 5000);
  };
  const dialog = open && <GamesLibraryDialog onClose={() => setOpen(false)} />;
  if (games === null) return <Empty icon={LoaderCircle} title={t("Spiele werden gesucht …")} />;
  if (!games.length) return <><Empty icon={Gamepad2} title={t("Keine Spiele gefunden")} detail={t("Steam, Epic, GOG, EA app, Ubisoft Connect, Battle.net, Rockstar und von Windows erkannte Spiele werden automatisch gelesen.")} />
    <button className="text-button library-open-empty" onClick={() => setOpen(true)}><Plus size={15} />{t("Spiel selbst hinzufügen")}</button>{dialog}</>;
  return <div className="game-library">
    <div className="game-library-head"><span>{t("Deine Spiele")}</span><small>{games.length}</small>
      <button className="text-button game-library-all" onClick={() => setOpen(true)}><LayoutGrid size={15} />{t("Bibliothek")}</button></div>
    <div className="game-grid">
      {games.map((game) => <button key={game.id} className={`game-tile ${starting === game.id ? "starting" : ""} ${favorites.includes(game.id) ? "favorite" : ""}`} onClick={() => void launch(game)} aria-label={t("{title} starten", { title: game.title })}>
        <GameCover game={game} />
        <span className="game-tile-title">{favorites.includes(game.id) && <Star size={12} fill="currentColor" />}{game.title}</span>
        <small>{starting === game.id ? t("Startet …") : game.lastPlayed ? playedAgo(game.lastPlayed) : game.source}</small>
      </button>)}
    </div>
    {dialog}
  </div>;
}
function GameWidget() {
  const snapshot = useSnapshotOf("game");
  const game = snapshot.game;
  if (!game) return <GameLibrary />;
  return <div className="game-card">
    {game?.artwork && <img className="game-art" src={game.artwork} alt={game.title}/>}
    <div className="game-caption"><span><Gamepad2 size={19}/>{game ? t("Du spielst") : "Gaming"}</span>
      <h2>{game?.title || t("Bereit für dein Spiel")}</h2><p>{game ? game.source : t("Spiele aus Steam und Epic werden automatisch erkannt.")}</p></div>
  </div>;
}
export function ClockWidget({ widget }: { widget: Widget }) {
  if (widget.config.clockStyle === "analog") return <AnalogClock widget={widget} />;
  return <DigitalClock widget={widget} />;
}
function DigitalClock({ widget }: { widget: Widget }) {
  const seconds = widget.config.showSeconds ?? false;
  const hour12 = useProfile().settings.clock24 === false;
  const zone = widget.config.timeZone;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // Wakes at the next second only while seconds are shown, otherwise at the next minute (like the analog face).
    const step = seconds ? 1000 : 60_000;
    let timer = 0;
    const plan = () => { timer = window.setTimeout(() => { setNow(new Date()); plan(); }, msUntilNextTick(Date.now(), step)); };
    plan();
    return () => window.clearTimeout(timer);
  }, [seconds]);
  const label = widget.config.zoneLabel || (zone ? zone.split("/").at(-1)!.replace(/_/g, " ") : "");
  const offset = zoneOffset(zone, now);
  return (
    <div className="clock-content">
      {label && <span className="clock-zone">{label}{offset && <small>{offset}</small>}</span>}
      <div className="clock-digits">
        {now.toLocaleTimeString(hour12 ? "en-US" : locale(), {
          hour: hour12 ? "numeric" : "2-digit",
          minute: "2-digit",
          hour12,
          timeZone: zone,
          ...(seconds ? { second: "2-digit" } : {}),
        })}
      </div>
      {(widget.config.showDate ?? true) && <p>
        <CalendarDays size={25} strokeWidth={1.7} />
        {now.toLocaleDateString(locale(), {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: zone,
        })}
      </p>}

    </div>
  );
}
export function weatherLabel(code: number) {
  return t(weatherCondition(code).label);
}
export function WeatherWidget() {
  const { run } = useDeckActions();
  const profile = useProfile();
  const [weather, setWeather] = useState<Weather>();
  const [error, setError] = useState(false);
  // Time of the last answer (or failure): every refresh renders again, so kept weather is replaced once too old.
  const [checked, setChecked] = useState(0);
  const config = profile.settings.weather;
  useEffect(() => {
    if (!config.enabled) {
      setWeather(undefined);
      return;
    }
    let live = true;
    // A failed refresh keeps the last weather of this place and says how old it is (the host also delivers its last
    // weather marked stale); only without any weather, or after three hours, the widget shows the error. Quiet: the
    // card shows the failure itself, a message every quarter of an hour would only cover the dashboard.
    const load = async () => {
      const result = await run<Weather>("weather.read", config, { quiet: true });
      if (live) {
        const usable = usableWeather(result);
        if (usable) setWeather(result);
        setError(!usable);
        setChecked(Date.now());
      }
    };
    setWeather(undefined);
    void load();
    const timer = setInterval(() => void load(), 900_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [config.enabled, config.latitude, config.longitude, config.unit, run]);
  if (!config.enabled)
    return (
      <Empty
        icon={CloudSun}
        title={t("Dein Wetter, dein Standort")}
        detail={t("Standort in den Einstellungen wählen.")}
      />
    );
  const source = t("Wetterdaten: Open-Meteo · CC BY 4.0");
  // Only kept weather (a failed refresh) runs out; an answer that came through is current by definition.
  const expired = !!weather && (error || !!weather.stale) && weatherExpired(weather.updatedAt, checked || Date.now());
  if (!weather || expired)
    return (
      <Empty
        icon={error || expired ? CloudSun : LoaderCircle}
        title={error || expired ? t("Wetter nicht erreichbar") : t("Wetter wird geladen …")}
        detail={expired ? `${weatherStaleNote(weather!.updatedAt, true)} · Open-Meteo` : "Open-Meteo"}
      />
    );
  const data = weather.data;
  const start = forecastStart(data.hourly.time, placeTime(data, checked || Date.now()));
  const staleNote = weatherStaleNote(weather.updatedAt, error || !!weather.stale);
  const condition = weatherCondition(data.current.weather_code, data.current.is_day !== 0);
  const ConditionIcon = condition.icon;
  // The source stays named on every card size: as tooltip and for screen readers (small cards hide the line).
  return (
    <div className="weather-content" title={source}>
      <div className="weather-now">
        <ConditionIcon size={44} strokeWidth={1.2} aria-hidden="true" />
        <div>
          <strong>{Math.round(data.current.temperature_2m)}°</strong>
          <span>
            {t(config.name)} · {t(condition.label)}
          </span>
        </div>
      </div>
      <div className="forecast">
        {data.hourly.time.slice(start, start + 4).map((time, i) => (
          <div key={time}>
            <span>{time.slice(11, 16)}</span>
            <strong>
              {Math.round(data.hourly.temperature_2m[start + i])}°
            </strong>
          </div>
        ))}
      </div>
      <div className="daily-forecast">
        {data.daily.time.slice(0, 3).map((time, i) => (
          <span key={time}>
            {new Date(time + "T12:00:00").toLocaleDateString(locale(), {
              weekday: "short",
            })}{" "}
            {Math.round(data.daily.temperature_2m_min[i])}° /{" "}
            {Math.round(data.daily.temperature_2m_max[i])}°
          </span>
        ))}
      </div>
      {staleNote && <small className="weather-stale" role="status" title={weather.stale ? t(weather.stale) : undefined}>{staleNote}</small>}
      <small className="attribution" aria-hidden="true">{t("Open-Meteo · CC BY 4.0")}</small>
      <p className="sr-only">{source}</p>
    </div>
  );
}
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <div className="sparkline-placeholder" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(1, max - min);
  const points = values
    .map(
      (value, i) =>
        `${(i / (values.length - 1)) * 100},${27 - ((value - min) / range) * 24}`,
    )
    .join(" ");
  return (
    <svg
      className="sparkline"
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      aria-label={t("Sensorverlauf")}
    >
      <polygon points={`0,30 ${points} 100,30`} fill="currentColor" opacity="0.16" />
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
function SensorWidget({ widget, onOpen }: { widget: Widget; onOpen?: () => void }) {
  // Numbers and bars render again only when one of their own values changed (a 2-second update usually changes a few
  // sensors, not those of every card); the graph adds a point on every update, so it follows each one.
  const graph = widget.config.display === "graph";
  // While the card is shown the host measures with every update (otherwise only every 15 s for the warnings).
  useDemand("sensors");
  const snapshot = useSnapshot((s) => ({ sensors: s.sensors, hardwareNames: s.hardwareNames }),
    graph ? (a, b) => a.sensors === b.sensors && a.hardwareNames === b.hardwareNames : sameCardSensors(widget.config.sensorIds));
  // The host marks shown values older than 10 s (a sensor read that hangs or fails): then they are greyed and dated.
  const staleSince = useSnapshot((s) => s.sensorsStale ? s.sensorsAt ?? 0 : null);
  // Why the sensors fail (the host's reason, e.g. "Die Sensoren antworten nicht."), shown in the card itself.
  const sensorError = useSnapshot((s) => s.sensorError);
  const [sensors, setSensors] = useState<Sensor[]>([]);
  const last = useRef(0);
  const samples = useRef<Record<string, number[]>>({});
  useEffect(() => {
    if (!sensorDisplayDue(Date.now() - last.current, widget.config.pollSeconds))
      return;
    last.current = Date.now();
    const preferred = widget.config.sensorIds;
    const defaults = defaultSensorIds(snapshot.sensors);
    const selected = (preferred?.length ? preferred : defaults).map(
      (id) =>
        snapshot.sensors.find((s) => s.id === id) ?? {
          id,
          name: id === "unavailable/gpu/load" ? "GPU" : id,
          group: "",
          kind: "",
          unit: "",
          value: null,
        },
    );
    setSensors(selected);
    for (const sensor of selected)
      if (sensor.value !== null) {
        samples.current[sensor.id] = [
          ...(samples.current[sensor.id] ?? []),
          sensor.value,
        ].slice(-60);

      }
  }, [snapshot.sensors, widget.config]);
  if (!sensors.length)
    return (
      <Empty
        icon={Activity}
        title={t("Sensoren werden erkannt …")}
        detail={t("Keine simulierten Messwerte.")}
      />
    );
  return (
    <div
      className={`sensor-list ${widget.config.display === "graph" ? "graphs" : ""} ${!widget.config.sensorIds?.length ? "default-sensors" : ""} ${staleSince !== null ? "stale" : ""}`}
    >
      {/* The sensors' failure first (it replaces "Live"), so a long list that scrolls does not hide it. */}
      {sensorError && (onOpen
        ? <button className="sensor-issue sensor-error" onClick={onOpen}>{t(sensorError)} · {t("Details")}</button>
        : <small className="sensor-source sensor-error" role="status">{t(sensorError)}</small>)}
      {sensors.map((sensor) => {
        // Model name, symbol and temperature only for the main load rows; another GPU sensor is named by itself.
        const category = sensor.id === "windows/cpu/load" ? "CPU" : sensor.id === "windows/ram/load" ? "RAM" : mainGpuLoad(sensor) ? "GPU" : null;
        const gpuSensor = !category && sensor.id.startsWith("/gpu-");
        const Icon = category === "CPU" ? CpuIcon : category === "RAM" ? RamIcon : category === "GPU" ? GpuIcon : Activity;
        const temperature = category === "CPU" ? processorTemperature(snapshot.sensors) : category === "GPU" ? graphicsTemperature(snapshot.sensors,sensor.group) : undefined;
        const ramUsed = snapshot.sensors.find(s => s.id === "windows/ram/used")?.value;
        const ramTotal = snapshot.sensors.find(s => s.id === "windows/ram/total")?.value;
        return (
        <div className="sensor-row" key={sensor.id}>
          {category && <Icon className="sensor-symbol" size={36} strokeWidth={1.5} aria-hidden="true" />}
          <div className="sensor-caption">
            {category
              ? <FitLabel options={hardwareLabels(category, sensor, snapshot, widget.config.hardwareNames ?? true)} title={`${category} · ${sensor.group} · ${t(sensor.name)}`} />
              : gpuSensor ? <FitLabel options={gpuSensorLabels(sensor)} title={`${sensor.group} · ${t(sensor.name)}`} />
              : <span title={`${sensor.group} · ${t(sensor.name)}`}>{t(sensor.name)}</span>}
            <strong
              className={
                sensor.value === null ? "unavailable" :
                sensor.value !== null &&
                widget.config.warning !== undefined &&
                thresholdUnit(sensor.unit) &&
                sensor.value >= widget.config.warning
                  ? "warning"
                  : ""
              }
            >
              {sensor.value === null
                ? "—"
                : sensor.value.toLocaleString(locale(), {
                    maximumFractionDigits: sensor.unit === "%" ? 0 : 1,
                  })}
              <small>
                {sensor.value === null ? t("Nicht verfügbar") : sensor.unit}
              </small>
            </strong>
          </div>
          {category === "CPU" && temperature?.value == null && <button className="sensor-issue" onClick={onOpen}>{t("Temperatur fehlt · Details")}</button>}
          {temperature?.value != null && <span className="sensor-detail">{temperature.value.toLocaleString(locale(), {maximumFractionDigits: 0})} °C{/hot.?spot/i.test(temperature.name)?" · Hotspot":""}</span>}
          {category === "RAM" && ramUsed != null && ramTotal != null && <span className="sensor-detail ram" title={`${num(ramUsed, 1)} / ${Math.round(ramTotal)} ${t("GB")}`}>{num(ramUsed, 1)}<span className="ram-total"> / {Math.round(ramTotal)}</span> {t("GB")}</span>}
          {widget.config.display === "graph" ? (
            <Sparkline values={samples.current[sensor.id] ?? []} />
          ) : widget.config.display !== "numbers" && sensor.unit === "%" ? (
            <div className="meter">
              <span
                style={{
                  width: `${Math.max(0, Math.min(100, sensor.value ?? 0))}%`,
                }}
              />
            </div>
          ) : null}
        </div>
      ); })}
      {!sensorError && <small className="sensor-source">
        {staleSince !== null
          ? staleSince ? t("Veraltet · Stand {time}", { time: new Date(staleSince).toLocaleTimeString(locale()) }) : t("Veraltet")
          : t("Live · Windows / LibreHardwareMonitor")}</small>}
    </div>
  );
}
/** Timeline of the large media card. The position ticks only here (small cards have no timeline), once per second. */
function MediaTimeline({ media, onSeek }: { media: Media; onSeek: (position: number) => void }) {
  const position = usePlaybackPosition(media);
  const duration = media.duration ?? 0;
  return <div className="media-timeline"><Slider label={t("Wiedergabeposition")}
    value={duration ? position / duration : 0} disabled={!media.controls?.seek}
    onCommit={(value) => onSeek(value * duration)} />
    <div><PlaybackTimes position={position} duration={duration} /></div></div>;
}
/** The media widget on a page: the large player (timeline, shuffle, repeat, album) on tall cards. Measured on the card,
 * so the picture while resizing in edit mode is the one after release. A hidden probe finds the card. */
function MediaCard({ widget }: { widget: Widget }) {
  const probe = useRef<HTMLSpanElement>(null);
  const card = useCardSize(probe);
  return <><span ref={probe} hidden />{card.height > 0 && <MediaWidget expanded={card.height >= 460} widget={widget} size={card} />}</>;
}
/** Paused media keeps its controls this long before an idle media card turns to the weather. */
const MEDIA_IDLE_MS = 120_000;
export function MediaWidget({ expanded = false, widget, size }: { expanded?: boolean; widget?: Widget; size?: { width: number; height: number } } = {}) {
  const { run, update } = useDeckActions();
  const profile = useProfile();
  const { media: raw, mediaError } = useSnapshotOf("media", "mediaError");
  const spotifyConnected = useSpotifyConnected();
  // Optimistic play/pause: show the new state immediately; the player's confirmation replaces it.
  const [pending, setPending] = useState<{ playing: boolean; until: number } | null>(null);
  useEffect(() => { setPending(null); }, [raw?.playing, raw?.title]);
  const media = raw && pending && Date.now() < pending.until ? { ...raw, playing: pending.playing } : raw;
  // Two-sided card: while nothing plays it shows the weather (if a location is set), while audio plays the
  // controls. Paused media stays for two minutes; the corner button flips by hand until playback changes.
  const playing = !!media?.available && !!media.playing;
  const [lastPlayed, setLastPlayed] = useState(0);
  const [, setTick] = useState(0);
  const [side, setSide] = useState<"auto" | "media" | "weather">("auto");
  useEffect(() => { if (playing) setLastPlayed(Date.now()); setSide("auto"); }, [playing, media?.title]);
  const recentlyPlayed = Date.now() - lastPlayed < MEDIA_IDLE_MS;
  useEffect(() => {
    if (playing || !recentlyPlayed) return;
    const timer = window.setTimeout(() => setTick((n) => n + 1), MEDIA_IDLE_MS - (Date.now() - lastPlayed) + 50);
    return () => window.clearTimeout(timer);
  }, [playing, recentlyPlayed, lastPlayed]);
  // The weather side is off until it is switched on (widget settings, or the hint on the idle card).
  const weatherSide = !!widget && (widget.config.idleWeather ?? false) && profile.settings.weather.enabled;
  const autoWeather = !playing && !(media?.available && recentlyPlayed);
  if (weatherSide && (side === "weather" || (side === "auto" && autoWeather)))
    return <div className="media-weather">
      <WeatherWidget />
      {media?.available && <button className="icon-button media-flip" aria-label={t("Mediensteuerung zeigen")} onClick={() => setSide("media")}><Music2 size={20} /></button>}
    </div>;
  if (!media?.available) return <div className="media-rest"><div className="media-rest-art"><Music2 size={54}/></div>
    <strong>{t("Keine Wiedergabe")}</strong>{mediaError ? <span>{t(mediaError)}</span>
      : widget && !widget.config.idleWeather && <>
        <span>{t("Diese Karte kann das Wetter zeigen, solange keine Musik läuft.")}</span>
        <button className="secondary-button media-weather-on" onClick={() => {
          if (!profile.settings.weather.enabled) { window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail: "weather" })); return; }
          update((p) => { for (const pages of Object.values(p.layouts)) for (const page of pages) for (const w of page.widgets) if (w.id === widget.id) w.config.idleWeather = true; });
        }}><CloudSun size={18} />{profile.settings.weather.enabled ? t("Wetter zeigen, solange nichts läuft") : t("Wetterstandort wählen")}</button>
      </>}</div>;
  const control = (action: string) => {
    if (action === "toggle") setPending({ playing: !media.playing, until: Date.now() + 3000 });
    void run("media.control", {action});
  };
  const spotify = /spotify/i.test(media.source ?? "");
  const extras = spotifyExtras(size, expanded);
  return <div className={expanded ? "media-player media-player-large" : "media-player media-player-small"}>
    <div className="media-record">
      <div className="media-art">{media.cover ? <img src={media.cover} alt={t("Albumcover")}/> : <Music2 size={52}/>}</div>
      <div className="media-title"><strong title={media.title}>{media.title || t("Unbekannter Titel")}</strong>
        <span>{media.artist || media.source}</span>{expanded && <small>{media.album}</small>}</div>
    </div>
    {expanded && <MediaTimeline media={raw!} onSeek={(position) => void run("media.control", { action: "seek", position })} />}
    <div className="media-buttons">
      {expanded && <button className="icon-button media-shuffle" disabled={!media.controls?.shuffle} aria-label={t("Shuffle umschalten")}
        aria-pressed={media.shuffle ?? false} onClick={() => control("shuffle")}><Shuffle size={21}/></button>}
      <button className="icon-button media-prev" disabled={!media.controls?.previous} aria-label={t("Vorheriger Titel")} onClick={() => control("previous")}><SkipBack size={24}/></button>
      <button className="play-button" disabled={!media.controls?.play} aria-label={media.playing ? t("Pause") : t("Wiedergabe")} onClick={() => control("toggle")}>
        {media.playing ? <Pause size={27}/> : <Play size={27}/>}</button>
      <button className="icon-button" disabled={!media.controls?.next} aria-label={t("Nächster Titel")} onClick={() => control("next")}><SkipForward size={24}/></button>
      {expanded && <button className="icon-button media-repeat" disabled={!media.controls?.repeat} aria-label={t("Wiederholung umschalten")}
        aria-pressed={!!media.repeat && media.repeat !== "None"} onClick={() => control("repeat")}><Repeat2 size={21}/></button>}
      {spotify && extras.heart && <SpotifyHeart title={media.title} size={20} className="media-heart" />}
      {spotify && spotifyConnected && extras.library && <SpotifyLibraryButton className="media-library" />}
    </div>
    {spotify && spotifyConnected && extras.next && <SpotifyNext title={media.title} />}
  </div>;
}
export const formatTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
/** Output or input devices as large buttons; tapping one makes it the Windows default (all roles). */
export function AudioDevices({ flow, label }: { flow: "Render" | "Capture"; label?: string }) {
  const { run } = useDeckActions();
  const audio = useSnapshot((s) => s.audio);
  const [pending, setPending] = useState("");
  const devices = audio?.devices.filter((d) => d.flow === flow) ?? [];
  if (!devices.length) return <p className="muted">{flow === "Render" ? t("Kein Ausgabegerät gefunden.") : t("Kein Mikrofon gefunden.")}</p>;
  return <div className="audio-devices" role="radiogroup" aria-label={label ?? (flow === "Render" ? t("Ausgabegerät") : t("Mikrofon"))}>
    {devices.map((device) => {
      const active = device.active || pending === device.id;
      return <button key={device.id} role="radio" aria-checked={active} className={active ? "active" : ""} disabled={!!pending}
        onClick={async () => { if (device.active) return; setPending(device.id); try { await run("audio.default", { deviceId: device.id }); } finally { setPending(""); } }}>
        {flow === "Render" ? (/(head|kopf|ear)/i.test(device.name) ? <Headphones size={22} /> : <Volume2 size={22} />) : <Mic size={22} />}
        <span>{device.name.replace(/\s*\([^)]*\)\s*$/, "") || device.name}<small>{device.name.match(/\(([^)]*)\)\s*$/)?.[1] ?? (active ? t("Aktiv") : "")}</small></span>
        {active && <span className="status-dot" aria-hidden="true" />}
      </button>;
    })}
  </div>;
}
/** Vertical touch fader: drag anywhere on the track; arrow keys, Page Up/Down and Home/End work too.
 *  While dragging, the volume is sent at most every 140 ms so the change is audible right away. */
function Fader({ label, value, onCommit, disabled = false }: { label: string; value: number; onCommit: (value: number) => void; disabled?: boolean }) {
  const [draft, setDraft] = useState(value);
  const latest = useRef(draft);
  latest.current = draft;
  const dragging = useRef(false);
  const sent = useRef(0);
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!dragging.current) setDraft(value); }, [value]);
  const clamp = (v: number) => Math.min(1, Math.max(0, Math.round(v * 100) / 100));
  const at = (y: number) => { const r = track.current!.getBoundingClientRect(); return clamp((r.bottom - y) / r.height); };
  const send = (v: number, force = false) => { const now = performance.now(); if (force || now - sent.current > 140) { sent.current = now; onCommit(v); } };
  const set = (v: number) => { const next = clamp(v); setDraft(next); onCommit(next); };
  // Mouse wheel: 2 % per notch. A native listener, because React's wheel handler is passive and the page must not
  // scroll or swipe while the volume changes.
  const hit = useRef<HTMLDivElement>(null);
  const wheelState = useRef({ draft, disabled, onCommit });
  wheelState.current = { draft, disabled, onCommit };
  useEffect(() => {
    const el = hit.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      const state = wheelState.current;
      if (state.disabled || e.deltaY === 0) return;
      e.preventDefault();
      const next = clamp(state.draft + (e.deltaY < 0 ? .02 : -.02));
      setDraft(next); state.onCommit(next);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  const pct = Math.round(draft * 100);
  return (
    <div className={`fader${disabled ? " disabled" : ""}`}>
      <output aria-hidden="true">{pct}<small>%</small></output>
      <div className="fader-hit" ref={hit} role="slider" tabIndex={disabled ? -1 : 0} aria-label={label} aria-orientation="vertical"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${pct} %`} aria-disabled={disabled || undefined}
        onPointerDown={(e) => { if (disabled || e.button > 0) return; e.currentTarget.setPointerCapture(e.pointerId); dragging.current = true; const v = at(e.clientY); setDraft(v); send(v, true); }}
        onPointerMove={(e) => { if (!dragging.current) return; const v = at(e.clientY); setDraft(v); send(v); }}
        onPointerUp={() => { if (!dragging.current) return; dragging.current = false; send(latest.current, true); }}
        onPointerCancel={() => { dragging.current = false; setDraft(value); }}
        onKeyDown={(e) => {
          if (disabled) return;
          const step = ({ ArrowUp: .01, ArrowRight: .01, ArrowDown: -.01, ArrowLeft: -.01, PageUp: .1, PageDown: -.1 } as Record<string, number>)[e.key];
          if (step !== undefined) { e.preventDefault(); set(draft + step); }
          else if (e.key === "Home") { e.preventDefault(); set(0); }
          else if (e.key === "End") { e.preventDefault(); set(1); }
        }}>
        <div className="fader-track" ref={track}>
          <div className="fader-fill" style={{ height: `${pct}%` }} />
          <div className="fader-knob" style={{ bottom: `clamp(10px, ${pct}%, calc(100% - 10px))` }} />
        </div>
      </div>
    </div>
  );
}
type MixChannel = { key: string; name: string; detail?: string; label: string; volume: number; mute: boolean; deviceId: string; sessionIds?: string[]; kind: "output" | "app" | "input" };
const deviceShort = (name: string) => name.match(/\(([^)]*)\)\s*$/)?.[1] ?? name;
function MixStrip({ channel }: { channel: MixChannel }) {
  const { run } = useDeckActions();
  // An app with several audio sessions (Discord has two) is one channel; changes go to every session.
  const set = (change: { volume?: number; mute?: boolean }) => {
    if (!channel.sessionIds) void run("audio.set", { deviceId: channel.deviceId, ...change });
    else for (const sessionId of channel.sessionIds) void run("audio.set", { deviceId: channel.deviceId, sessionId, ...change });
  };
  const Icon = channel.kind === "input" ? (channel.mute ? MicOff : Mic) : channel.mute ? VolumeX : Volume2;
  return (
    <div className={`mix-strip kind-${channel.kind}${channel.mute ? " muted" : ""}`}>
      <Fader label={channel.label} value={channel.volume} onCommit={(volume) => set({ volume })} />
      <button className="icon-button mix-mute" aria-pressed={channel.mute}
        aria-label={channel.mute ? t("{name}: Stummschaltung aufheben", { name: t(channel.name) }) : t("{name} stummschalten", { name: t(channel.name) })}
        onClick={() => set({ mute: !channel.mute })}><Icon size={22} /></button>
      <span className="mix-name"><span className={`mix-title${channel.detail ? "" : " long"}`}>{t(channel.name)}</span>{channel.detail && <small>{channel.detail}</small>}</span>
    </div>
  );
}
/** One channel per app name and output: Windows lists some apps (Discord, browsers) with several sessions. An app that
 *  plays on another output than the default one names that device below its name. */
function appChannels(sessions: AudioSession[], outputId: string, devices: AudioDevice[]): MixChannel[] {
  return appGroups(sessions).map((group) => {
    const deviceId = group[0].deviceId || outputId;
    const elsewhere = deviceId !== outputId ? devices.find((d) => d.id === deviceId) : undefined;
    return {
      key: group.map((s) => s.id).join("|"), name: t(group[0].name), label: t("{name} Lautstärke", { name: t(group[0].name) }),
      detail: elsewhere ? deviceShort(elsewhere.name) : undefined,
      volume: Math.max(...group.map((s) => s.volume)), mute: group.every((s) => s.mute),
      deviceId, sessionIds: group.map((s) => s.id), kind: "app" as const,
    };
  });
}
/** Mixer as a desk: one vertical fader per channel (output, apps, microphone). In the pop-up it scrolls sideways; as
 *  a widget it shows only the strips that fit completely, the rest behind "+N" (opens the pop-up), and only the apps
 *  people adjust (mixer.ts), chosen with the gear on the widget. */
export function MixerWidget({
  discordOnly = false,
  devices = false,
  widget,
  onOpen,
  selection,
}: {
  discordOnly?: boolean;
  /** Device switcher (only in the Mixer pop-up; the widget stays focused on volumes). */
  devices?: boolean;
  /** Set for the dashboard widget: its app choice and fitting the card. */
  widget?: Widget;
  onOpen?: () => void;
  /** Large mixer: use the app choice of this mixer widget (without fitting or the chooser). */
  selection?: Widget;
}) {
  const { run } = useDeckActions();
  const { audio, audioError } = useSnapshotOf("audio", "audioError");
  const gameProcess = useSnapshot((s) => s.game?.process);
  const [choosing, setChoosing] = useState(false);
  const strips = useRef<HTMLDivElement>(null);
  const [capacity, setCapacity] = useState(99);
  // The gear in the card's title bar (Grid.tsx) opens the app choice of this widget.
  useEffect(() => {
    if (!widget) return;
    const open = (e: Event) => { if ((e as CustomEvent<string>).detail === widget.id) setChoosing((v) => !v); };
    window.addEventListener("emberdeck:widget-options", open);
    return () => window.removeEventListener("emberdeck:widget-options", open);
  }, [widget]);
  useLayoutEffect(() => {
    const el = strips.current;
    if (!widget || !el) return;
    const measure = () => {
      const gap = parseFloat(getComputedStyle(el).columnGap) || 8;
      // A strip needs about 80 px; never fewer than two.
      setCapacity(Math.max(2, Math.floor((el.clientWidth + gap) / (80 + gap))));
    };
    measure();
    const observer = new ResizeObserver(measure); observer.observe(el);
    return () => observer.disconnect();
  }, [widget]);
  const output = audio?.devices.find((d) => d.active && d.flow === "Render");
  const mic = audio?.devices.find((d) => d.active && d.flow === "Capture");
  const all = audio?.sessions.filter((s) => !discordOnly || s.name.toLowerCase().includes("discord")) ?? [];
  const source = widget ?? selection;
  const filter = source ? { mode: source.config.mixerMode, pinned: source.config.mixerPinned, hidden: source.config.mixerHidden } : { mode: "all" as const };
  const sessions = discordOnly ? all : mixerApps(all, filter, gameProcess).shown;
  if (!output)
    return <Empty icon={VolumeX} title={t("Audio nicht verfügbar")} detail={audioError || t("Kein aktives Ausgabegerät.")} />;
  const channels: MixChannel[] = [
    ...(discordOnly ? [] : [{ key: output.id, name: t("Ausgabe"), detail: deviceShort(output.name), label: t("Master-Lautstärke"), volume: output.volume, mute: output.mute, deviceId: output.id, kind: "output" as const }]),
    ...appChannels(sessions, output.id, audio?.devices ?? []),
    ...(discordOnly || !mic ? [] : [{ key: mic.id, name: t("Mikro"), detail: deviceShort(mic.name), label: t("Mikrofon-Lautstärke"), volume: mic.volume, mute: mic.mute, deviceId: mic.id, kind: "input" as const }]),
  ];
  // As a widget: whole strips only. The output always stays first, the microphone last from three places on, apps
  // in between; "+N" replaces the strips that do not fit (mixer.ts).
  const visible = widget ? visibleMixerChannels(channels, capacity) : channels;
  const overflow = channels.length - visible.length;
  return (
    <div className={`mixer-board${widget ? " fit" : ""}`}>
      <div className="mix-strips" role="group" aria-label={t("Lautstärken")} ref={strips}>
        {visible.map((channel) => <MixStrip key={channel.key} channel={channel} />)}
        {widget && overflow > 0 && <button className="mix-more" onClick={() => onOpen?.()} aria-label={t("{count} weitere im Mixer öffnen", { count: overflow })}>
          <Plus size={20} /><strong>{overflow}</strong><small>{t("Mixer")}</small></button>}
      </div>
      {widget && choosing && <MixerChooser widget={widget} onClose={() => setChoosing(false)} />}
      {discordOnly && !sessions.length && <p className="muted">{t("Discord hat keine aktive Audiositzung.")}</p>}
      {devices && !discordOnly && <section className="mixer-devices">
        <h4>{t("Ausgabegerät")}</h4><AudioDevices flow="Render" />
        <h4>{t("Mikrofon")}</h4><AudioDevices flow="Capture" />
        <AudioProfilesSection />
        <button className="text-button mixer-settings" onClick={() => void run("system.open", { name: "audio" })}>
          {t("Windows-Soundeinstellungen")}{" "}<ExternalLink size={15} />
        </button>
      </section>}
    </div>
  );
}
/** On-widget chooser: which apps the mixer widget shows (no trip into the settings). */
function MixerChooser({ widget, onClose }: { widget: Widget; onClose: () => void }) {
  const { update } = useDeckActions();
  const sessions = useSnapshot((s) => s.audio?.sessions);
  const gameProcess = useSnapshot((s) => s.game?.process);
  const names = mixerAppNames(sessions ?? []);
  const shown = new Set(mixerApps(sessions ?? [], { mode: widget.config.mixerMode, pinned: widget.config.mixerPinned, hidden: widget.config.mixerHidden }, gameProcess).shown.map((s) => appKey(s.name)));
  const edit = (change: (c: Widget["config"]) => void) => update((p) => {
    for (const pages of Object.values(p.layouts)) for (const page of pages) for (const w of page.widgets) if (w.id === widget.id) change(w.config);
  });
  const toggle = (name: string) => edit((c) => {
    const key = appKey(name), on = shown.has(key);
    c.mixerPinned = (c.mixerPinned ?? []).filter((n) => appKey(n) !== key);
    c.mixerHidden = (c.mixerHidden ?? []).filter((n) => appKey(n) !== key);
    if (on) c.mixerHidden.push(name); else c.mixerPinned.push(name);
    if (!c.mixerPinned.length) delete c.mixerPinned;
    if (!c.mixerHidden.length) delete c.mixerHidden;
  });
  return <div className="mixer-chooser" role="dialog" aria-label={t("Apps im Mixer")}>
    <header><strong>{t("Apps im Mixer")}</strong><button className="icon-button small" aria-label={t("Schließen")} onClick={onClose}><X size={17} /></button></header>
    <div className="mixer-chooser-mode" role="radiogroup" aria-label={t("Auswahl")}>
      {(["smart", "all"] as const).map((mode) => <button key={mode} role="radio" aria-checked={(widget.config.mixerMode ?? "smart") === mode}
        className={(widget.config.mixerMode ?? "smart") === mode ? "active" : ""} onClick={() => edit((c) => { if (mode === "smart") delete c.mixerMode; else c.mixerMode = mode; })}>
        {mode === "smart" ? t("Nur Wichtiges") : t("Alle Apps")}</button>)}
    </div>
    <p className="muted">{t("„Nur Wichtiges“ zeigt Spiel, Sprachchat, Musik, Browser und was gerade spielt. Antippen blendet eine App ein oder aus.")}</p>
    <div className="mixer-chooser-apps">
      {names.length ? names.map((name) => <button key={name} aria-pressed={shown.has(appKey(name))} className={shown.has(appKey(name)) ? "on" : ""} onClick={() => toggle(name)}>
        {shown.has(appKey(name)) ? <Check size={15} /> : <EyeOff size={15} />}{t(name)}</button>) : <p className="muted">{t("Gerade hat keine App eine Audiositzung.")}</p>}
    </div>
  </div>;
}
/** Large touch tile: the single switch widgets and the PC controls use the same look. */
export function DeckTile({ icon: Icon, title, short, state, pressed, disabled = false, onClick, solo = false, label, level, className = "" }: {
  icon: ComponentType<{ size?: number; strokeWidth?: number }>; title: string; state: string; pressed?: boolean; disabled?: boolean;
  onClick: () => void; solo?: boolean; label?: string; level?: number; className?: string;
  /** Shorter wordings of the title for narrow tiles (one line each, longest first) instead of a word broken in two. */
  short?: string[];
}) {
  return (
    <button className={`deck-tile${solo ? " solo" : ""}${pressed ? " on" : ""} ${className}`} aria-pressed={pressed} aria-label={label ?? (short?.length ? `${title}, ${state}` : undefined)} disabled={disabled} onClick={onClick}>
      <span className="deck-tile-inner">
        <span className="deck-tile-icon"><Icon strokeWidth={1.8} /></span>
        <span className="deck-tile-text"><strong>{short?.length ? <FitLabel options={[title, ...short]} /> : title}</strong><small>{state}</small></span>
      </span>
      {level !== undefined && <span className="deck-tile-level" aria-hidden="true"><span style={{ width: `${Math.round(level * 100)}%` }} /></span>}
    </button>
  );
}
export function VolumeTile({ onOpen, solo = false }: { onOpen?: () => void; solo?: boolean }) {
  const output = useSnapshot((s) => s.audio?.devices.find((d) => d.active && d.flow === "Render"));
  const state = !output ? t("Kein Gerät") : output.mute ? t("Stumm") : `${Math.round(output.volume * 100)} %`;
  return <DeckTile icon={output?.mute ? VolumeX : Volume2} title={t("Lautstärke")} state={state} solo={solo} disabled={!onOpen}
    label={t("Lautstärke {state}, Mixer öffnen", { state: state })} level={output && !output.mute ? output.volume : 0} onClick={() => onOpen?.()} />;
}
export function MicTile({ solo = false }: { solo?: boolean }) {
  const { run } = useDeckActions();
  const devices = useSnapshot((s) => s.audio?.devices);
  // The default microphone and, if Windows uses another one for calls, that one too: "Ein" only when both are muted.
  const mics = microphones(devices);
  const mic = mics.devices[0];
  // Optimistic like the Discord buttons: flip at once, the pushed audio state confirms or corrects it.
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const micKey = mics.devices.map((d) => `${d.id}:${d.mute}`).join("|");
  useEffect(() => { setOptimistic(null); }, [micKey]);
  const muted = optimistic ?? mics.muted;
  return <DeckTile icon={muted ? MicOff : Mic} title={t("Mikro stumm")} state={mic ? (muted ? t("Ein") : t("Aus")) : t("Kein Mikrofon")} solo={solo}
    pressed={muted} disabled={!mic} onClick={() => {
      if (!mic) return;
      setOptimistic(!muted);
      void Promise.all(micMuteCalls(mics.devices, !muted).map((args) => run("audio.set", args)))
        .then((results) => { if (results.some((result) => result === undefined)) setOptimistic(null); });
    }} />;
}
export function DndTile({ solo = false }: { solo?: boolean }) {
  const { update } = useDeckActions();
  const profile = useProfile();
  const on = profile.settings.dnd;
  return <DeckTile icon={on ? BellOff : Bell} title={t("Nicht stören")} state={on ? t("Ein") : t("Aus")} solo={solo} pressed={on}
    onClick={() => update((p) => { p.settings.dnd = !p.settings.dnd; })} />;
}
/** PC controls: the chosen tiles in one card, arranged to fill it (settings icon → "Kacheln"). */
export { defaultControlTiles };
function ControlsWidget({ widget, onOpen }: { widget: Widget; onOpen?: () => void }) {
  const tiles = widget.config.controlTiles ?? defaultControlTiles;
  const { tile, dialog } = usePowerTiles();
  const render = (id: ControlTile) => {
    switch (id) {
      case "volume": return <VolumeTile key={id} onOpen={onOpen} />;
      case "oled": return <OledWidget key={id} widget={widget} compact />;
      case "mic": return <MicTile key={id} />;
      case "dnd": return <DndTile key={id} />;
      case "powerplan": return <PowerPlanTile key={id} />;
      default: return tile(id);
    }
  };
  return <><TileGrid count={tiles.length}>{tiles.map(render)}</TileGrid>{dialog}</>;
}
/** The window's reset time has passed: its old use no longer applies (Codex keeps its last numbers until it reports
 * again, so "95 % · Reset 14:00" stayed after 14:00). Shown as reset instead of the old percentage. */
const resetPassed = (window: RateWindow | undefined) => !!window?.resetsAt && window.resetsAt * 1000 <= Date.now();
export function RateLimit({
  window,
  label,
  at,
}: {
  window: RateWindow | undefined;
  label: string;
  /** When the host read the limits (for the pace forecast). */
  at?: string;
}) {
  if (!window || resetPassed(window))
    return (
      <div className="limit-block unavailable">
        <span className="limit-name">{label}</span>
        <strong className="limit-value">—</strong>
        <small>{window ? t("Zurückgesetzt") : t("Noch keine Daten")}</small>
      </div>
    );
  const name =
    window.windowDurationMins === 10080
      ? t("Woche")
      : window.windowDurationMins
        ? t("{v} Stunden", { v: window.windowDurationMins / 60 })
        : label;
  const used = Math.max(0, Math.min(100, window.usedPercent));
  const level = used >= 90 ? "critical" : used >= 70 ? "high" : "";
  const reset = window.resetsAt ? new Date(window.resetsAt * 1000) : null;
  const sameDay = reset && reset.toDateString() === new Date().toDateString();
  const forecast = limitForecast(window, at);
  const pace = forecastText(forecast);
  return (
    <div className={`limit-block ${level}`} role="group" aria-label={t("{name}: {percent} Prozent genutzt", { name, percent: Math.round(used) })}>
      <span className="limit-name">{name}</span>
      <strong className="limit-value">{Math.round(used)}<small>%</small></strong>
      <div className="meter"><span style={{ width: `${used}%` }} /></div>
      {reset && (
        <small>
          {sameDay
            ? t("Reset um {time}", { time: reset.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) })
            : `${t("Reset")} ${reset.toLocaleString(locale(), { weekday: "short", hour: "2-digit", minute: "2-digit" })}`}
        </small>
      )}
      {pace && <small className={`limit-forecast ${forecast!.kind}`}>{pace}</small>}
    </div>
  );
}
export function AgentBadge({ session }: { session?: AgentSession }) {
  const labels: Record<string, string> = {
    idle: t("Bereit"),
    running: t("Arbeitet"),
    waiting: t("Wartet auf dich"),
    starting: t("Startet"),
    completed: t("Abgeschlossen"),
    interrupted: t("Abgebrochen"),
    ended: t("Beendet"),
    saved: t("Gespeicherter Verlauf"),
    error: t("Fehler"),
    disconnected: t("Verbindung verloren"),
    failed: t("Fehlgeschlagen"),
    inProgress: t("Arbeitet"),
  };
  return (
    <span className={`agent-badge ${session?.status ?? "idle"}`}>
      <span className="status-dot" />
      {session ? (labels[session.status] ?? session.status) : t("Bereit")}
    </span>
  );
}
export function AgentWidget({ widget, onOpen }: { widget: Widget; onOpen?: () => void }) {
  const { requests } = useInbox();
  useDemand("agents");
  const provider = widget.config.agent ?? "codex";
  const state = useSnapshot((s) => s[provider]);
  const fresh = limitsFreshness(provider, state.limitsAt);
  const session = state.sessions.find(s => s.id === widget.config.pinnedSession)
    ?? state.sessions.find(s => (s.owned || provider === "claude") && ["running","waiting","starting"].includes(s.status))
    ?? state.sessions.find(s => s.owned || provider === "claude");
  const pending = requests.filter(r => !r.stale && r.agent === (provider === "codex" ? "Codex" : "Claude Code"));
  const path = session?.cwd.split(/[\\/]/).filter(Boolean).at(-1);
  return <div className="development-card">
    <div className="development-status"><AgentBadge session={session}/><span>{path || state.status}</span></div>
    <div className="development-task">
      <small>{session ? t("Aktuelle Sitzung") : t("Arbeitsbereich")}</small>
      <h3>{session?.title || t("Bereit für deine nächste Aufgabe")}</h3>
      {session?.step && <p className="development-step">{stepLabel(session.step)}</p>}
      <div className="development-output">{session?.output?.slice(-1800) || (session ? t("Die nächste Antwort erscheint hier.") : t("Aufgabe im KI-Center öffnen oder eine vorhandene Sitzung fortsetzen."))}</div>
    </div>
    <div className={`development-limits${fresh.stale && fresh.at ? " stale" : ""}`}><RateLimit window={state.limits?.rateLimits?.primary} at={state.limitsAt} label={provider === "claude" ? t("5 Stunden") : t("Kurzzeit")}/>
      <RateLimit window={state.limits?.rateLimits?.secondary} at={state.limitsAt} label={t("Woche")}/>
      {fresh.stale && fresh.at && <small className="limits-age">{t("Stand {time}", { time: fresh.at })}</small>}</div>
    <button className={pending.length ? "primary-button" : "secondary-button"} onClick={onOpen}>
      {pending.length ? (pending.length === 1 ? t("1 offene Anfrage") : t("{n} offene Anfragen", { n: pending.length })) : t("Sitzungen öffnen")}<ChevronRight size={20}/>
    </button>
  </div>;
}
export function ShortcutsWidget({ expanded = false, onOpen, group }: { expanded?: boolean; onOpen?: () => void; group?: string }) {
  const { run } = useDeckActions();
  const profile = useProfile();
  // The widget shows as many shortcuts as fit (tiles of at least 104 x 60 px); "Alle" only
  // appears when some do not fit.
  const box = useRef<HTMLDivElement>(null);
  const [capacity, setCapacity] = useState(4);
  useEffect(() => {
    if (expanded || !box.current) return;
    const element = box.current;
    const measure = () => {
      // Columns as actually rendered (other rules, e.g. in edit mode, may change the template).
      const { height } = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const cols = Math.max(1, style.gridTemplateColumns.split(" ").filter(Boolean).length);
      const gap = parseFloat(style.rowGap) || 8;
      const rows = Math.max(1, Math.floor((height + gap) / (60 + gap)));
      setCapacity(cols * rows);
    };
    const observer = new ResizeObserver(measure); observer.observe(element); measure();
    return () => observer.disconnect();
  }, [expanded]);
  const all = group && !expanded ? profile.shortcuts.filter((s) => (s.group ?? "") === group) : profile.shortcuts;
  // The widget has no visible header, so when not everything fits, the last tile becomes "Alle".
  const overflow = !expanded && all.length > capacity;
  const visible = expanded ? all : overflow ? all.slice(0, Math.max(0, capacity - 1)) : all;
  return (
    <div ref={box} className={expanded ? "shortcut-grid all-shortcuts" : "shortcut-grid quick-shortcuts fill"}>
      {visible.map((shortcut) => (
        <button
          key={shortcut.id}
          className="shortcut-button"
          title={shortcut.label}
          onClick={() =>
            void run(
              shortcut.type === "system" ? "system.open" : "shortcut.run",
              shortcut.type === "system" ? { name: shortcut.target } : shortcut,
            )
          }
        >
          {shortcut.icon ? (
            <img src={shortcut.icon} alt="" />
          ) : shortcut.type === "system" ? (
            <Monitor size={23} />
          ) : shortcut.type === "url" ? (
            <ExternalLink size={23} />
          ) : (
            <Gamepad2 size={23} />
          )}
          <span>{shortcut.label}</span>
        </button>
      ))}
      {overflow && <button className="shortcut-all" onClick={onOpen}><LayoutGrid size={18}/>{t("Alle")}{" "}{all.length}</button>}
      {profile.shortcuts.length === 0 && (
        <Empty
          icon={Gamepad2}
          title={t("Platz für deine Favoriten")}
          detail={t("Shortcuts in den Einstellungen hinzufügen.")}
        />
      )}
    </div>
  );
}
export function OledWidget({ widget, compact = false }: { widget: Widget; compact?: boolean }) {
  const { run } = useDeckActions();
  const snapshot = useSnapshotOf("dashboardDeviceName", "monitors", "oledActive");
  const eligible = snapshot.monitors.filter(m => m.deviceName !== snapshot.dashboardDeviceName);
  const target = widget.config.monitorId ? eligible.find(m => m.id === widget.config.monitorId)
    : snapshot.dashboardDeviceName && eligible.length === 1 ? eligible[0] : undefined;
  const active = snapshot.oledActive;
  const detail = target?.deviceName.replace(/^.*DISPLAY/i, "Display ")
    ?? (snapshot.monitors.length < 2 ? t("2. Monitor fehlt") : t("Ziel wählen"));
  const button = (
    <DeckTile className="oled-toggle" icon={OledIcon} title={active ? t("Wiederherstellen") : t("OLED-Schutz")} state={detail} pressed={active}
      solo={!compact} disabled={!active && !target}
      onClick={() => void run("oled.toggle", { id: target?.id, key: widget.config.hotkey ?? 79, exitOnInput: widget.config.exitOnInput ?? false })} />
  );
  return compact ? button : <div className="oled-content">{button}
    <small className="oled-hint">{t("Notfalltaste · Strg + Alt + Umschalt +")}{" "}{String.fromCharCode(widget.config.hotkey ?? 79)}</small>
  </div>;
}
export type RecentChannel = { id: string; name: string; guildId: string; guildName: string };
const recentKey = "emberdeck-discord-recent";
// Per-device convenience only; the deck works without it.
export function readRecent(): RecentChannel[] {
  try { const value = JSON.parse(localStorage.getItem(recentKey) ?? "[]"); return Array.isArray(value) ? value.slice(0, 4) : []; }
  catch { return []; }
}
export function rememberRecent(channel: RecentChannel) {
  try { localStorage.setItem(recentKey, JSON.stringify([channel, ...readRecent().filter(c => c.id !== channel.id)].slice(0, 4))); }
  catch { /* storage unavailable */ }
}
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "?";
export function GuildBadge({ name, icon, large = false }: { name: string; icon?: string | null; large?: boolean }) {
  // Server logo; servers without one show the Discord logo (as Discord does), not letters.
  return <span className={`server-initials ${large ? "" : "small"}${icon ? "" : " stock"}`} title={name}>{icon ? <img src={icon} alt="" draggable={false}/> : <DiscordLogo size={large ? 26 : 16}/>}</span>;
}
/** Long press (about half a second) as a second action; the tap that ends it does not count as a click. */
function useLongPress(onLong: () => void, ms = 550) {
  const timer = useRef(0);
  const fired = useRef(false);
  const cancel = () => window.clearTimeout(timer.current);
  return {
    onPointerDown: () => { fired.current = false; cancel(); timer.current = window.setTimeout(() => { fired.current = true; onLong(); }, ms); },
    onPointerUp: cancel, onPointerLeave: cancel, onPointerCancel: cancel,
    onClickCapture: (event: ReactMouseEvent) => { if (fired.current) { event.preventDefault(); event.stopPropagation(); fired.current = false; } },
    onContextMenu: (event: ReactMouseEvent) => event.preventDefault(),
  };
}
/** A voice channel: tap joins, long press (or the star) adds/removes it as a favourite. */
function ChannelRow({ name, subtitle, icon, active, favorite, busy, onJoin, onFavorite }: {
  name: string; subtitle: string; icon: ReactNode; active: boolean; favorite: boolean; busy: boolean; onJoin: () => void; onFavorite: () => void;
}) {
  const press = useLongPress(onFavorite);
  return <div className={`channel-row ${active ? "active" : ""}`}>
    <button className="channel-join" disabled={busy || active} aria-current={active || undefined} {...press} onClick={onJoin}>
      {icon}<span><strong>{name}</strong><small>{subtitle}</small></span></button>
    <button className="channel-fav" aria-pressed={favorite} aria-label={favorite ? t("{name} aus Favoriten entfernen", { name: name }) : t("{name} als Favorit merken", { name })} onClick={onFavorite}>
      <Star size={20} fill={favorite ? "currentColor" : "none"}/></button>
  </div>;
}
const memberName = (m: DiscordVoiceMember) => m.nick || m.user.global_name || m.user.username;
/** Everyone in the voice channel as avatars; a green ring marks who is speaking right now (Discord events). */
export function VoiceGrid({ members, speaking, self, fit = false }: { members: DiscordVoiceMember[]; speaking: string[]; self?: string; fit?: boolean }) {
  // Stable order (you first, then by name) so tiles do not jump while people talk.
  const sorted = [...members].sort((a, b) => a.user.id === self ? -1 : b.user.id === self ? 1 : memberName(a).localeCompare(memberName(b), "de"));
  // In a card the avatars are sized so everybody fits into the room box (it has a fixed height there).
  const list = useRef<HTMLUListElement>(null);
  const [layout, setLayout] = useState<VoiceLayout | null>(null);
  useEffect(() => {
    const room = list.current?.parentElement;
    if (!fit || !room) { setLayout(null); return; }
    const measure = () => {
      const cs = getComputedStyle(room);
      const width = room.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const height = room.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const next = fitVoiceGrid(width, height, members.length, parseFloat(cs.getPropertyValue("--font-scale")) || 1);
      setLayout(previous => previous && JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(room);
    return () => observer.disconnect();
  }, [fit, members.length]);
  const style = layout ? { "--avatar": `${layout.avatar}px`, gridTemplateColumns: `repeat(${layout.cols}, ${layout.tile}px)` } as CSSProperties : undefined;
  return <ul ref={list} className={`voice-grid${layout ? " fitted" : ""}${layout && !layout.names ? " no-names" : ""}${layout?.fits ? " fits" : ""}`} style={style} aria-label={t("Im Sprachkanal")}>
    {sorted.map(m => {
      const name = memberName(m), talking = speaking.includes(m.user.id);
      const deaf = !!(m.voice_state?.deaf || m.voice_state?.self_deaf);
      const muted = deaf || !!(m.mute || m.voice_state?.mute || m.voice_state?.self_mute || m.voice_state?.suppress);
      return <li key={m.user.id} className={`voice-member${talking ? " speaking" : ""}${muted ? " muted" : ""}`}
        aria-label={`${name}${m.user.id === self ? t(" (du)") : ""}${talking ? t(", spricht") : ""}${deaf ? t(", Ton aus") : muted ? t(", stumm") : ""}`}>
        <span className="voice-avatar">
          {m.user.avatarData ? <img src={m.user.avatarData} alt="" draggable={false}/> : <span>{initials(name)}</span>}
          {muted && <span className="voice-badge" aria-hidden="true">{deaf ? <HeadphoneOff size={13}/> : <MicOff size={13}/>}</span>}
        </span>
        <span className="voice-name" aria-hidden="true">{name}</span>
      </li>;
    })}
  </ul>;
}
/** Logo of the server whose voice channel you are in; the Discord logo outside a call or for a server without one. */
export function DiscordServerIcon({ size = 24 }: { size?: number }) {
  const { run } = useDeckActions();
  const snapshot = useSnapshotOf("discord");
  const guild = snapshot.discord?.ready ? snapshot.discord.voice?.guild_id ?? "" : "";
  const [icon, setIcon] = useState<string | null>(null);
  useEffect(() => {
    setIcon(null);
    if (!guild) return;
    let live = true;
    void run<{ guilds: { id: string; icon?: string | null }[] }>("discord.action", { action: "servers" })
      .then((data) => { if (live) setIcon(data?.guilds?.find((g) => g.id === guild)?.icon ?? null); });
    return () => { live = false; };
  }, [guild, run]);
  return icon ? <img className="server-logo" src={icon} alt="" width={size} height={size} draggable={false} /> : <DiscordLogo size={size} />;
}
export function DiscordWidget({ expanded = false, onOpen }: { expanded?: boolean; onOpen?: () => void } = {}) {
  const { run, update, toast } = useDeckActions();
  const profile = useProfile();
  // While the card is shown the host checks Discord's voice state (besides its events) every 30 s.
  useDemand("discord");
  const snapshot = useSnapshotOf("discord", "discordSpeaking");
  const discord = snapshot.discord;
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [servers, setServers] = useState<{id:string;name:string;icon?:string|null}[] | null>(null);
  const favorites = profile.settings.discordFavorites ?? [];
  const isFavorite = (id: string) => favorites.some(f => f.id === id);
  const toggleFavorite = (channel: RecentChannel) => {
    toast(isFavorite(channel.id) ? t("{name} aus den Favoriten entfernt.", { name: channel.name }) : t("{name} als Favorit gemerkt.", { name: channel.name }));
    update(p => {
      const list = p.settings.discordFavorites ?? [];
      p.settings.discordFavorites = list.some(f => f.id === channel.id) ? list.filter(f => f.id !== channel.id) : [...list, channel].slice(0, 12);
    });
  };
  const serverIcon = (guildId: string) => servers?.find(s => s.id === guildId)?.icon;
  const [server, setServer] = useState("");
  const [channels, setChannels] = useState<{id:string;name:string;type:number}[] | null>(null);
  const [recent, setRecent] = useState<RecentChannel[]>(readRecent);
  const currentGuild = discord?.voice?.guild_id ?? "";
  useEffect(() => {
    // The widget needs the server list too: for the logo of the current server and of recent channels.
    if (!discord?.ready) return;
    let live = true, attempts = 0, timer = 0;
    // Logos are fetched by the host in the background; refresh quietly until they are complete.
    const load = () => void run<{guilds:{id:string;name:string;icon?:string|null}[]; iconsPending?: boolean}>("discord.action",{action:"servers"}).then(data => {
      if (!live) return;
      const guilds = data?.guilds ?? [];
      setServers(guilds);
      setServer(previous => previous || (guilds.some(g => g.id === currentGuild) ? currentGuild : recent.find(r => guilds.some(g => g.id === r.guildId))?.guildId ?? ""));
      if (data?.iconsPending && attempts++ < 12) timer = window.setTimeout(load, 3000);
    });
    load();
    return () => {live = false; window.clearTimeout(timer);};
    // Load the server list once per opened panel; the current guild only preselects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[discord?.ready,run]);
  useEffect(() => {
    if (!server) return;
    let live = true; setChannels(null);
    void run<{channels:{id:string;name:string;type:number}[]}>("discord.action",{action:"channels",id:server}).then(data => {
      if (live) setChannels((data?.channels ?? []).filter(c => c.type === 2 || c.type === 13));
    });
    return () => {live = false;};
  },[server,run]);
  // Optimistic mute/deafen: flip immediately, the pushed Discord state confirms or corrects it.
  const [optimistic, setOptimistic] = useState<{ mute?: boolean; deaf?: boolean } | null>(null);
  useEffect(() => { setOptimistic(null); }, [discord?.audio?.mute, discord?.audio?.deaf]);
  const audio = discord?.audio && { ...discord.audio, ...optimistic };
  async function action(name: string, id?: string) {
    if (busy) return false;
    if (name === "mute" && audio) setOptimistic((o) => ({ ...o, mute: !audio.mute }));
    if (name === "deafen" && audio) setOptimistic((o) => ({ ...o, deaf: !audio.deaf }));
    setBusy(name !== "mute" && name !== "deafen");
    try {
      const ok = (await run("discord.action",{action:name,id})) !== undefined;
      if (!ok) setOptimistic(null);
      return ok;
    }
    finally {setBusy(false);}
  }
  async function join(channel: RecentChannel) {
    if (await action("join", channel.id)) { rememberRecent(channel); setRecent(readRecent()); }
  }
  const guildName = servers?.find(s => s.id === server)?.name ?? "";
  // Voice channels of the selected server: under the buttons and in the server pop-up.
  const channelList = channels === null ? <p className="muted"><LoaderCircle className="spin" size={15}/> {" "}{t("Kanäle werden geladen …")}</p>
    : !channels.length ? <p className="muted">{t("Keine Sprachkanäle sichtbar.")}</p>
    : <div className="discord-channel-list">{channels.map(channel => {
      const active = channel.id === discord?.voice?.id;
      const entry = { id: channel.id, name: channel.name, guildId: server, guildName };
      return <ChannelRow key={channel.id} name={channel.name} subtitle={active ? t("Verbunden") : discord?.voice?.id ? t("Wechseln") : t("Beitreten")}
        icon={channel.type === 13 ? <Radio size={20}/> : <Volume2 size={20}/>} active={active} favorite={isFavorite(channel.id)} busy={busy}
        onJoin={() => { void join(entry); setSheet(false); }} onFavorite={() => toggleFavorite(entry)} />;
    })}</div>;
  const quick = recent.filter(r => r.id !== discord?.voice?.id && !isFavorite(r.id)).slice(0, expanded ? 4 : 2);
  // Widget: favourites first, then recent channels to fill up.
  const shortcuts = [...favorites, ...recent.filter(r => !isFavorite(r.id))].filter(c => c.id !== discord?.voice?.id).slice(0, 3);
  const members = discord?.voice?.voice_states ?? [];
  const inCall = !!discord?.ready && !!discord.voice?.id;
  const speaking = snapshot.discordSpeaking ?? [];
  const talking = members.filter(m => speaking.includes(m.user.id)).map(memberName);
  return <div className={`${expanded ? "discord-panel expanded" : "discord-panel compact"}${inCall ? " in-call" : ""}`}>
    {inCall ? <div className="discord-profile discord-call-head"><div className="discord-avatar has-picture"><GuildBadge large name={discord.voice!.guild_id ? servers?.find(s => s.id === discord.voice!.guild_id)?.name ?? "" : ""} icon={serverIcon(currentGuild)}/></div>
        <div><strong>{discord.voice!.name}</strong>
          <span className={talking.length ? "talking" : ""}>{talking.length ? t("Spricht: {names}", { names: talking.join(", ") }) : t("{length} im Sprachkanal", { length: members.length })}</span></div></div>
      : <div className="discord-profile"><div className={`discord-avatar ${discord?.user?.avatarData ? "has-picture" : ""}`}>
          {/* Own profile picture (animated GIFs move); the Discord logo until it is loaded or when there is none. */}
          {discord?.user?.avatarData ? <img src={discord.user.avatarData} alt="" draggable={false} /> : <DiscordLogo size={28}/>}</div>
        <div><strong>{discord?.user?.global_name || discord?.user?.username || "Discord"}</strong>
          <span>{discord?.ready ? t("Desktop verbunden") : t("Desktop-Verbindung")}</span></div></div>}
    {!discord?.ready ? <div className="discord-connect">
      {/* Voice state needs an own Discord application: setting it up is the main action, with its own guide. */}
      <button className="primary-button setup-cta" onClick={() => openGuide("discord")}><BookOpen size={19}/>{t("Anleitung und Einrichtung")}</button>
      <p>{discord?.message ? t(discord.message) : t("Die lokale Verbindung wird geprüft.")}</p>
      <button className="secondary-button" onClick={() => void run("system.open",{name:"discord"})}><DiscordLogo size={18}/>{t("Discord öffnen")}</button></div>
      : <>
        {inCall ? <div className="discord-room"><VoiceGrid members={members} speaking={speaking} self={discord.user?.id} fit={!expanded}/></div>
        : <div className="discord-room"><small>{t("Sprachkanal")}</small><strong>{t("Kein Gespräch aktiv")}</strong>
          {!expanded ? <div className="discord-quick">
              {shortcuts.map(channel => <button key={channel.id} disabled={busy} className={isFavorite(channel.id) ? "favorite" : ""} onClick={() => void join(channel)} aria-label={t("{name} auf {guildName} beitreten", { name: channel.name, guildName: channel.guildName })}>
                {isFavorite(channel.id) ? <Star size={15} fill="currentColor"/> : <GuildBadge name={channel.guildName} icon={serverIcon(channel.guildId)}/>}<span>{channel.name}</span></button>)}
              <button className="discord-pick" onClick={onOpen}><LayoutGrid size={16}/><span>{t("Kanal wählen")}</span></button>
            </div> : null}
        </div>}
        <div className="discord-switches">
          <button disabled={busy || !audio} aria-pressed={audio?.mute ?? false} onClick={() => void action("mute")}>
            {audio?.mute ? <MicOff/> : <Mic/>}<span>{t("Mikro stumm")}</span></button>
          <button disabled={busy || !audio} aria-pressed={audio?.deaf ?? false} onClick={() => void action("deafen")}>
            {audio?.deaf ? <HeadphoneOff/> : <Headphones/>}<span>{t("Ton aus")}</span></button>
          {discord.voice?.id && <button disabled={busy} onClick={() => void action("leave")}><PhoneOff/><span>{t("Gespräch verlassen")}</span></button>}
        </div>
        {expanded && <div className="discord-browser">
          {audio && <DiscordVolumes audio={audio} members={inCall ? members : []} self={discord.user?.id} />}
          {server &&<section><h4>{t("Sprachkanäle")}{guildName && " · " + guildName}</h4>{channelList}</section>}
          {favorites.length > 0 && <section><h4>{t("Favoriten")}</h4><div className="discord-channel-list">
            {favorites.map(channel => <ChannelRow key={channel.id} name={channel.name} subtitle={channel.id === discord.voice?.id ? t("Verbunden") : channel.guildName}
              icon={<GuildBadge name={channel.guildName} icon={serverIcon(channel.guildId)}/>} active={channel.id === discord.voice?.id} favorite busy={busy}
              onJoin={() => void join(channel)} onFavorite={() => toggleFavorite(channel)} />)}
          </div></section>}
          {quick.length > 0 && <section><h4>{t("Zuletzt genutzt")}</h4><div className="discord-channel-list">
            {quick.map(channel => <ChannelRow key={channel.id} name={channel.name} subtitle={channel.guildName} icon={<Headphones size={20}/>}
              active={false} favorite={false} busy={busy} onJoin={() => void join(channel)} onFavorite={() => toggleFavorite(channel)} />)}
          </div></section>}
          <section><h4>{t("Server")}</h4>
            {servers === null ? <p className="muted"><LoaderCircle className="spin" size={15}/> {" "}{t("Server werden geladen …")}</p>
              : !servers.length ? <p className="muted">{t("Discord meldet keine Server.")}</p>
              : <div className="discord-servers" role="listbox" aria-label={t("Discord-Server")}>
                {servers.map(s => <button key={s.id} role="option" aria-selected={s.id === server} onClick={() => { setServer(s.id); setSheet(true); }} title={s.name}>
                  <GuildBadge name={s.name} icon={s.icon} large/><span className="server-name">{s.name}</span>
                  {s.id === currentGuild && <span className="status-dot" aria-label={t("Aktuelles Gespräch")}/>}</button>)}
              </div>}
            <p className="muted discord-hint">{t("Lange auf einen Sprachkanal drücken merkt ihn als Favorit.")}</p>
          </section>
        </div>}
        {expanded && sheet && server && <Dialog title={guildName || t("Sprachkanäle")} subtitle={t("Sprachkanal wählen · lange drücken für Favorit")} onClose={() => setSheet(false)}>
          {channelList}
        </Dialog>}
      </>}
  </div>;
}
/** Compact usage limits for both agents: 5 hours and week, with reset time. */
const RING = 2 * Math.PI * 42;
/** One limit window as a ring: used percent in the middle, window name and reset time next to or below it. */
export function LimitGauge({ window: reported, label, short, at }: { window: RateWindow | undefined; label: string; short: string; at?: string }) {
  // A window whose reset has passed counts as no data ("Zurückgesetzt"), for both agents.
  const expired = resetPassed(reported);
  const window = expired ? undefined : reported;
  const used = window ? Math.max(0, Math.min(100, window.usedPercent)) : null;
  const level = used === null ? "empty" : used >= 90 ? "critical" : used >= 70 ? "high" : "";
  const reset = window?.resetsAt ? new Date(window.resetsAt * 1000) : null;
  const today = reset && reset.toDateString() === new Date().toDateString();
  const when = reset ? `${today ? "" : reset.toLocaleDateString(locale(), { weekday: "short" }).replace(".", "") + " "}${reset.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}` : null;
  // Pace forecast: a mark on the ring where the use lands at the reset; a short line only as a warning (tight or full),
  // the full sentence is in the accessible name.
  const forecast = limitForecast(window, at);
  const pace = forecastText(forecast);
  const mark = forecast && forecast.kind !== "full" && used !== null ? Math.max(used, Math.min(99, forecast.projected)) : null;
  return <div className={`limit-gauge ${level}${forecast ? " forecast-" + forecast.kind : ""}`} role="group"
    aria-label={`${label}: ${used === null ? (expired ? t("zurückgesetzt") : t("keine Daten")) : t("{percent} % genutzt", { percent: Math.round(used) })}${when ? t(", Reset {when}", { when }) : ""}${pace ? " · " + pace : ""}`}>
    <div className="limit-ring" aria-hidden="true">
      <svg viewBox="0 0 100 100">
        <circle className="track" cx="50" cy="50" r="42" fill="none" strokeWidth="10" />
        {used !== null && used > 0 && <circle className="value" cx="50" cy="50" r="42" fill="none" strokeWidth="10" strokeDasharray={`${RING * used / 100} ${RING}`} />}
        {mark !== null && <circle className="forecast-mark" cx="50" cy="50" r="42" fill="none" strokeWidth="14" strokeDasharray={`${RING * 0.012} ${RING}`} strokeDashoffset={-RING * mark / 100} />}
      </svg>
      <strong>{used === null ? "—" : Math.round(used)}{used !== null && <small>%</small>}</strong>
    </div>
    <div className="limit-text" aria-hidden="true">
      <span><span className="limit-label">{label}</span><span className="limit-label-short">{short}</span></span>
      <small>{when ? <><RotateCcw size={12} strokeWidth={2.2} />{when}</> : expired ? t("Zurückgesetzt") : t("Keine Daten")}</small>
      {pace && forecast!.kind !== "ok" && <small className={`limit-forecast ${forecast!.kind}`}>{pace}</small>}
    </div>
  </div>;
}
export function LimitsWidget({ widget }: { widget: Widget }) {
  const snapshot = useSnapshotOf("codex", "claude");
  useDemand("agents");
  // A window that passes its reset shows "Zurückgesetzt" within a minute, even while the host reports nothing new.
  useMinuteTick();
  const agents =([["codex", "Codex"], ["claude", "Claude"]] as const).filter(([key]) => !widget.config.limitsAgent || widget.config.limitsAgent === key);
  // Flat cards: one row per agent (name | ring 5 h | ring week). Taller cards: agents side by side
  // (or stacked when narrow) with the text under larger rings. Sizes follow the card (container queries).
  return <div className={`limits-widget ${agents.length === 1 ? "single" : ""}`}>
    {agents.map(([key, name]) => {
      const limits = snapshot[key].limits?.rateLimits;
      // Old values stay visible, dimmed and with their time ("Stand 14:05"), instead of looking current.
      const fresh = limitsFreshness(key, snapshot[key].limitsAt);
      const old = fresh.stale && fresh.at ? t("Stand {time}", { time: fresh.at }) : undefined;
      return <section key={key} className={`limits-agent${old ? " stale" : ""}`} aria-label={t("{name} Nutzungslimits", { name }) + (old ? " · " + old : "")} title={old}>
        <h4>{name}</h4>
        {old && <small className="limits-age" aria-hidden="true">{fresh.at}</small>}
        <div className="limits-gauges">
          <LimitGauge window={limits?.primary} at={snapshot[key].limitsAt} label={t("5 Std.")} short="5 h" />
          <LimitGauge window={limits?.secondary} at={snapshot[key].limitsAt} label={t("Woche")} short="Wo." />
        </div>
      </section>;
    })}
  </div>;
}
export function NotificationsWidget({ onOpen }: { onOpen?: () => void }) {
  const { notifications, requests } = useInbox();
  const waiting = requests.filter(request => !request.stale);
  if (waiting.length) return (
    <button className="waiting-requests" onClick={onOpen}>
      <Bell/><span>{waiting.length === 1 ? t("Eine offene Anfrage") : t("{n} offene Anfragen", { n: waiting.length })}</span><ChevronRight/>
    </button>
  );
  const items = notifications.slice(0, 3);
  if (!items.length)
    return (
      <Empty
        icon={Bell}
        title={t("Alles entspannt")}
        detail={t("Neue Meldungen erscheinen hier.")}
      />
    );
  return (
    <div className="notification-preview">
      {items.map((item) => (
        <div key={item.id}>
          <span
            className={`status-dot ${item.priority === "high" ? "amber" : ""}`}
          />
          <div>
            <strong>{t(item.title)}</strong>
            <span>{t(item.message)}</span>
            <small>{item.source}</small>
          </div>
        </div>
      ))}
    </div>
  );
}
export function WidgetContent({ widget, onOpen }: { widget: Widget; onOpen?: () => void }) {
  switch (widget.kind) {
    case "game":
      return <GameWidget />;
    case "clock":
      return <ClockWidget widget={widget} />;
    case "weather":
      return <WeatherWidget />;
    case "sensors":
      return <SensorWidget widget={widget} onOpen={onOpen} />;
    case "media":
      return <MediaCard widget={widget} />;
    case "mixer":
      return <MixerWidget widget={widget} onOpen={onOpen} />;
    case "controls":
      return <ControlsWidget widget={widget} onOpen={onOpen} />;
    case "volume":
      return <VolumeTile solo onOpen={onOpen} />;
    case "micmute":
      return <MicTile solo />;
    case "dnd":
      return <DndTile solo />;
    case "power":
      return <PowerWidget widget={widget} />;
    case "custom":
      return widget.config.custom ? <CustomWidgetView custom={widget.config.custom} /> : <Empty title={t("Noch leer")} detail={t("Im Bearbeiten-Modus über das Zahnrad zusammenstellen.")} />;
    case "agents":
      return <AgentWidget widget={widget} onOpen={onOpen} />;
    case "shortcuts":
      return <ShortcutsWidget onOpen={onOpen} group={widget.config.shortcutGroup} />;
    case "oled":
      return <OledWidget widget={widget} />;
    case "discord":
      return <DiscordWidget onOpen={onOpen} />;
    case "limits":
      return <LimitsWidget widget={widget} />;
    case "audiodevices":
      return <AudioDevicesWidget widget={widget} />;
    case "homecontrols":
      return <HomeControlsWidget widget={widget} />;
    case "network":
      return <NetworkWidget />;
    case "timer":
      return widget.config.timerMode === "sleep" ? <SleepTimerWidget /> : <TimerWidget widget={widget} />;
    case "notes":
      return <NotesWidget widget={widget} />;
    case "checklist":
      return <ChecklistWidget widget={widget} />;
    case "photos":
      return <PhotoFrame widget={widget} />;
    case "storage":
      return <StorageWidget widget={widget} />;
    case "batteries":
      return <BatteriesWidget widget={widget} />;
    case "powerplan":
      return <PowerPlanWidget widget={widget} />;
    case "news":
      return <NewsWidget widget={widget} />;
    case "markets":
      return <MarketsWidget widget={widget} />;
    case "github":
      return <GitHubWidget widget={widget} />;
    case "friends":
      return <FriendsWidget widget={widget} />;
    case "calendar":
      return <CalendarWidget />;
    case "windows":
      return <WindowsWidget />;
    case "notifications":
      return <NotificationsWidget onOpen={onOpen} />;
  }
}
