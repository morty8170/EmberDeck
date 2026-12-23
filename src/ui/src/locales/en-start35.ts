// English texts of the first setup since 0.35 (onboarding/*Step.tsx, Setup.tsx): how EmberDeck is used, which device, what
// it may do, the network, pairing, the device's pages. The words the setup shares with "Handy & Tablet" stand in that
// area's own catalogs. Loaded with the setup, not with the start (bundleBudget.ts): importing this module adds its texts
// to the catalog in en.ts (never replacing one there), and every module that shows one of them imports it.
import { en } from "./en";

export const enStart35: Record<string, string> = {
  "Dein Touch-Dashboard für Leistung, Musik, Spiele und Smart Home: auf einem kleinen Bildschirm, auf Handy oder Tablet.": "Your touch dashboard for performance, music, games and smart home: on a small screen, a phone or a tablet.",
  // How EmberDeck is used
  "Dein Dashboard auf Handy oder Tablet. Kein zweiter Monitor nötig.": "Your dashboard on a phone or tablet. No second monitor needed.",
  // Which device
  "Noch nicht sicher? Geh einfach weiter, EmberDeck fragt beim Koppeln noch einmal.": "Not sure yet? Just continue, EmberDeck asks again when you pair.",
  "Das Gerät muss im selben Heimnetz sein wie dieser PC.": "The device has to be on the same home network as this PC.",
  "Leg das USB-Kabel bereit. Gerade keins da? Die App kannst du auch später einrichten.": "Have the USB cable ready. None at hand? You can also set up the app later.",
  // What it may do
  "Das gilt für jedes Gerät, das du neu koppelst.": "This applies to every device you pair from now on.",
  // The network
  "Dein PC ist bereit": "Your PC is ready",
  "Handy und Tablet erreichen EmberDeck unter {address}.": "Phones and tablets reach EmberDeck at {address}.",
  // Pairing
  "Später geht es auch: „Handy & Tablet“ → „Gerät koppeln“.": "You can also do this later: “Phone & tablet” → “Pair a device”.",
  "Weiteres Gerät koppeln": "Pair another device",
  "Rechte änderst du jederzeit: Handy & Tablet → Gerät → Einstellungen → Rechte.": "Change its rights any time: Phone & tablet → device → Settings → Rights.",
  // The device's pages
  "Dein PC bekommt dieselben Seiten.": "Your PC gets the same pages.",
  "Später ziehst du unter „Handy & Tablet“ Widgets aus dem Regal auf die Seite. Hoch- und Querformat ordnen sich von selbst.":
    "Later you drag widgets from the shelf onto the page under “Phone & tablet”. Portrait and landscape arrange themselves.",
  // The screen
  "Windows ordnet den Touch einem anderen Bildschirm zu. Antippen landet dann dort.": "Windows maps the touch to another screen. Taps then land there.",
  // Keeping the screen on, the end
  "Auf dem gewählten Bildschirm, ohne ihn unsichtbar im Infobereich.": "On the chosen screen, or hidden in the notification area if it is missing.",
  "Wechselt von selbst, etwa zu Gaming, wenn ein Spiel läuft.": "Switches by itself, for example to Gaming while a game runs.",
  "Mehr Tipps": "More tips",
  "Prüfe kurz deine Auswahl. Tippe auf eine Antwort, um sie zu ändern.": "Check your answers. Tap one to change it.",
  "{names} und {n} weitere": "{names} and {n} more",
  "EmberDeck läuft im Infobereich. Das Symbol unten rechts öffnet es jederzeit.": "EmberDeck runs in the notification area. The icon at the bottom right opens it any time.",
  "EmberDeck aktualisiert sich nach einem kurzen Hinweis von selbst, nie während eines Spiels.": "EmberDeck updates itself after a short notice, never during a game.",
  "EmberDeck erinnert dich an neue Versionen. Installiert wird erst, wenn du es sagst.": "EmberDeck reminds you of new versions. They are installed only when you say so.",
};

for (const [german, english] of Object.entries(enStart35)) if (!(german in en)) en[german] = english;
