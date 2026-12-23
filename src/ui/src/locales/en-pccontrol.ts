// English texts of "PC-Steuerung" on the phone (Android app plan, lane L8a): brightness, "Nicht stören", power plan, OLED
// protection, kitchen timer and window switcher on a device. Spread into en.ts like en-rights.ts.
export const enPcControl: Record<string, string> = {
  // The brightness tile of the PC controls (widgets/Brightness.tsx).
  "Kein Monitor": "No monitor",
  "Nicht einstellbar": "Not adjustable",
  "Fest": "Fixed",
  "Hauptmonitor": "Main monitor",
  "Helligkeit {state}, für jeden Monitor einstellen": "Brightness {state}, set it for each monitor",
  "Helligkeit von {name}": "Brightness of {name}",
  "Dieser Monitor lässt die Helligkeit nicht per DDC/CI einstellen.": "This monitor does not let its brightness be set over DDC/CI.",
  // OLED protection on a phone or tablet (widgets/Controls.tsx).
  "Läuft am PC": "Running on the PC",
  "Läuft auf {display}": "Running on {display}",
  "Ziel am PC wählen": "Choose target on PC",
  "Kein Ziel": "No target",
  "OLED-Schutz am PC eingeschaltet.": "OLED protection switched on at the PC.",
  "OLED-Schutz am PC beendet.": "OLED protection ended at the PC.",
  // The window switcher on a phone or tablet (extraWidgets.tsx).
  "„{title}“ am PC nach vorne geholt.": "Brought “{title}” to the front on the PC.",
  "Alle {count} Fenster zeigen, {more} weitere": "Show all {count} windows, {more} more",
};
