// English for the update card of a phone or tablet (remote/UpdateCard.tsx), loaded with it; the same rules as en.ts.
import { en } from "./en";

export const enDeviceUpdate: Record<string, string> = {
  "EmberDeck {version} ist bereit": "EmberDeck {version} is ready",
  "Das Update ist schon geladen. EmberDeck startet dabei kurz neu.": "The update is already downloaded. EmberDeck restarts briefly.",
  "Das Update ist schon geladen. Windows fragt danach am PC einmal nach.": "The update is already downloaded. Windows then asks once on the PC.",
  "Beim letzten Mal hat es nicht geklappt. Du kannst es noch einmal versuchen.": "It did not work last time. You can try it again.",
  "Beim letzten Mal hat es nicht geklappt. Windows fragt am PC nach: Bitte dort „Ja“ wählen.": "It did not work last time. Windows asks on the PC: please choose “Yes” there.",
  "Update nicht gestartet": "Update not started",
  "Jetzt installieren": "Install now",
  "EmberDeck erinnert dich morgen wieder.": "EmberDeck reminds you again tomorrow.",
};

for (const [german, english] of Object.entries(enDeviceUpdate)) if (!(german in en)) en[german] = english;
