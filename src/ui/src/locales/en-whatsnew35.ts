// English texts of the 0.35 what's-new tour (onboarding/newsTour.ts, tours["0.35.0"]), its short name in the list of earlier
// tours, and the question about the design on the card before it (onboarding/NewsSpotlight.tsx). Loaded like
// en-whatsnew34.ts. The release notes themselves (onboarding/whatsNew.ts) carry their English inline.
import { en } from "./en";

export const enWhatsNew35: Record<string, string> = {
  "EmberDeck gibt es jetzt in zwei Designs. Dein Layout, deine Farben und deine Einstellungen bleiben, wie sie sind.":
    "EmberDeck now comes in two designs. Your layout, your colours and your settings stay as they are.",
  "Welches Design gefällt dir?": "Which design do you like?",
  "Ein Tipp zeigt es sofort. Ändern kannst du es jederzeit unter Einstellungen → Aussehen → Themes.":
    "A tap shows it at once. You can change it any time under Settings → Look → Themes.",
  "Es gilt auch auf Handy und Tablet, solange ein Gerät kein eigenes Design hat.":
    "It also applies to phones and tablets, unless a device has a design of its own.",
  "Classic oder Glass": "Classic or Glass",
  "Hier wechselst du das Design, wann du willst. Theme und Farben bleiben, wie du sie gewählt hast.":
    "Here you switch the design whenever you like. Your theme and colours stay the way you chose them.",
  "Einstellungen, klarer gegliedert": "Settings, better organised",
  "Erst die Gruppe, dann der Bereich. Öffnest du die Einstellungen innerhalb von fünf Minuten wieder, bist du an derselben Stelle.":
    "First the group, then the section. Open the settings again within five minutes and you are back at the same place.",
  "Karten anpassen und tauschen": "Fit and swap cards",
  "Tippst du beim Bearbeiten eine Karte an, stellst du sie gleich daneben ein. Zieh eine auf die Mitte einer anderen, und beide tauschen den Platz. Am runden Griff änderst du die Größe.":
    "Tap a card while editing, and you set it up right beside it. Drag one onto the middle of another, and the two change places. The round grip changes its size.",
  "Handy & Tablet, ganz neu": "Phone & tablet, all new",
  "Zieh Widgets aus dem Regal auf dein Gerät oder tippe sie an. Hoch und quer passen von selbst, gespeichert wird sofort.":
    "Drag widgets from the shelf onto your device, or tap them. Portrait and landscape fit by themselves, and everything is saved at once.",
  "Alles zum Gerät an einem Ort": "Everything about a device in one place",
  "Aussehen, Standby, Rechte und Layout stellst du jetzt hier ein. Das Gerät daneben zeigt jede Änderung sofort.":
    "You now set look, standby, rights and layout here. The device beside it shows every change at once.",
  "Ist ein Gerät gekoppelt, stellst du hier Aussehen, Standby, Rechte und Layout ein. Daneben siehst du jede Änderung sofort.":
    "Once a device is paired, you set its look, standby, rights and layout here. You see every change beside it at once.",
  "Android: einmal Kabel, dann WLAN": "Android: cable once, then Wi-Fi",
  "Hier koppelst du Geräte und öffnest „Handy & Tablet“ wieder. Android bekommt die App einmal per USB-Kabel und läuft danach auch über WLAN.":
    "Here you pair devices and open “Phone & tablet” again. Android gets the app once over a USB cable and then also works over Wi-Fi.",
  "Designs, Karten und Geräte": "Designs, cards and devices",
};

for (const [german, english] of Object.entries(enWhatsNew35)) if (!(german in en)) en[german] = english;
