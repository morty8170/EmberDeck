// English texts of a phone's rights (rulings R42, R43, R44): the way to a refused right, why a widget stays on the PC,
// the device sheet's rights, the device centre's "PC-Aktionen" and the warning for "Programme starten" over Wi-Fi.
// Spread into en.ts like en-remote.ts.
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
  "Der Küchentimer läuft und klingelt am PC.": "The kitchen timer runs and rings on the PC.",
  "Der Fensterwechsler holt Fenster am PC nach vorne.": "The window switcher brings windows to the front on the PC.",
  "Eigene Widgets bleiben am PC: Sie können Adressen, Programme und Tastenkürzel enthalten.": "Custom widgets stay on the PC: they can contain addresses, programs and key combinations.",
  "Helligkeit, OLED-Schutz und „Nicht stören“ gehören zum PC.": "Brightness, OLED protection and “Do not disturb” belong to the PC.",
  "Der OLED-Schutz schaltet nur Monitore des PCs schwarz.": "OLED protection only blacks out the PC's monitors.",
  "„Nicht stören“ gilt für die Mitteilungen am PC.": "“Do not disturb” applies to the notifications on the PC.",
  "Den Energiesparplan wechselst du am PC.": "You switch the power plan on the PC.",
  "Die Nutzungslimits deiner KI-Konten bleiben aus Datenschutzgründen am PC.": "The usage limits of your AI accounts stay on the PC for privacy.",
  "Mitteilungen bleiben in dieser Version am PC, weil sie Persönliches enthalten können.": "Notifications stay on the PC in this version because they can contain personal details.",
  "Steam-Freunde bleiben aus Datenschutzgründen am PC.": "Steam friends stay on the PC for privacy.",
  "Dieser Teil bleibt am PC.": "This part stays on the PC.",
  // ---- Device centre: sections, "PC-Aktionen", data areas, launching over Wi-Fi ----
  "Abschnitte": "Sections",
  "Sperren, Bildschirme aus, Energiesparen, Ruhezustand, Abmelden, Neu starten und Herunterfahren vom Gerät aus – jeweils mit Rückfrage am Gerät (außer „Bildschirme aus“). Am PC erscheint eine Mitteilung.":
    "Lock, displays off, sleep, hibernate, sign out, restart and shut down from the device – each asked first on the device (except “Displays off”). A notice appears on the PC.",
  "Braucht mindestens „Bedienen“.": "Needs “Control” at least.",
  "Noch ohne Wirkung: Mitteilungen bleiben in dieser Version am PC.": "No effect yet: notifications stay on the PC in this version.",
  "Im WLAN ist die Verbindung unverschlüsselt. Nur im eigenen Heimnetz einschalten.": "Over Wi-Fi the connection is unencrypted. Only turn this on in your own home network.",
  // ---- PC actions on the device ----
  "„{action}“ am PC ausgelöst.": "“{action}” triggered on the PC.",
};
