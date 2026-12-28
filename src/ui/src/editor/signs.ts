// The line symbols a button of an own widget can carry (`Block.sign` keeps the name). The names stay for good: they stand in
// people's profiles. One this version does not know shows nothing on the PC and the usual symbol on a phone.
// Loaded with the first widget that has one and with the editor, never with the start (CustomWidget.tsx).
import { AppWindow, Bell, BellOff, Camera, Clapperboard, Code, Eye, Fan, Folder, Gamepad2, Globe, HeadphoneOff, Headphones, Heart, House, LayoutDashboard, Lightbulb, Lock, LogOut, Mail, MessageCircle, Mic, MicOff, Monitor, MonitorOff, Moon, Music, Play, Power, RotateCcw,
  SkipBack, SkipForward, Snowflake, Speaker, Star, Timer, ToggleRight, Volume2, Zap, type LucideIcon } from "lucide-react";

export const signs: Record<string, LucideIcon> = {
  app: AppWindow, globe: Globe, folder: Folder, mail: Mail, chat: MessageCircle, code: Code, game: Gamepad2, play: Play, next: SkipForward, back: SkipBack, music: Music, volume: Volume2,
  headphones: Headphones, deafen: HeadphoneOff, speaker: Speaker, mic: Mic, micOff: MicOff, bell: Bell, bellOff: BellOff, camera: Camera, film: Clapperboard, dashboard: LayoutDashboard, eye: Eye,
  monitor: Monitor, monitorOff: MonitorOff, timer: Timer, moon: Moon, zap: Zap, lock: Lock, power: Power, restart: RotateCcw, logout: LogOut, hibernate: Snowflake, home: House, light: Lightbulb, fan: Fan,
  toggle: ToggleRight, star: Star, heart: Heart,
};
export const signIcon = (name: string | undefined): LucideIcon | undefined => (name !== undefined && Object.hasOwn(signs, name) ? signs[name] : undefined);
