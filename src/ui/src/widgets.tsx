// Widget register: which component draws each widget kind (WidgetContent) and its symbol (WidgetIcon). The widgets
// themselves live by topic in widgets/ and in the older files beside this one (extraWidgets.tsx, SystemWidgets.tsx, …).
import type { ComponentType } from "react";
import {
  Activity,
  AppWindow,
  AudioLines,
  BatteryMedium,
  Bell,
  BellOff,
  Blocks,
  Bot,
  CalendarDays,
  Camera,
  ChartCandlestick,
  Clock3,
  CloudSun,
  Gamepad2,
  Gauge,
  GitBranch,
  HardDrive,
  Headphones,
  Images,
  Lightbulb,
  ListChecks,
  Mic,
  Music2,
  Newspaper,
  Power,
  Smartphone,
  StickyNote,
  Sun,
  Timer,
  Users,
  Volume2,
  Wifi,
  Zap,
} from "lucide-react";
import { DiscordLogo, OledIcon } from "./DeckIcons";
import { PowerWidget } from "./PowerWidget";
import { CustomCard } from "./CustomWidget";
import { AudioDevicesWidget, CalendarWidget, HomeControlsWidget, NetworkWidget, TimerWidget, WindowsWidget } from "./extraWidgets";
import { ChecklistWidget, NotesWidget } from "./NotesWidgets";
import { PhotoFrame } from "./PhotoFrame";
import { SleepTimerWidget } from "./SleepTimer";
import { BatteriesWidget, PowerPlanWidget, StorageWidget } from "./SystemWidgets";
import { MarketsWidget, NewsWidget } from "./InfoWidgets";
import { GitHubWidget } from "./GitHubWidget";
import { FriendsWidget } from "./SteamFriends";
import { AgentWidget, LimitsWidget } from "./widgets/Agents";
import { MixerWidget } from "./widgets/Audio";
import { ClockWidget } from "./widgets/Clock";
import { ControlsWidget, DndTile, MicTile, OledWidget, VolumeTile } from "./widgets/Controls";
import { DiscordWidget } from "./widgets/Discord";
import { GameWidget } from "./widgets/Games";
import { MediaCard } from "./widgets/Media";
import { NotificationsWidget } from "./widgets/Notifications";
import { SensorWidget } from "./widgets/Sensors";
import { ShortcutsWidget } from "./widgets/Shortcuts";
import { WeatherWidget } from "./widgets/Weather";
import { inCard, lazyPart } from "./lazyPart";
import { notOnPhone } from "./notOnPhone";
import type { Widget, WidgetKind } from "./types";

// Everything that moved to widgets/ stays reachable from here, so existing imports keep working.
export { AgentBadge, AgentWidget, LimitGauge, LimitsWidget, RateLimit, stepLabel } from "./widgets/Agents";
export { AudioDevices, MixerWidget } from "./widgets/Audio";
export { Empty, Slider } from "./widgets/Basics";
export { ClockWidget } from "./widgets/Clock";
export { DeckTile, DndTile, MicTile, OledWidget, VolumeTile } from "./widgets/Controls";
export { DiscordServerIcon, DiscordWidget, GuildBadge, readRecent, rememberRecent, VoiceGrid, type RecentChannel } from "./widgets/Discord";
export { GameCover, GameLibrary, type LibraryGame } from "./widgets/Games";
export { formatTime, MediaWidget } from "./widgets/Media";
export { NotificationsWidget } from "./widgets/Notifications";
export { ShortcutsWidget } from "./widgets/Shortcuts";
export { weatherLabel, WeatherWidget } from "./widgets/Weather";
export { defaultControlTiles } from "./types";

/** The cards of 0.36, each loaded when it is first shown. A phone or tablet never draws one of them (remote/remoteSupport.ts). */
const HdrCard = lazyPart(notOnPhone("hdr/HdrCard.tsx", () => import("./hdr/HdrCard").then((m) => m.HdrCard)), inCard);
const CaptureCard = lazyPart(notOnPhone("capture/CaptureCard.tsx", () => import("./capture/CaptureCard").then((m) => m.CaptureCard)), inCard);
const PhoneCard = lazyPart(notOnPhone("phone/PhoneCard.tsx", () => import("./phone/PhoneCard").then((m) => m.PhoneCard)), inCard);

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
  hdr: Sun,
  capture: Camera,
  phone: Smartphone,
};
export function WidgetIcon({ kind }: { kind: WidgetKind }) {
  const Icon = icons[kind];
  return <Icon size={17} strokeWidth={1.7} />;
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
      return <SensorWidget widget={widget} />;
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
      return <CustomCard custom={widget.config.custom} title={widget.config.title} />;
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
      return <AudioDevicesWidget widget={widget} onOpen={onOpen} />;
    case "homecontrols":
      return <HomeControlsWidget widget={widget} />;
    case "network":
      return <NetworkWidget />;
    case "timer":
      return widget.config.timerMode === "sleep" ? <SleepTimerWidget name={widget.config.hideTitle ? undefined : widget.config.title} /> : <TimerWidget widget={widget} />;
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
    case "hdr":
      return <HdrCard />;
    case "capture":
      return <CaptureCard />;
    case "phone":
      return <PhoneCard />;
  }
}
