// English texts of the Home-Schalter's direct controls on phones and tablets (lane L9h, widgets/HomeDirect.tsx). Loaded
// with that part, not with the start (bundleBudget.ts): importing this module adds its texts to the catalog in en.ts
// (never replacing one there). The same rules apply (src/i18n.test.ts imports it as well).
import { en } from "./en";

export const enDirectL9h: Record<string, string> = {
  // The tap of a tile (its button's name).
  "{name} schalten": "Switch {name}",
  "{name} starten": "Start {name}",
  "{name} öffnen oder schließen": "Open or close {name}",
  "{name} abspielen oder pausieren": "Play or pause {name}",
  "{name} (nur Anzeige)": "{name} (view only)",
  // The value dragged on a tile (its slider's name and spoken value).
  "Helligkeit {name}": "{name} brightness",
  "Stufe {name}": "{name} speed",
  "Position {name}": "{name} position",
  "Lautstärke {name}": "{name} volume",
  "{v} Prozent": "{v} percent",
  "{v} %": "{v}%",
  // The long press's screen-reader button and the one-time hint.
  "Details zu {name}": "Details for {name}",
  "Ziehen stellt den Wert ein, lange drücken zeigt Details.": "Drag to set the value, hold for details.",
};

for (const [german, english] of Object.entries(enDirectL9h)) if (!(german in en)) en[german] = english;
