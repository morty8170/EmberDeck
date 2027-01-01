// The PC's media card while nothing plays: go on with the last title, open a music app. The window behind "⋯" is the media page's
// player (media/MediaWindow.tsx). A phone or tablet has a card of its own (DeviceMusic.tsx).
import { useContext, useRef, useState, type CSSProperties } from "react";
import { CloudSun, Ellipsis, LoaderCircle, Music2, Play } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { FitLabel } from "../FitLabel";
import "../locales/en-media";
import { t } from "../i18n";
import { offered, useMusicApps } from "../musicApps";
import type { MusicApp } from "../NowPlaying";
import { emWidth } from "../textWidth";
import type { Widget } from "../types";
import { StillPreviewContext } from "../widgetContext";
import { RoundCover } from "../media/RoundCover";
import { idlePlan } from "./idlePlan";
import { px, usePanelRoom } from "./panelRoom";
import "./panelMedia.css";

/** Going on with the last title takes a while when its app has to start first (up to 20 s, MusicService.ResumeAsync). */
function useResume() {
  const { run } = useDeckActions(), [busy, setBusy] = useState(false);
  return { busy, resume: async () => { setBusy(true); try { await run("media.resume"); } finally { setBusy(false); } } };
}
/** "Zuletzt: Lied · Interpret" in the longest wording that fits its line. */
function LastTitle({ title, artist }: { title: string; artist?: string }) {
  const said = (text: string) => t("Zuletzt: {title}", { title: text });
  return <FitLabel options={[...(artist ? [said(`${title} · ${artist}`)] : []), said(title), title]} title={artist ? `${title} · ${artist}` : title} />;
}
/** A music app to open. Many start small or without a window at first, so the deck says that something happens. */
function AppButton({ app, named = true }: { app: MusicApp; named?: boolean }) {
  const { run, toast } = useDeckActions(), name = t(app.name);
  return <button type="button" className="secondary-button media-app" aria-label={t("{name} öffnen", { name })} title={name}
    onClick={() => void run("media.launch", { id: app.id }).then((opened) => { if (opened) toast(t("{title} wird gestartet …", { title: name })); })}>
    {app.icon ? <img src={app.icon} alt="" draggable={false} /> : <b aria-hidden="true">{name.slice(0, 1)}</b>}{named && <span>{name}</span>}
  </button>;
}

/** The card while nothing plays. Without a last title and without a music app it says so and offers the weather, as it always did. */
export function IdleMedia({ widget, error, onOpen }: { widget?: Widget; error?: string | null; onOpen?: () => void }) {
  const { update } = useDeckActions(), { weather } = useProfile().settings;
  const root = useRef<HTMLDivElement>(null), room = usePanelRoom(root), still = useContext(StillPreviewContext);
  const last = useSnapshot((s) => s.mediaLast), installed = useMusicApps(!still), apps = offered(installed, widget?.config.musicAppsHidden);
  const { busy, resume } = useResume();
  // The button in one line at any width: the shorter wordings are part of its name.
  const wordings = weather.enabled ? [t("Wetter zeigen, solange nichts läuft"), t("Wetter zeigen"), t("Wetter")] : [t("Wetterstandort wählen"), t("Wetterstandort"), t("Wetter")];
  const offer = widget && !widget.config.idleWeather && !error ? <button className="secondary-button media-weather-on" aria-label={wordings[0]} onClick={() => {
    if (!weather.enabled) { window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail: "weather" })); return; }
    update((p) => { for (const page of allPages(p)) for (const w of page.widgets) if (w.id === widget.id) w.config.idleWeather = true; });
  }}><CloudSun size={18} /><FitLabel options={wordings} /></button> : null;
  // Without any music app the PC could not go on with the title either.
  const again = !!last?.title && (!!last.app || !!installed?.length), state = t("Keine Wiedergabe"), said = error ? t(error) : null;
  if (!again && !apps.length) return <div ref={root} className="media-rest"><div className="media-rest-art"><Music2 size={54} /></div>
    <strong>{state}</strong>{said ? <span className="media-rest-error" title={said}>{said}</span> : offer && <><span>{t("Diese Karte kann das Wetter zeigen, solange keine Musik läuft.")}</span>{offer}</>}</div>;

  const em = emWidth(600, 15), words = t("Weiterhören"), more = t("Mehr: Player wechseln, Musik-Apps öffnen"), starts = t("{app} startet …", { app: last?.appName ?? t("App") });
  // (The card's width is known in whole pixels only: a row that needs all of them must not break over the rest.)
  const plan = idlePlan({ width: Math.max(0, room.width - 1), height: room.height, target: room.finger }, { apps: apps.length, name: Math.min(230, Math.max(0, ...apps.map((app) => em(t(app.name)))) * 15 + 66), resume: again, label: em(words) * 15 + 72,
    lines: said ? 2 : last?.title ? 1 : 0, words: emWidth(650, 20)(state) + .2, offer: !!offer });
  const resumeButton = again && <button type="button" className={plan.resume === "row" ? "primary-button media-again" : "play-button"} disabled={busy} {...(plan.resume === "row" ? {} : { "aria-label": busy ? starts : words, title: words })}
    aria-busy={busy || undefined} onClick={() => void resume()}>{busy ? <LoaderCircle className="spin" /> : <Play fill="currentColor" />}{plan.resume === "row" && <span>{busy ? starts : words}</span>}</button>;
  return <div ref={root} className="media-rest media-idle-card" data-look={plan.look} data-named={plan.named || undefined} data-shared={plan.resume === "icon" || undefined}
    style={{ "--art": px(plan.art), "--near": px(plan.near), "--gap": px(plan.gap), "--title": px(plan.title), "--line": px(plan.line), "--across": plan.across, "--button": px(plan.button) } as CSSProperties}>
    {plan.art > 0 && (last?.cover ? <RoundCover look={null}><button type="button" aria-haspopup="dialog" aria-label={more} title={more} onClick={onOpen}><img src={last.cover} alt="" draggable={false} /></button></RoundCover> : <div className="media-rest-art"><Music2 /></div>)}
    <div className={plan.title ? "media-idle-words" : "sr-only"}><strong>{state}</strong>
      {plan.line > 0 && (said ? <span className="media-rest-error" title={said}>{said}</span> : last?.title && <LastTitle title={last.title} artist={last.artist} />)}</div>
    {plan.resume === "row" && resumeButton}
    {(apps.length > 0 || plan.resume === "icon") && <div className="media-apps" role="group" aria-label={t("Musik-Apps")}>
      {plan.resume === "icon" && resumeButton}
      {apps.slice(0, plan.apps).map((app) => <AppButton key={app.id} app={app} named={plan.named} />)}
      {plan.more && <button type="button" className="secondary-button media-app" aria-haspopup="dialog" aria-label={more} title={more} onClick={onOpen}><Ellipsis /></button>}
    </div>}
    {plan.offer && offer}
  </div>;
}
