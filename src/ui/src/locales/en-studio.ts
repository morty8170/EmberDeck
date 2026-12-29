// English for the "Phone & tablet" studio (devices/studio/), which only the PC loads. Loaded with it, not with the start
// (bundleBudget.ts): importing this module adds its texts to the catalog in en.ts (never replacing one there), and every
// module that shows one of them imports it (src/i18n.test.ts checks that).
import { en } from "./en";

export const enStudio: Record<string, string> = {
  "Kopple zuerst ein Handy oder Tablet. Dann kannst du seine Shortcuts hier ändern.": "Pair a phone or tablet first. Then you can change its shortcuts here.",
  // ---- Top bar ----
  "Was möchtest du tun?": "What would you like to do?",
  "Gestalten": "Design",
  "Zum Ausprobieren": "To try things out",
  // ---- The shelf's last board and the menu of the chosen card ----
  "Mehr": "More",
  // ---- The device and its sides ----
  "Anordnung von „{name}“": "Arrangement of “{name}”",
  "Vorschau von „{name}“": "Preview of “{name}”",
  "Lage des Geräts": "How the device is held",
  "Ordnet sich von selbst": "Arranges itself",
  "Auf dieser Seite liegt zu viel, um sich von selbst zu ordnen.": "There is too much on this page to arrange itself.",
  "Das Querformat ordnest du ab jetzt selbst an.": "You arrange landscape yourself from now on.",
  "Das Hochformat ordnest du ab jetzt selbst an.": "You arrange portrait yourself from now on.",
  // ---- The chosen card ----
  "Hier siehst du jede Änderung sofort.": "You see every change here at once.",
  "Tippe auf eine Karte oder zieh ein Widget auf das Gerät.": "Tap a card or drag a widget onto the device.",
  "Dafür ist auf dieser Seite kein Platz.": "There is no room for that on this page.",
  // ---- Arranging by hand and with the keyboard ----
  "{name}, {size}, Platz {v} von {count}": "{name}, {size}, {v} of {count}",
  "{w} × {h}": "{w} × {h}",
  "{w} mal {h} Felder": "{w} by {h} cells",
  "Pfeiltasten verschieben, Umschalt und Pfeiltasten ändern die Größe, Eingabe öffnet die Einstellungen, Entf entfernt.": "Arrow keys move it, Shift and arrow keys resize it, Enter opens its settings, Delete removes it.",
  "{name}: {size}": "{name}: {size}",
  "{name}: Spalte {x}, Zeile {y}": "{name}: column {x}, row {y}",
  "Dort ist kein Platz.": "There is no room there.",
  "„{name}“ kann hier nicht größer werden.": "“{name}” cannot get any larger here.",
  "„{name}“ kann nicht kleiner werden.": "“{name}” cannot get any smaller.",
  "Hier loslassen entfernt „{name}“": "Drop here to remove “{name}”",
  "Hier ist kein Platz": "No room here",
  "Zieh ein Widget hierher oder tippe links auf eins.": "Drag a widget here or tap one on the left.",
  // ---- Messages ----
  "Seitdem hast du schon etwas anderes geändert. „Rückgängig“ oben rechts geht Schritt für Schritt zurück.": "You have changed something else since then. “Undo” at the top right goes back step by step.",
  "Beende erst das Bearbeiten am PC mit „Fertig“.": "First finish editing on the PC with “Done”.",
  "Dieses Handy hat jetzt eine eigene Anordnung. Dein PC bleibt, wie er ist.": "This phone now has its own arrangement. Your PC stays as it is.",
  "Dieses Tablet hat jetzt eine eigene Anordnung. Dein PC bleibt, wie er ist.": "This tablet now has its own arrangement. Your PC stays as it is.",
  "Das Gerät zeigt wieder die Seiten vom PC. Die Änderung wurde nicht übernommen.": "The device shows the PC's pages again. The change was not applied.",
  "Alle Seiten sind voll. Entferne zuerst etwas.": "All pages are full. Remove something first.",
  "Hier war kein Platz. „{name}“ liegt auf einer neuen Seite.": "There was no room here. “{name}” is on a new page.",
  "Hier war kein Platz. „{name}“ liegt auf „{page}“.": "There was no room here. “{name}” is on “{page}”.",
  "„{size}“ hat auf dieser Seite keinen Platz.": "There is no room for “{size}” on this page.",
  "„{name}“ liegt jetzt auf „{page}“.": "“{name}” is now on “{page}”.",
  "Mehr Seiten sind nicht möglich.": "No more pages are possible.",
  "Auf „{page}“ ist kein Platz für „{name}“.": "There is no room for “{name}” on “{page}”.",
  "Alles ist wieder wie beim Öffnen.": "Everything is as it was when you opened this.",
  // ---- Pages ----
  "Seite „{name}“": "Page “{name}”",
  "„{name}“ ist jetzt leer.": "“{name}” is empty now.",
  "Seite „{name}“ gelöscht.": "Page “{name}” deleted.",
  "„{name}“ ist aufgeräumt.": "“{name}” is tidied up.",
  "Auf dieser Seite liegt zu viel, um sie neu zu ordnen.": "There is too much on this page to rearrange it.",
  // ---- Notes ----
  "Das Update hat die Queransicht von „{name}“ neu angeordnet. Das Hochformat ist gleich geblieben.": "The update rearranged “{name}” in landscape. Portrait stayed the same.",
  "Das Update hat die Queransicht von {n} Seiten neu angeordnet. Das Hochformat ist gleich geblieben.": "The update rearranged {n} pages in landscape. Portrait stayed the same.",
  "Die Queransicht ist wieder wie vor dem Update.": "The landscape view is as it was before the update.",
  "Diese Anordnung gilt für {n} Geräte.": "This arrangement is used by {n} devices.",
  "Nur für dieses Gerät": "Only for this device",
  "Im Hochformat passt „{name}“ nicht auf „{page}“.": "In portrait, “{name}” does not fit on “{page}”.",
  "Im Hochformat passen {n} Widgets nicht auf „{page}“: {names}.": "In portrait, {n} widgets do not fit on “{page}”: {names}.",
  "Entferne dort ein Widget oder verschiebe eines auf eine andere Seite.": "Remove a widget there or move one to another page.",
  "Platz machen": "Make room",
  "Auf eine neue Seite": "Move to a new page",
  "Im Hochformat hat jetzt alles Platz.": "Everything has room in portrait now.",
  // ---- Settings half ----
  "Aussehen, Standby und Rechte stellst du hier ein, sobald dein Handy oder Tablet gekoppelt ist.": "You set the look, standby and rights here once your phone or tablet is paired.",
};

for (const [german, english] of Object.entries(enStudio)) if (!(german in en)) en[german] = english;
