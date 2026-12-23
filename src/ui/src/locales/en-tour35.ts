// English texts of the tour through "Handy & Tablet" since 0.35: the chapter (onboarding/tourChapters.ts) and the steps of the
// 0.31 what's-new tour that lead there (onboarding/newsTour.ts). Loaded with the tour and the help, not with the start (like
// en-tours34.ts); the tour the setup offers has nothing else that brings them.
import { en } from "./en";

export const enTour35: Record<string, string> = {
  "Koppeln, Widgets, Größe, Seiten und Rechte.": "Pairing, widgets, size, pages and rights.",
  "Handy oder Tablet koppeln": "Pair a phone or tablet",
  "Deine Geräte stehen hier oben, ein Tipp wechselt zwischen ihnen. Mit dem Plus koppelst du ein weiteres.":
    "Your devices are up here. Tap one to switch to it, or tap the plus to pair another.",
  "Hier koppelst du dein Handy oder Tablet. Bis dahin kannst du alles an einem Beispiel ausprobieren.":
    "Here you pair your phone or tablet. Until then you can try everything out on an example.",
  "Widgets aufs Gerät ziehen": "Drag widgets onto the device",
  "Im Regal liegen alle Widgets. Zieh eines auf das Gerät oder tippe es an, die anderen Karten machen Platz.":
    "The shelf holds every widget. Drag one onto the device or tap it, and the other cards make room.",
  "Karte wählen, Größe ändern": "Choose a card, change its size",
  "Tippe auf dem Gerät eine Karte an. Hier unten machst du sie klein, mittel oder groß.":
    "Tap a card on the device. Down here you make it small, medium or large.",
  "Hoch und quer": "Portrait and landscape",
  "Hier drehst du das Gerät. Du ordnest nur eine Ausrichtung, die andere ordnet sich von selbst.":
    "Here you turn the device. You only arrange one orientation; the other one arranges itself.",
  "Ein Tipp zeigt eine Seite, das Plus darunter fügt eine hinzu. Zum Sortieren ziehst du sie nach oben oder unten.":
    "Tap a page to show it, or the plus below to add one. To sort them, drag a page up or down.",
  "Einstellungen und Rechte": "Settings and rights",
  "Aussehen, Standby, Rechte und Layout des Geräts stehen hier an einem Ort. Unter „Rechte“ legst du fest, was es darf.":
    "The device's look, standby, rights and layout are here in one place. Under “Rights” you decide what it may do.",
  "Ist ein Gerät gekoppelt, stehen hier Aussehen, Standby, Rechte und Layout an einem Ort. Unter „Rechte“ legst du dann fest, was es darf.":
    "Once a device is paired, its look, standby, rights and layout are here in one place. Under “Rights” you then decide what it may do.",
  // The chapter "Aussehen" with "Handy & Tablet" alone: that window has no menu bar.
  "Tippe oben rechts auf das Zahnrad.": "Tap the gear at the top right.",
  // What's new in 0.31: the direct controls
  "Auf dem Handy bedienst du die Karten direkt. Tippe auf das Cover, ziehe auf einer Lampe oder drehe den Timerring. „+N“ zeigt weitere Einträge. Unter „Aussehen“ → „Mehr anzeigen“ wählst du die „Bedienung“. Auf Tablets kannst du dort auch die Audio-Insel einschalten.":
    "On your phone, tap the cover, drag on a light or turn the timer ring. “+N” shows more entries. Choose “Controls” under “Look” → “Show more”. On tablets you can also turn on the audio island there.",
  "Auf dem Handy bedienst du die Karten direkt. Tippe auf das Cover, ziehe auf einer Lampe oder drehe den Timerring. „+N“ zeigt weitere Einträge. Nach dem Koppeln findest du unter „Aussehen“ → „Mehr anzeigen“ die „Bedienung“ und bei Tablets auch die Audio-Insel.":
    "On your phone, tap the cover, drag on a light or turn the timer ring. “+N” shows more entries. After pairing, open “Look” → “Show more” to choose “Controls”. Tablets also have an audio island option.",
};

for (const [german, english] of Object.entries(enTour35)) if (!(german in en)) en[german] = english;
