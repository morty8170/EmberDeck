// English texts of the power plans' buttons on phones and tablets (widgets/powerPlanNames.ts). Loaded with them, not with the
// start (bundleBudget.ts): importing this module adds its texts to the catalog in en.ts (never replacing one there).
import { en } from "./en";

export const enPowerPlan: Record<string, string> = {
  "Passt sich dem Bedarf an": "Adapts to what you do",
  "Weniger Strom, weniger Tempo": "Less power, less speed",
  "Mehr Tempo, mehr Strom": "More speed, more power",
  "Immer volles Tempo": "Always at full speed",
};

for (const [german, english] of Object.entries(enPowerPlan)) if (!(german in en)) en[german] = english;
