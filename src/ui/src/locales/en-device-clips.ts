// English texts of the switch for clips on a phone or tablet (capture/DeviceClips.tsx). Loaded with it, not with the page (bundleBudget.ts):
// importing this module adds its texts to the catalog in en.ts (never replacing one there).
import { en } from "./en";

export const enDeviceClips: Record<string, string> = {
  "Clips einschalten": "Switch on clips", "Clips einschalten?": "Switch on clips?", "Clips ausschalten?": "Switch off clips?",
  "die letzte Minute": "the last minute", "die letzten {length}": "the last {length}",
  "Der PC hält dann {last} bereit, immer oder nur in Spielen, wie du es am PC gewählt hast.": "The PC then keeps {last} ready, always or only in games, as you chose on the PC.",
  "Der PC hält dann nichts mehr bereit. Du kannst sie hier wieder einschalten.": "The PC then keeps nothing ready any more. You can switch them on again here.",
  "Clips sind an. Zum Ausschalten hältst du die Clip-Taste gedrückt.": "Clips are on. To switch them off, hold the clip key.",
  "Das geht nur am PC.": "That only works on the PC.",
  "Ein Clip ist ein Video von dem, was am PC gerade passiert ist. Der PC hält dafür {last} bereit und speichert sie, wenn du tippst. Das erste Ja dazu gibst du am PC.": "A clip is a video of what has just happened on the PC. For that the PC keeps {last} ready and saves them when you tap. You give the first yes on the PC.",
  "Beim letzten Einschalten ist EmberDeck abgestürzt. Deshalb schaltest du Clips am PC wieder ein.": "EmberDeck crashed the last time they were switched on. So you switch clips on again on the PC.",
  "So geht es am PC": "How to do it on the PC",
  "Öffne am PC in EmberDeck „Einstellungen“ und dort „Aufnahme“.": "On the PC, open “Settings” in EmberDeck, then “Capture”.",
  "Wähle bei „Letzte Sekunden bereithalten“: „Nur in Spielen“ oder „Immer“.": "Under “Keep the last seconds ready”, choose “Only in games” or “Always”.",
  "Oder lass den PC fragen: Dann steht die Frage dort auf dem Dashboard.": "Or let the PC ask: the question then appears there on the dashboard.",
  "Am PC fragen": "Ask on the PC", "Nochmal fragen": "Ask again",
  "Antworte am PC. Ist dort noch etwas offen, kommt die Frage danach.": "Answer on the PC. If something is still open there, the question comes after it.",
  "Der PC fragt schon. Antworte dort.": "The PC is already asking. Answer there.", "Am PC kam kein Ja. Frag in ein paar Minuten noch einmal.": "There was no yes on the PC. Ask again in a few minutes.",
  "EmberDeck ist am PC gerade nicht zu sehen. Öffne es dort, oder nimm den Weg oben.": "EmberDeck cannot be seen on the PC right now. Open it there, or use the way above.",
};

for (const [german, english] of Object.entries(enDeviceClips)) if (!(german in en)) en[german] = english;
