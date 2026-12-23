// English texts of the setup's step "Was darf das Gerät?" (onboarding/RightsStep.tsx, onboarding/Setup.tsx): the rights of
// a newly paired phone or tablet, in the order of the rights model (the installer's rights page uses the same words).
// Loaded with the setup, not with the start (bundleBudget.ts): importing this module adds its texts to the catalog in
// en.ts (never replacing one there).
import { en } from "./en";

export const enSetupRights: Record<string, string> = {
  "Was darf das Gerät?": "What may the device do?",
  // The rights' names and details are in the start catalog (en-rights.ts: grants.ts rightLabels, rightDetails).
  "Die Rechte konnten nicht gelesen werden. Das Setup geht ohne Änderung weiter; später stellst du sie unter Einstellungen → Handy & Tablet → „Standardrechte für neue Geräte“ ein.":
    "The rights could not be read. The setup continues without changing them; you can set them later under Settings → Phone & tablet → “Default rights for new devices”.",
  "Du kannst das später ändern (Einstellungen → Handy & Tablet → „Standardrechte für neue Geräte“). Schon gekoppelte Geräte behalten ihre Rechte.":
    "You can change this later (Settings → Phone & tablet → “Default rights for new devices”). Devices you already paired keep their rights.",
};

for (const [german, english] of Object.entries(enSetupRights)) if (!(german in en)) en[german] = english;
