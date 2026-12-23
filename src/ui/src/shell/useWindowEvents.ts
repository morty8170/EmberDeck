// Requests from anywhere in the interface that reach App as window events: slider and particle previews from the theme
// settings, a settings section, a card's settings or a guide page to open.
import { useEffect, useEffectEvent, useState } from "react";
import { backgroundPreviewEvent, type BackgroundPreview } from "../dialogs";
import { openWidgetSettingsEvent } from "../dialogs/WidgetSettings";
import { openGuideEvent, type GuidePageTopic } from "../guidePages";
import { openSettingsEvent } from "../IntegrationGuide";
import { particlePreviewEvent } from "../design/interfaceDesign";

/** Calls `listener` with the detail of each window event `name`; always the latest listener, registered once. */
export function useWindowEvent<T>(name: string, listener: (detail: T) => void) {
  const onEvent = useEffectEvent((event: Event) => listener((event as CustomEvent<T>).detail));
  useEffect(() => {
    window.addEventListener(name, onEvent);
    return () => window.removeEventListener(name, onEvent);
  }, [name]);
}

/** Live preview from the background sliders in the settings (not saved until release). */
export function useBackgroundPreview() {
  const [preview, setPreview] = useState<BackgroundPreview>(null);
  useWindowEvent<BackgroundPreview>(backgroundPreviewEvent, setPreview);
  return preview;
}

/** After a particle change in the settings the chosen particles fly over the settings for a moment (no pointer
 * events, nothing behind them changes); the time it started, 0 when none is shown. A new change restarts it. */
export function useParticlePreview() {
  const [particlePreview, setParticlePreview] = useState(0);
  useEffect(() => {
    let timer = 0;
    const show = () => { setParticlePreview(Date.now()); window.clearTimeout(timer); timer = window.setTimeout(() => setParticlePreview(0), 3000); };
    window.addEventListener(particlePreviewEvent, show);
    return () => { window.removeEventListener(particlePreviewEvent, show); window.clearTimeout(timer); };
  }, []);
  return particlePreview;
}

/** Guide pages for the optional integrations (Discord, Home Assistant, SteamGridDB), opened from anywhere. */
export function useGuideRequest() {
  const [guide, setGuide] = useState<GuidePageTopic | null>(null);
  useWindowEvent<unknown>(openGuideEvent, (topic) => { if (topic === "discord" || topic === "ha" || topic === "steamgriddb") setGuide(topic); });
  return [guide, setGuide] as const;
}

/** Widgets and dialogs ask for a settings section (e.g. the Home Assistant guide) through a window event. */
export function useSettingsRequest(openSettings: (tab: string) => void) {
  useWindowEvent<unknown>(openSettingsEvent, (tab) => { if (typeof tab === "string") openSettings(tab); });
}

/** The settings search asks for the settings of one card (an option each card keeps for itself), with the label to mark. */
export function useWidgetSettingsRequest(open: (id: string, focus: string) => void) {
  useWindowEvent<unknown>(openWidgetSettingsEvent, (detail) => {
    const { id, focus } = (detail ?? {}) as { id?: unknown; focus?: unknown };
    if (typeof id === "string" && id) open(id, typeof focus === "string" ? focus : "");
  });
}
