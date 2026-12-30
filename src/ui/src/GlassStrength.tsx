// How clear or milky the glass is: one choice for every screen that shows the Glass design. In the settings (Themes) below the
// design, and with a phone's or tablet's look when that one shows Glass.
import { useDeckActions, useProfile } from "./DeckContext";
import { glassStrengths } from "./design/interfaceDesign";
import { ChoiceChips } from "./dialogs/controls";
import "./locales/en-glass";
import { t } from "./i18n";
import { currentValues } from "./themes";
import type { GlassStrength } from "./types";

export function GlassStrengthChoice() {
  const { update } = useDeckActions();
  const { settings } = useProfile();
  // Solid cards have no glass to change (DesignChoice.tsx says so).
  if (settings.reducedTransparency || currentValues(settings).style === "flat") return null;
  const saved = settings.glassStrength, value = saved && Object.hasOwn(glassStrengths, saved) ? saved : "normal";
  return <div data-tour="glass-strength">
    <ChoiceChips<GlassStrength | "normal"> label={t("Glasstärke")} value={value} columns={4}
      options={[["clear", t("Klar")], ["normal", t("Normal")], ["frosted", t("Milchig")], ["dense", t("Dicht")]] as const}
      onChange={(next) => update((p) => { if (next === "normal") delete p.settings.glassStrength; else p.settings.glassStrength = next; })} />
    <p className="muted">{t("Wie viel vom Hintergrund durch Karten und Menüleiste scheint. Gilt überall, wo „Glass“ gewählt ist.")}</p>
  </div>;
}
