// The step "Theme wechseln" of a shortcut: the host asks, the panel changes its profile.
import { useEffect, useEffectEvent } from "react";
import { subscribe } from "../bridge";
import { useDeckActions, useProfile } from "../DeckContext";
import { t } from "../i18n";
import { available } from "../themePacks";
import { applyTheme, findTheme } from "../themes";
import { hostRole } from "../transport";

/** Takes the theme with this id like a tap on it in the settings; a deleted one, or one out of its season, is only named. */
export function useThemeStep() {
  const { settings } = useProfile();
  const { update, toast } = useDeckActions();
  const onTheme = useEffectEvent((id: string) => {
    const theme = findTheme(settings, id);
    if (!theme || !available(theme.values)) return toast(t("Dieses Theme gibt es gerade nicht."));
    update((p) => applyTheme(p.settings, theme.values));
  });
  useEffect(() => hostRole() === "panel" ? subscribe("theme", (asked) => onTheme(asked?.id ?? "")) : undefined, []);
}
