// The line symbols a button can carry (`sign` of a shortcut and of a button of an own widget keeps the name). The names stay for
// good: they stand in people's profiles. One this version does not know shows the usual symbol, on an own widget of the PC none.
// Every symbol of the catalogue (actions/catalogue.ts) is here, so a button gets the one of what it does by itself.
// Loaded with the first card that has one and with the editor, never with the start (lateSigns.ts).
import { AppWindow, ArrowLeft, ArrowLeftRight, ArrowRight, AudioLines, BatteryCharging, Bell, BellOff, Bluetooth, Bot, Calculator, Camera, Clapperboard, ClipboardPaste, Clock, Code, Copy, Download, Eye, Fan, FileText, Folder, FolderOpen, Gamepad2, Gauge, Globe, HardDrive, HeadphoneOff, Headphones, Heart, History, Hourglass,
  House, Image, Keyboard, LayoutDashboard, LayoutGrid, Lightbulb, ListChecks, ListMusic, Lock, LogOut, Mail, Maximize, MessageCircle, MessagesSquare, Mic, MicOff, Monitor, MonitorOff, Moon, MoonStar, Mouse, Music, Network, Package, Palette, PanelTop, PhoneCall, PhoneOff, Play, Power,
  Printer, Redo2, RefreshCw, Rocket, RotateCcw, Save, Scissors, Search, Shield, ShieldCheck, SkipBack, SkipForward, SlidersHorizontal, SlidersVertical, Snowflake, Speaker, SquarePlus, SquareTerminal, Star, Sun, SunDim, Timer, TimerOff, ToggleRight, Trash2, Type, Undo2, Volume1, Volume2, VolumeX, Wifi, X, Zap, type LucideIcon } from "lucide-react";

export const signs: Record<string, LucideIcon> = {
  app: AppWindow, grid: LayoutGrid, globe: Globe, folder: Folder, files: FolderOpen, file: FileText, image: Image, mail: Mail, chat: MessageCircle, chats: MessagesSquare, call: PhoneCall, hangUp: PhoneOff, code: Code, terminal: SquareTerminal, robot: Bot,
  game: Gamepad2, rocket: Rocket, play: Play, next: SkipForward, back: SkipBack, music: Music, playlist: ListMusic, volume: Volume2, quieter: Volume1, silent: VolumeX, headphones: Headphones, deafen: HeadphoneOff, speaker: Speaker, waves: AudioLines, mic: Mic, micOff: MicOff,
  bell: Bell, bellOff: BellOff, camera: Camera, history: History, film: Clapperboard, dashboard: LayoutDashboard, window: PanelTop, arrow: ArrowRight, eye: Eye, monitor: Monitor, monitorOff: MonitorOff, sun: Sun, dimmer: SunDim, palette: Palette,
  clock: Clock, timer: Timer, timerOff: TimerOff, hourglass: Hourglass, moon: Moon, night: MoonStar, zap: Zap, gauge: Gauge, battery: BatteryCharging, lock: Lock, shield: Shield, shieldCheck: ShieldCheck, power: Power, restart: RotateCcw, refresh: RefreshCw, logout: LogOut, hibernate: Snowflake,
  home: House, light: Lightbulb, fan: Fan, toggle: ToggleRight, sliders: SlidersHorizontal, mixer: SlidersVertical, keyboard: Keyboard, mouse: Mouse, text: Type, tasks: ListChecks, calculator: Calculator, download: Download, trash: Trash2, package: Package, printer: Printer,
  disk: HardDrive, wifi: Wifi, network: Network, bluetooth: Bluetooth, copy: Copy, paste: ClipboardPaste, cut: Scissors, undo: Undo2, redo: Redo2, save: Save, search: Search, add: SquarePlus, cross: X, swap: ArrowLeftRight, arrowLeft: ArrowLeft, full: Maximize, star: Star, heart: Heart,
};
export const signIcon = (name: string | undefined): LucideIcon | undefined => (name !== undefined && Object.hasOwn(signs, name) ? signs[name] : undefined);
const names = new Map(Object.entries(signs).map(([name, icon]) => [icon, name]));
/** The name of a symbol, for one of the catalogue. */
export const signNameOf = (icon: LucideIcon): string | undefined => names.get(icon);
