// The Standby view's own background (0.34, settings.standby): black, a gradient from the theme's accent, or the person's
// photos as a slideshow, and over any of them (the theme's background too) the album cover, blurred, while music plays.
// It lies between the theme's wallpaper (which it covers and which then is not painted) and the dashboard. Loaded only
// while such a Standby shows (App.tsx), so nothing of it runs in any other view: the photos are read when it appears
// (and every ten minutes after), one picture changes per interval, nothing polls.
// Light on purpose: no animation besides the photos' fade (none with reduced motion), one blur for the cover; with
// reduced transparency the cover is its main colour instead of a blurred picture.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Images } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { orderPictures, photoFailureLimit, pictureRetryMs, type PhotoSource } from "../featureConfig";
import { t } from "../i18n";
import { PhotoPicker, type Listing } from "../PhotoFrame";
import { useImageColor } from "../Wallpaper";
import type { StandbyLook } from "./standbyDesign";
import "./standbyBackdrop.css";

export function StandbyBackdrop({ look, reducedTransparency }: { look: StandbyLook; reducedTransparency: boolean }) {
  // The stylesheet selects by class: the build turns the words of colours into theme colours, even in an attribute value.
  return <div className={`standby-backdrop bg-${look.background}`} data-bg={look.background}>
    {look.background === "photo" && look.photoSource && <StandbyPhotos source={look.photoSource} seconds={look.photoSeconds} />}
    {look.cover && <CoverLayer flat={reducedTransparency} />}
  </div>;
}

/** The slideshow: the pictures of the source in a shuffled order, one per interval, the next one loaded ahead. Pictures
 * that fail one after another stop it (as the picture frame does) and it tries again after five minutes. What went
 * wrong stays readable in the middle of the screen. */
function StandbyPhotos({ source, seconds }: { source: PhotoSource; seconds: number }) {
  const { run } = useDeckActions();
  // Without the fade (reduced motion) the picture below goes as soon as the new one is there.
  const still = useProfile().settings.reducedMotion;
  const [listing, setListing] = useState<Listing | null>(null);
  const [index, setIndex] = useState(0);
  const [previous, setPrevious] = useState<string | null>(null);
  const [failures, setFailures] = useState(0);
  const [reload, setReload] = useState(0);
  const seed = useRef(Date.now());
  useEffect(() => {
    let live = true;
    const load = () => void run("photos.list", { id: source.id }, { quiet: true }).then((result) => { if (live) setListing(result ?? { found: false, missing: 0, items: [] }); });
    load();
    // New pictures in the folder show up without a restart.
    const timer = window.setInterval(load, 600_000);
    return () => { live = false; window.clearInterval(timer); };
  }, [source.id, run, reload]);
  // Other pictures are worth a new try at once: the PC leaves out the ones it refused, as for the picture frame.
  const offered = listing && `${listing.items.length} ${listing.items[0]?.url}`;
  useEffect(() => setFailures(0), [offered]);
  const pictures = useMemo(() => listing ? orderPictures(listing.items, "shuffle", seed.current) : [], [listing]);
  const current = pictures.length ? pictures[index % pictures.length] : null;
  const stopped = pictures.length > 0 && failures >= photoFailureLimit(pictures.length);
  const next = () => { if (pictures.length < 2) return; setPrevious(current?.url ?? null); setIndex((i) => (i + 1) % pictures.length); };
  const nextRef = useRef(next);
  nextRef.current = next;
  useEffect(() => {
    if (pictures.length < 2 || stopped) return;
    const timer = window.setTimeout(() => nextRef.current(), seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [index, pictures.length, seconds, stopped]);
  useEffect(() => {
    if (!stopped) return;
    const timer = window.setTimeout(() => { setFailures(0); setReload((r) => r + 1); }, pictureRetryMs);
    return () => window.clearTimeout(timer);
  }, [stopped]);
  // The next picture loads ahead, so the change is never a black moment.
  useEffect(() => {
    if (pictures.length < 2 || failures > 0) return;
    const ahead = new Image();
    ahead.src = pictures[(index + 1) % pictures.length].url;
  }, [index, pictures, failures]);
  if (!listing) return null;
  const status = (title: string) => <p className="standby-photo-status" role="status"><strong>{title}</strong>
    <span>{t("„{name}“ · in den Einstellungen unter Feste Seiten → Standby neu wählen.", { name: source.name })}</span></p>;
  if (!listing.found || !current) return status(listing.exists && source.kind !== "files" ? t("Keine passenden Bilder") : t("Bilder nicht gefunden"));
  if (stopped) return status(t("Bilder nicht lesbar"));
  const failed = () => {
    const count = failures + 1;
    setFailures(count);
    if (count >= photoFailureLimit(pictures.length)) setReload((r) => r + 1);
    else next();
  };
  return <>
    {previous && previous !== current.url && <img key={`old-${previous}`} className="standby-photo" src={previous} alt="" draggable={false} />}
    <img key={current.url} className="standby-photo current" src={current.url} alt="" draggable={false}
      onLoad={() => { if (failures) setFailures(0); if (still) setPrevious(null); }} onError={failed} onAnimationEnd={() => setPrevious(null)} />
  </>;
}

/** The album cover of the music playing now; nothing while nothing plays. */
function CoverLayer({ flat }: { flat: boolean }) {
  const cover = useSnapshot((s) => s.media?.playing && s.media.cover ? s.media.cover : null);
  const color = useImageColor(flat ? cover : null);
  if (!cover) return null;
  if (flat) return color ? <div className="standby-cover flat" style={{ "--cover-color": color } as CSSProperties} /> : null;
  return <img key={cover} className="standby-cover" src={cover} alt="" draggable={false} />;
}

/** A photo background without pictures: the honest note with the way to choose them, in the middle of the Standby
 * page (App.tsx). The pictures stay where they are; the profile keeps only the host's id and their name. */
export function StandbyPhotoHint() {
  const { update } = useDeckActions();
  return <div className="standby-photo-hint" role="note">
    <Images size={30} strokeWidth={1.4} aria-hidden="true" />
    <strong>{t("Noch keine Fotos für den Standby")}</strong>
    <span>{t("Einen Ordner oder einzelne Bilder wählen. Sie bleiben, wo sie sind.")}</span>
    <PhotoPicker onPicked={(photoSource) => update((p) => { p.settings.standby = { ...(p.settings.standby ?? { template: "classic" }), photoSource }; })} />
  </div>;
}
