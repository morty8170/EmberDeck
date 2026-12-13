import { Code2, Gamepad2, LayoutDashboard, Moon, Music2 } from "lucide-react";
import { DiscordLogo } from "../DeckIcons";

export const modeIcons = {
  standard: LayoutDashboard,
  gaming: Gamepad2,
  development: Code2,
  media: Music2,
  discord: DiscordLogo,
  standby: Moon,
};
export type Panel =
  | "claude"
  | "shortcuts"
  | "views"
  | "hardware"
  | "media"
  | "settings"
  | "library"
  | "agents"
  | "notifications"
  | "audio"
  | "discord"
  | "discord-stream"
  /** The device centre as a dialog (usage "panel" or "both"; with "devices" it is the main view). */
  | "devices"
  | null;
