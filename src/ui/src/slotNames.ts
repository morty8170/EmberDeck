// Profile names the host gives by itself follow the interface language; names people typed stay as they are.
import { t } from "./i18n";

/** "Mein Profil" (the first profile), "Aktives Profil" and "Profil 2" (a profile list rebuilt after damage) are host
 *  defaults (ProfileSlots.cs) and are shown translated; anything else is the person's own name. */
export function displaySlotName(slot: { id: string; name: string }): string {
  if (slot.id === "main" && slot.name === "Mein Profil") return t("Mein Profil");
  if (slot.name === "Aktives Profil") return t("Aktives Profil");
  const numbered = /^Profil (\d+)$/.exec(slot.name);
  return numbered ? t("Profil {n}", { n: numbered[1] }) : slot.name;
}
