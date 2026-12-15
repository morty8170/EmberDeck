// English texts of a phone's rights (rulings R42, R43, R44; rights model of the Android app plan): the way to a refused
// right, why a part stays on the PC, the switches of "Was darf dieses Gerät?" (device centre, settings), the card about
// the one-time raise and the warning for rights that act on the PC over Wi-Fi. Spread into en.ts like en-remote.ts.
export const enRights: Record<string, string> = {
  // ---- The way to a refused right (remote/grants.ts) ----
  "„{name}“": "“{name}”",
  "dieses Gerät": "this device",
  "Rechte bzw. Datenbereiche": "Rights or Data areas",
  "Am PC unter Geräte & Layouts → {device} → {section} freigeben.": "Enable it on the PC under Devices & layouts → {device} → {section}.",
  "Für dieses Gerät nicht freigegeben – am PC unter Geräte & Layouts → {device} → {section} freigeben.":
    "Not shared with this device – enable it on the PC under Devices & layouts → {device} → {section}.",
  "Ändern lässt sich das am PC unter Geräte & Layouts → {device} → Rechte bzw. Datenbereiche.":
    "You change this on the PC under Devices & layouts → {device} → Rights or Data areas.",
  "{reason}. {detail}": "{reason}. {detail}",
  "{name}: {reason}": "{name}: {reason}",
  "Nicht freigegeben": "Not shared",
  // ---- Why a widget stays on the PC ----
  "Dieser Teil bleibt am PC.": "This part stays on the PC.",
  // DEVELOPMENT MARKER (Android app plan): goes with pendingOnDevice at the integration.
  "Kommt mit diesem Update.": "Coming with this update.",
  // ---- The switches of the rights model (pairing dialog, device centre, settings, installer, setup) ----
  "Home-Assistant-Skripte und Szenen": "Home Assistant scripts and scenes",
  "Programme und Shortcuts starten": "Start programs and shortcuts",
  "Discord bedienen": "Control Discord",
  "KI-Freigaben": "AI approvals",
  "Musik, Lautstärke, Audiogerät, Sleep-Timer, Smart Home": "Music, volume, audio device, sleep timer, smart home",
  "Skripte und Szenen aus den Smart-Home-Kacheln": "Scripts and scenes from the smart home tiles",
  "Alle Shortcut-Arten, eigene Widgets, Spiele, Musik-Apps, Steam": "Every kind of shortcut, custom widgets, games, music apps, Steam",
  "Sperren, Bildschirme aus, Energie sparen, Ruhezustand, Abmelden, Neustart, Herunterfahren": "Lock, displays off, sleep, hibernate, sign out, restart, shut down",
  "Helligkeit, „Nicht stören“, Energiesparplan, OLED-Schutz, Küchentimer, Fensterwechsler": "Brightness, “Do not disturb”, power plan, OLED protection, kitchen timer, window switcher",
  "Mikrofon, Ton, Kanal beitreten oder verlassen": "Microphone, sound, join or leave a channel",
  "Anfragen von Claude Code und Codex annehmen oder ablehnen": "Allow or deny requests from Claude Code and Codex",
  "Im WLAN gehen Befehle und Pfade der Anfragen unverschlüsselt übers Netz – nur im eigenen Heimnetz, am sichersten per USB-Kabel mit der EmberDeck-App.":
    "Over Wi-Fi the commands and paths of the requests travel unencrypted – only in your own home network, safest over the USB cable with the EmberDeck app.",
  "Was darf dieses Gerät?": "What may this device do?",
  "Was darf ein neues Gerät?": "What may a new device do?",
  "Alles erlauben": "Allow everything",
  "Alles erlaubt": "Everything allowed",
  "Teilweise erlaubt": "Partly allowed",
  // ---- The one-time raise of the update (device centre) and the defaults (settings) ----
  "Handys und Tablets dürfen jetzt alles": "Phones and tablets may now do everything",
  "Mit diesem Update darf 1 gekoppeltes Gerät alles.": "With this update, 1 paired device may do everything.",
  "Mit diesem Update dürfen {n} gekoppelte Geräte alles.": "With this update, {n} paired devices may do everything.",
  "Einschränken: unter „Rechte“ des Geräts. Standard für neue Geräte: Einstellungen → Handy & Tablet.":
    "Restrict it under the device's “Rights”. Default for new devices: Settings → Phone & tablet.",
  "Zu den Rechten": "Go to rights",
  "Standardrechte für neue Geräte": "Default rights for new devices",
  "Das Kopplungsfenster am PC hakt diese Rechte vor; dort lässt sich vor dem Zulassen noch etwas abwählen. Gekoppelte Geräte änderst du unter Geräte & Layouts → Gerät → Rechte.":
    "The pairing window on the PC ticks these rights first; you can still untick something there before allowing. You change paired devices under Devices & layouts → device → Rights.",
  // ---- Device centre: sections, data areas, launching over Wi-Fi ----
  "Abschnitte": "Sections",
  "Noch ohne Wirkung: Mitteilungen bleiben in dieser Version am PC.": "No effect yet: notifications stay on the PC in this version.",
  "Im WLAN ist die Verbindung unverschlüsselt. Nur im eigenen Heimnetz einschalten.": "Over Wi-Fi the connection is unencrypted. Only turn this on in your own home network.",
  // ---- PC actions on the device ----
  "„{action}“ am PC ausgelöst.": "“{action}” triggered on the PC.",
};
