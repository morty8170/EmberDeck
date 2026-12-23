// English texts of the 0.34 what's-new tour (onboarding/newsTour.ts, tours["0.34.0"]) and its short name in the list of
// earlier tours in Hilfe & Info. Loaded with the two parts that start such a tour and list them (onboarding/NewsSpotlight.tsx,
// onboarding/HelpPanel.tsx), not with the start: a phone never shows one (bundleBudget.ts). The release notes themselves
// (onboarding/whatsNew.ts) carry their English inline.
import { en } from "./en";

export const enWhatsNew34: Record<string, string> = {
  "Widget-Bibliothek mit Vorschau": "Widget library with a preview",
  "Die Bibliothek zeigt jedes Widget vor dem Hinzufügen live mit deinen Daten, in drei Größen. Bei der Uhr wählst du gleich eines der 14 Designs.":
    "The library shows every widget live with your own data before you add it, in three sizes. For the clock you pick one of 14 designs right there.",
  "Hardware-Details und Speedtest": "Hardware details and speed test",
  "Ein Tipp auf eine Zeile der Hardware-Karte öffnet die Details: die letzte Stunde, Takt und Temperatur und die Programme mit der größten Last. In der Netzwerk-Ansicht misst „Speedtest starten“ deinen Anschluss, nur auf deinen Tipp.":
    "A tap on a row of the hardware card opens its details: the last hour, clock and temperature and the programs with the highest load. In the network view, “Start speed test” measures your line, only when you tap it.",
  "Standby zum Gestalten": "Design your Standby",
  "Unter Feste Seiten → Standby wählst du eine Vorlage mit Live-Vorschau: Klassisch, Nachttisch, Uhr + Wetter, Info-Wand, Minimal OLED oder Fotorahmen. „Anpassen“ öffnet sie im Layout-Editor.":
    "Under Fixed pages → Standby you choose a template with a live preview: Classic, Bedside, Clock + weather, Info wall, Minimal OLED or Photo frame. “Customise” opens it in the layout editor.",
  "Unterwegs über Tailscale (optional)": "On the road via Tailscale (optional)",
  "Unter Handy & Tablet erreichen gekoppelte Geräte EmberDeck auch außerhalb deines WLANs, über dein eigenes Tailscale. Standardmäßig aus; Tailscale richtest du selbst ein. Bisher nur mit automatischen Tests geprüft.":
    "Under Phone & tablet, paired devices reach EmberDeck outside your Wi-Fi too, through your own Tailscale. Off by default; you set Tailscale up yourself. So far checked with automated tests only.",
  "Bibliothek, Hardware und unterwegs": "Library, hardware and on the road",
};

for (const [german, english] of Object.entries(enWhatsNew34)) if (!(german in en)) en[german] = english;
