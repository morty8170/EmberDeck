// The media card of a phone or tablet while nothing plays: the player's own forms (mediaLayout.ts, mediaDirect.css) with
// the cover and the name of the last title, so the card keeps its look when the music starts or ends.
//
// With the tier "Programme starten" (lane L8b) it resumes the last music ("media.resume") – with the direct controls the
// cover is the button, else a play button as in the player – and opens one of the PC's music apps by its id
// ("media.launch"), like the media page does on the PC. The PC starts them without a notice of its own; a refusal marks
// the button calmly (widgets/deviceStart.ts). With more apps than fit the last place is "⋯": a sheet with all of them.
// Without the tier it only shows; the device centre's preview shows it all but never sends. Never on the panel (Media.tsx).
import { useContext, type CSSProperties } from "react";
import { Ellipsis, Music2, Play } from "lucide-react";
import { call } from "../bridge";
import { useSnapshot } from "../DeckContext";
import { FitLabel } from "../FitLabel";
import "../locales/en-media";
import { t } from "../i18n";
import { offered, useMusicApps } from "../musicApps";
import { DeviceLaunchContext } from "../widgetContext";
import { RoundCover } from "../media/RoundCover";
import { useDeviceStart } from "./deviceStart";
import type { CardSize } from "./direct/controlStyle";
import { idleForm, titleWidth } from "./mediaLayout";
import "./mediaDirect.css";

/** How many apps at most, and how many fit beside each other with a finger's size (two on the smallest cards from the
 * height where they stand above each other). */
const mostApps = 3;
const appsThatFit = ({ width, height }: CardSize, smallest: boolean) => smallest ? (height >= 136 ? 2 : Math.floor((width - 58) / 42)) : Math.floor((width - 8) / 50);

/** `hidden`: the apps the person took off this card (WidgetConfig.musicAppsHidden). */
export function DeviceMusic({ size, buttons, error, hidden, onSheet }: { size: CardSize; buttons: boolean; error?: string | null; hidden?: string[]; /** Opens the sheet with the whole player (media/MediaSheet.tsx, held by Media.tsx). */ onSheet: (event: { currentTarget: HTMLElement }) => void }) {
  const launch = useContext(DeviceLaunchContext);
  const last = useSnapshot((s) => s.mediaLast);
  const installed = useMusicApps(launch) ?? [], found = offered(installed, hidden);
  const { refused, notice, start } = useDeviceStart();
  // Without a last title the PC starts the first app it has: not offered when that one is off this card.
  const resumable = launch && (!!last || (found.length > 0 && found[0] === installed[0]));
  const row = launch && (found.length > 0 || (buttons && !!last));
  const form = idleForm(size, buttons, row);
  const places = Math.max(1, appsThatFit(size, form === "stack")), others = found.length > Math.min(mostApps, places);
  const apps = launch ? found.slice(0, others ? Math.min(mostApps, places - 1) : mostApps) : [];
  // Tall: the apps under each other, each with its name (beside a play button once the cover has the whole width above).
  const list = form === "tall" && apps.length > 0 && size.width < 560 && size.height >= (buttons ? size.width + 370 : 470);
  const resumeName = last?.appName || found[0]?.name || t("Musik");
  const resume = {
    "aria-label": last ? t("Weiterhören") : t("{app} abspielen", { app: resumeName }),
    title: refused.get("resume") ?? (last ? t("Weiterhören") : t("{app} abspielen", { app: resumeName })),
    "data-refused": refused.has("resume") || undefined,
    onClick: () => void start("resume", resumeName, () => call("media.resume"), "media.resume"),
  };
  const cover = last?.cover ? <img src={last.cover} alt="" draggable={false} /> : <Music2 size={36} aria-hidden="true" />, square = last?.cover ? "" : "media-device-cover";
  const picture = resumable && !buttons ? <button type="button" className={`${square} media-direct-cover`} {...resume}>{cover}<span className="media-direct-state" aria-hidden="true"><Play size={22} /></span></button> : <div className={square}>{cover}</div>;
  // The state stays on one line however long it is in the person's language, in two where one would be small: the width of
  // all of it and of its longest word, in em (mediaDirect.css).
  const state = t("Keine Wiedergabe");
  const widths = { "--words": titleWidth(state, 1), "--word": titleWidth(state) };
  // The last title in the longest wording that fits its line; the smallest cards keep theirs for the state.
  const said = (title: string) => t("Zuletzt: {title}", { title });
  const names = last?.title ? [...(last.artist ? [said(`${last.title} · ${last.artist}`)] : []), said(last.title), last.title] : null;
  return <div className={`media-player media-device media-idle${buttons ? "" : " media-direct"}`} data-form={form} data-list={list || undefined}
    data-quiet={!resumable && !last?.cover || undefined} style={{ "--count": apps.length + (others ? 1 : 0) + (buttons && resumable ? 1 : 0), ...widths } as CSSProperties}>
    <div className="media-device-art">{last?.cover ? <RoundCover look={null}>{picture}</RoundCover> : picture}</div>
    <div className="media-device-text media-title"><strong title={state}>{state}</strong>
      {error ? <small className="media-idle-error" title={t(error)}>{t(error)}</small>
        : names && form !== "stack" && <small className="media-idle-last" title={names[0]}><FitLabel key={size.width} options={names} /></small>}</div>
    {row && <div className="media-device-buttons" role="group" aria-label={t("Musik am PC starten")}>
      {buttons && resumable && <button type="button" className="play-button" {...resume}><Play size={24} /></button>}
      {apps.map((app) => <button type="button" key={app.id} className="icon-button media-device-app" data-refused={refused.has(app.id) || undefined}
        aria-label={t("{app} öffnen", { app: app.name })} title={refused.get(app.id) ?? app.name}
        onClick={() => void start(app.id, app.name, () => call("media.launch", { id: app.id }), "media.launch")}>
        {app.icon ? <img src={app.icon} alt="" draggable={false} /> : <b aria-hidden="true">{app.name.slice(0, 1)}</b>}<span>{app.name}</span>
      </button>)}
      {others && <button type="button" className="icon-button media-device-app" aria-haspopup="dialog" aria-label={t("Alle Musik-Apps")} title={t("Alle Musik-Apps")} onClick={onSheet}><Ellipsis /><span>{t("Alle Musik-Apps")}</span></button>}
    </div>}
    <span className="sr-only" role="status">{notice}</span>
  </div>;
}
