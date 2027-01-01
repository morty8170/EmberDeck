// The view "Medien" of a phone or tablet: the PC's media page (media/Stage.tsx), placed for the screen it is on. It is one card for
// the PC ("view-media", RemoteDashboard.Views.cs): without the data area "Medien" it says where that is switched on, and what it
// asks Spotify for names that card. What a tap may do is asked per command (media/usePlayer.ts useHand).
import { useProfile } from "../DeckContext";
import { GlassSurface } from "../GlassSurface";
import { t } from "../i18n";
import { Stage } from "../media/Stage";
import type { Widget } from "../types";
import { useRefusal, WidgetIdContext } from "../widgetContext";
import { widgetShown } from "./grants";
import { RemotePlaceholder } from "./RemoteWidgets";
import { useLinkState } from "./useLink";

export function DeviceMedia({ widget }: { widget: Widget }) {
  const shown = widgetShown(widget, useLinkState(), useRefusal(widget.id)), { musicAppsHidden } = useProfile().settings;
  if (shown.kind !== "live") return <GlassSurface className="widget mode-card device-view-card" role="region" aria-label={t("Medien")} data-widget-kind={widget.kind}>
    <div className="widget-body mode-card-body"><RemotePlaceholder shown={shown} widget={widget} /></div></GlassSurface>;
  return <WidgetIdContext.Provider value={widget.id}><Stage hidden={musicAppsHidden} /></WidgetIdContext.Provider>;
}
