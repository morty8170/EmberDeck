// English texts of a phone's rights (rulings R42, R43, R44; rights model of the Android app plan): the way to a refused
// right, why a part stays on the PC, the switches of the rights model (a device's settings, the defaults), the card about
// the one-time raise and the warning for rights that act on the PC over Wi-Fi. Spread into en.ts like en-remote.ts.
export const enRights: Record<string, string> = {
  // ---- The way to a refused right (remote/grants.ts) ----
  "„{name}“": "“{name}”",
  "dieses Gerät": "this device",
  "Am PC unter Handy & Tablet → {device} → Einstellungen → {section} freigeben.": "Enable it on the PC under Phone & tablet → {device} → Settings → {section}.",
  "Für dieses Gerät nicht freigegeben – am PC unter Handy & Tablet → {device} → Einstellungen → {section} freigeben.":
    "Not shared with this device – enable it on the PC under Phone & tablet → {device} → Settings → {section}.",
  "Ändern lässt sich das am PC unter Handy & Tablet → {device} → Einstellungen → Rechte.":
    "You can change this on the PC under Phone & tablet → {device} → Settings → Rights.",
  "{reason}. {detail}": "{reason}. {detail}",
  "{name}: {reason}": "{name}: {reason}",
  "Nicht freigegeben": "Not shared",
  // ---- Why a widget stays on the PC ----
  "Dieser Teil bleibt am PC.": "This part stays on the PC.",
  "Diese Karte bleibt am PC.": "This card stays on the PC.",
  // ---- The switches of the rights model (pairing dialog, a device's settings, the defaults, installer, setup) ----
  "Home-Assistant-Skripte und Szenen": "Home Assistant scripts and scenes",
  "Programme und Shortcuts starten": "Start programs and shortcuts",
  "Discord bedienen": "Control Discord",
  "KI-Freigaben": "AI approvals",
  "Dateien an den PC senden": "Send files to the PC",
  "Musik, Lautstärke, Audiogerät, Sleep-Timer, Smart Home, Aufgaben und Notizen": "Music, volume, audio device, sleep timer, smart home, tasks and notes",
  "Skripte und Szenen aus den Smart-Home-Kacheln": "Scripts and scenes from the smart home tiles",
  "Alle Shortcut-Arten, eigene Widgets, Spiele, Musik-Apps, Steam": "Every kind of shortcut, custom widgets, games, music apps, Steam",
  "Sperren, Energie sparen, Abmelden, Neustart, Herunterfahren, EmberDeck aktualisieren": "Lock, displays off, sleep, hibernate, sign out, restart, shut down, update EmberDeck",
  "Helligkeit, „Nicht stören“, Energiesparplan, OLED-Schutz, Küchentimer, Fensterwechsler, HDR, Aufnahme": "Brightness, “Do not disturb”, power plan, OLED protection, kitchen timer, window switcher, HDR, capture",
  "Mikrofon, Ton, Server und Sprachkanäle ansehen, beitreten oder verlassen": "Microphone, sound, browse servers and voice channels, join or leave",
  "Anfragen von Claude Code und Codex annehmen oder ablehnen": "Allow or deny requests from Claude Code and Codex",
  "Fotos und andere Dateien in einen eigenen Ordner": "Photos and other files into a folder of their own",
  "Im WLAN gehen Befehle und Pfade der Anfragen unverschlüsselt übers Netz – nur im eigenen Heimnetz, am sichersten per USB-Kabel mit der EmberDeck-App.":
    "Over Wi-Fi the commands and paths of the requests travel unencrypted – only on your own home network, safest over the USB cable with the EmberDeck app.",
  "Was darf dieses Gerät?": "What may this device do?",
  "Was darf ein neues Gerät?": "What may a new device do?",
  "Alles erlauben": "Allow everything",
  "Alles erlaubt": "Everything allowed",
  "Teilweise erlaubt": "Partly allowed",
  // ---- The one-time raise of the update (devices/RaisedNotice.tsx) and the defaults (settings) ----
  "Handys und Tablets dürfen jetzt alles": "Phones and tablets may now do everything",
  "Mit diesem Update darf 1 gekoppeltes Gerät alles.": "With this update, 1 paired device may do everything.",
  "Mit diesem Update dürfen {n} gekoppelte Geräte alles.": "With this update, {n} paired devices may do everything.",
  "Einschränken: unter „Rechte“ des Geräts. Standard für neue Geräte: Einstellungen → Handy & Tablet.":
    "Restrict it under the device's “Rights”. Default for new devices: Settings → Phone & tablet.",
  "Zu den Rechten": "Go to rights",
  "Standardrechte für neue Geräte": "Default rights for new devices",
  // ---- Beside the switch that lets a device's app connect over Wi-Fi (devices/UsbSection.tsx) ----
  "Im WLAN ist die Verbindung unverschlüsselt. Nur im eigenen Heimnetz einschalten.": "Over Wi-Fi the connection is unencrypted. Only use it on your own home network.",
  // ---- PC actions on the device ----
  "„{action}“ am PC ausgelöst.": "“{action}” triggered on the PC.",
};
