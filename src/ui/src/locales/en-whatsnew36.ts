// English texts of the 0.36 what's-new tour (onboarding/newsTour.ts, tours["0.36.0"]) and its short name in the list of earlier
// tours. Loaded like en-whatsnew35.ts. The release notes themselves (onboarding/whatsNew.ts) carry their English inline.
import { en } from "./en";

export const enWhatsNew36: Record<string, string> = {
  "Drei neue Widgets": "Three new widgets",
  "„Aufnahme“, „HDR“ und „Vom Handy“ kommen erst auf dein Dashboard, wenn du sie hier hinzufügst. Hierher führt Einstellungen → Layout anpassen.":
    "“Capture”, “HDR” and “From your phone” come onto your dashboard only when you add them here. Settings → Customise layout leads here.",
  "Shortcuts auf dem Dashboard bauen": "Build shortcuts on the dashboard",
  "Drück lange auf die Karte, tippe auf „Shortcuts bearbeiten“ und wähle, was ein Knopf tun soll. Deine eigenen Widgets bearbeitest du genauso.":
    "Hold the card, tap “Edit shortcuts” and choose what a button should do. You edit your own widgets the same way.",
  "Unter Einstellungen → Layout anpassen hat die Karte „Shortcuts“ einen Stift. Tippe darauf und wähle, was ein Knopf tun soll. Noch keine Karte? Füge sie dort hinzu.":
    "Under Settings → Customise layout, the “Shortcuts” card has a pencil. Tap it and choose what a button should do. No card yet? Add it there.",
  "Der Mixer zeigt, was du hörst": "The mixer shows what you hear",
  "Er zeigt nur noch dein Spiel und Apps, die gerade Ton machen. Mit diesem Knopf bestimmst du, welche immer da ist und welche nie.":
    "It now shows only your game and apps that are making sound. With this button you choose which one is always there and which never is.",
  "Er zeigt nur noch dein Spiel und Apps, die gerade Ton machen. Welche immer da ist und welche nie, bestimmst du oben rechts auf der Karte oder in ihren Einstellungen.":
    "It now shows only your game and apps that are making sound. You choose which one is always there and which never is at the top right of the card or in its settings.",
  "Aufnahme einstellen": "Set up captures",
  "Hier wählst du Ordner und Tastenkürzel. Auf Wunsch speichert ein Tipp auch die letzten Sekunden als Clip, wenn dein PC das kann. Das ist aus, bis du es einschaltest.":
    "Here you choose the folder and the keyboard shortcut. One tap can also save the last seconds as a clip, if your PC supports it. That is off until you switch it on.",
  "Fotos und Mitteilungen vom Handy": "Photos and notifications from your phone",
  "Hier erlaubst du einem Gerät, Dateien zu senden, und einem Android-Handy, Mitteilungen zu zeigen. Am Handy steht „An den PC senden“ unten links im Menü.":
    "Here you allow a device to send files, and an Android phone to show its notifications. On the phone, “Send to the PC” is in the menu at the bottom left.",
  "Ist ein Handy gekoppelt, erlaubst du ihm hier, Fotos und Dateien an den PC zu senden. Ein Android-Handy kann auch seine Mitteilungen am PC zeigen.":
    "Once a phone is paired, you allow it here to send photos and files to the PC. An Android phone can also show its notifications on the PC.",
  "iPhone und iPad: QR-Code fotografieren": "iPhone and iPad: photograph the QR code",
  "Hier koppelst du neue Geräte. Auf iPhone und iPad fotografierst du in EmberDeck einfach den QR-Code am PC. Abtippen geht weiter.":
    "Here you pair new devices. On an iPhone or iPad, just photograph the QR code on the PC in EmberDeck. Typing it still works.",
  // Before EmberDeck is removed (onboarding/HelpPanel.tsx).
  "Screenshots und Clips bleiben in ihren Ordnern.": "Screenshots and clips stay in their folders.",
  "Vom Handy, Aufnahme und Shortcuts": "From your phone, capture and shortcuts",
};

for (const [german, english] of Object.entries(enWhatsNew36)) if (!(german in en)) en[german] = english;
