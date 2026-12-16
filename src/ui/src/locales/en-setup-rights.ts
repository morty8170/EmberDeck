// English texts of the setup's step "Was darf das Gerät?" (onboarding/RightsStep.tsx, onboarding/Setup.tsx): the rights of
// a newly paired phone or tablet, in the order of the rights model (the installer's rights page uses the same words).
// Loaded with the setup, not with the start (bundleBudget.ts): importing this module adds its texts to the catalog in
// en.ts (never replacing one there).
import { en } from "./en";

export const enSetupRights: Record<string, string> = {
  "Was darf das Gerät?": "What may the device do?",
  "Das gilt für jedes Gerät, das du neu koppelst. Nimm weg, was ein Gerät nicht dürfen soll.":
    "This applies to every device you pair from now on. Switch off what a device should not be allowed to do.",
  // The rights' names and details are in the start catalog (en-rights.ts: grants.ts rightLabels, rightDetails).
  "Alle Datenbereiche": "All data areas",
  "System, Medien, Wetter, Spiele, Smart Home, KI-Agenten, Kalender, Notizen, Fotos, Mitteilungen, Discord-Sprachkanal, Steam-Freunde, Fenster":
    "System, media, weather, games, smart home, AI agents, calendar, notes, photos, notifications, Discord voice channel, Steam friends, windows",
  "Die Rechte konnten nicht gelesen werden. Das Setup geht ohne Änderung weiter; später stellst du sie unter Einstellungen → Handy & Tablet → „Standardrechte für neue Geräte“ ein.":
    "The rights could not be read. The setup goes on without a change; you set them later under Settings → Phone & tablet → “Default rights for new devices”.",
  "Ohne „Bedienen“ kann ein neues Gerät das Dashboard nur ansehen.": "Without “Control” a new device can only look at the dashboard.",
  // The pairing dialog's sentence (RemotePairPrompt.cs) and the installer's rights page.
  "Im WLAN unverschlüsselt – nur im eigenen Heimnetz. Am sichersten per USB-Kabel mit der EmberDeck-App.":
    "Unencrypted over Wi-Fi – only in your own home network. Safest over the USB cable with the EmberDeck app.",
  "Du kannst das später ändern (Einstellungen → Handy & Tablet → „Standardrechte für neue Geräte“). Schon gekoppelte Geräte behalten ihre Rechte.":
    "You can change this later (Settings → Phone & tablet → “Default rights for new devices”). Devices you already paired keep their rights.",
};

for (const [german, english] of Object.entries(enSetupRights)) if (!(german in en)) en[german] = english;
