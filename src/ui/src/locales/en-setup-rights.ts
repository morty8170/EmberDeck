// English texts of the setup's step "Was darf das Gerät?" (onboarding/RightsStep.tsx, onboarding/Setup.tsx): the rights of
// a newly paired phone or tablet, in the order of the rights model (the installer's rights page uses the same words).
// Loaded with the setup, not with the start (bundleBudget.ts): importing this module adds its texts to the catalog in
// en.ts (never replacing one there).
import { en } from "./en";

export const enSetupRights: Record<string, string> = {
  "Was darf das Gerät?": "What may the device do?",
  "Das gilt für jedes Gerät, das du neu koppelst. Nimm weg, was ein Gerät nicht dürfen soll.":
    "This applies to every device you pair from now on. Switch off what a device should not be allowed to do.",
  // "Bedienen" and "PC-Aktionen"/"PC-Steuerung" are in the start catalog (en-remote.ts, en.ts).
  "Musik, Lautstärke, Audiogerät, Sleep-Timer, Smart Home": "Music, volume, audio device, sleep timer, smart home",
  "Programme und Shortcuts starten": "Start programs and shortcuts",
  "Alle Shortcut-Arten, eigene Widgets, Spiele, Musik-Apps, Steam": "All kinds of shortcuts, own widgets, games, music apps, Steam",
  "Home-Assistant-Skripte und Szenen": "Home Assistant scripts and scenes",
  "Skripte und Szenen aus Home Assistant auslösen": "Run scripts and scenes from Home Assistant",
  "Sperren, Bildschirme aus, Energie sparen, Ruhezustand, Abmelden, Neustart, Herunterfahren": "Lock, screens off, power saving, hibernate, sign out, restart, shut down",
  "Helligkeit, „Nicht stören“, Energiesparplan, OLED-Schutz, Küchentimer, Fensterwechsler": "Brightness, “Do not disturb”, power plan, OLED protection, kitchen timer, window switcher",
  "Discord bedienen": "Control Discord",
  "Mikrofon, Ton, Kanal beitreten und verlassen": "Microphone, sound, join and leave a channel",
  "KI-Freigaben": "AI approvals",
  "Anfragen von Claude Code und Codex annehmen oder ablehnen": "Accept or decline requests from Claude Code and Codex",
  "Alle Datenbereiche": "All data areas",
  "System, Medien, Wetter, Spiele, Smart Home, KI-Agenten, Kalender, Notizen, Fotos, Mitteilungen, Discord-Sprachkanal, Steam-Freunde, Fenster":
    "System, media, weather, games, smart home, AI agents, calendar, notes, photos, notifications, Discord voice channel, Steam friends, windows",
  "Die Rechte konnten nicht gelesen werden. Das Setup geht ohne Änderung weiter; später stellst du sie unter Geräte & Layouts → Gerät → Rechte ein.":
    "The rights could not be read. The setup goes on without a change; you set them later under Devices & layouts → Device → Rights.",
  "Ohne „Bedienen“ kann ein neues Gerät das Dashboard nur ansehen.": "Without “Control” a new device can only look at the dashboard.",
  "Du kannst das später ändern (Geräte & Layouts → Gerät → Rechte). Schon gekoppelte Geräte behalten ihre Rechte.":
    "You can change this later (Devices & layouts → Device → Rights). Devices you already paired keep their rights.",
};

for (const [german, english] of Object.entries(enSetupRights)) if (!(german in en)) en[german] = english;
