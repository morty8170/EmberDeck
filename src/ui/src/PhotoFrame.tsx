// Picture frame: a folder or a few chosen pictures as a slideshow. The host serves the pictures read-only from
// https://photos.emberdeck.local/ (PhotoService); the profile stores only the source's random id and its name.
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, FolderOpen, ImagePlus, Images, LoaderCircle } from "lucide-react";
import { useDeck } from "./DeckContext";
import type { Widget } from "./types";
import { orderPictures, pictureFailed, pictureRetryMs, type Picture, type PhotoSource } from "./featureConfig";
import { useWidgetEdit } from "./featureHooks";
import { locale, t } from "./i18n";

type Listing = { found: boolean; missing: number; items: Picture[]; truncated?: boolean };

/** Buttons to choose a folder or single pictures; the choice goes straight into this widget. */
export function PhotoPicker({ onPicked, compact = false }: { onPicked: (source: PhotoSource) => void; compact?: boolean }) {
  const { run } = useDeck();
  const pick = async (method: "photos.pickFolder" | "photos.pickFiles") => {
    const result = await run<{ id: string; name: string; kind: "folder" | "files" } | null>(method);
    if (result?.id) onPicked({ id: result.id, name: result.name.slice(0, 120), kind: result.kind });
  };
  return <div className={`photo-picker ${compact ? "compact" : ""}`}>
    <button className="secondary-button" onClick={() => void pick("photos.pickFolder")}><FolderOpen size={18} />{t("Ordner wählen")}</button>
    <button className="secondary-button" onClick={() => void pick("photos.pickFiles")}><ImagePlus size={18} />{t("Bilder wählen")}</button>
  </div>;
}

export function PhotoFrame({ widget }: { widget: Widget }) {
  const { run, profile } = useDeck();
  const edit = useWidgetEdit(widget.id);
  const c = widget.config;
  const source = c.photoSource;
  const [listing, setListing] = useState<Listing | null>(null);
  const [index, setIndex] = useState(0);
  const [previous, setPrevious] = useState<string | null>(null);
  const [info, setInfo] = useState<{ name: string; taken?: number | null } | null>(null);
  const seed = useRef(Date.now());
  useEffect(() => {
    if (!source) { setListing(null); return; }
    let live = true;
    const load = () => void run<Listing>("photos.list", { id: source.id }).then((result) => { if (live) setListing(result ?? { found: false, missing: 0, items: [] }); });
    load();
    // New pictures in the folder show up without a restart.
    const timer = window.setInterval(load, 600_000);
    return () => { live = false; window.clearInterval(timer); };
  }, [source?.id, run]); // eslint-disable-line react-hooks/exhaustive-deps
  const pictures = useMemo(() => listing ? orderPictures(listing.items, c.photoOrder ?? "shuffle", seed.current) : [], [listing, c.photoOrder]);
  const current = pictures.length ? pictures[index % pictures.length] : null;
  const reduced = profile.settings.reducedMotion;
  const transition = reduced ? "none" : c.photoTransition ?? "fade";
  const go = (by: number) => {
    if (pictures.length < 2) return;
    setPrevious(current?.url ?? null);
    setIndex((i) => (i + by + pictures.length) % pictures.length);
  };
  // One timeout per picture: a tap on next/previous starts the full interval again.
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    if (pictures.length < 2) return;
    const timer = window.setTimeout(() => goRef.current(1), Math.max(3, c.photoSeconds ?? 30) * 1000);
    return () => window.clearTimeout(timer);
  }, [index, pictures.length, c.photoSeconds]);
  // Load the next picture ahead, so the change is not a blank moment.
  useEffect(() => {
    if (pictures.length < 2) return;
    const next = new Image();
    next.src = pictures[(index + 1) % pictures.length].url;
  }, [index, pictures]);
  useEffect(() => {
    if (!c.photoInfo || !current) { setInfo(null); return; }
    let live = true;
    void run<{ name: string; taken?: number | null }>("photos.info", { url: current.url }).then((result) => { if (live) setInfo(result ?? null); });
    return () => { live = false; };
  }, [c.photoInfo, current?.url, run]); // eslint-disable-line react-hooks/exhaustive-deps
  // Pictures that fail in a row: once none of them is readable the frame stops (instead of skipping on without a
  // pause) and tries again after five minutes.
  const failures = useRef(0);
  const [broken, setBroken] = useState(false);
  useEffect(() => { failures.current = 0; setBroken(false); }, [listing]);
  useEffect(() => {
    if (!broken) return;
    const timer = window.setTimeout(() => { failures.current = 0; setBroken(false); }, pictureRetryMs);
    return () => window.clearTimeout(timer);
  }, [broken]);
  const failed = () => {
    const next = pictureFailed(failures.current, pictures.length);
    failures.current = next.failures;
    if (next.broken) setBroken(true); else go(1);
  };
  const choose = (picked: PhotoSource) => edit((config) => { config.photoSource = picked; });
  if (!source) return <div className="photo-frame empty">
    <Images size={32} strokeWidth={1.4} />
    <strong>{t("Eigene Bilder zeigen")}</strong>
    <span>{t("Einen Ordner oder einzelne Bilder wählen. Sie bleiben, wo sie sind.")}</span>
    <PhotoPicker onPicked={choose} />
  </div>;
  if (!listing) return <div className="photo-frame empty"><LoaderCircle className="spin" size={28} /><span>{t("Bilder werden gelesen …")}</span></div>;
  if (!listing.found || !current) return <div className="photo-frame empty">
    <Images size={32} strokeWidth={1.4} />
    <strong>{t("Bilder nicht gefunden")}</strong>
    <span>{t("„{name}“ wurde verschoben, umbenannt oder ist auf diesem PC nicht vorhanden.", { name: source.name })}</span>
    <PhotoPicker onPicked={choose} compact />
  </div>;
  if (broken) return <div className="photo-frame empty">
    <Images size={32} strokeWidth={1.4} />
    <strong>{t("Bilder nicht lesbar")}</strong>
    <span>{t("Keines der Bilder aus „{name}“ ließ sich öffnen. Neuer Versuch in 5 Minuten.", { name: source.name })}</span>
    <PhotoPicker onPicked={choose} compact />
  </div>;
  const taken = info?.taken ?? current.date;
  return <div className={`photo-frame show fit-${c.photoFit ?? "cover"} ${c.photoRound ?? true ? "round" : ""} transition-${transition}`}>
    {previous && previous !== current.url && transition !== "none" && <img key={`old-${previous}`} className="photo-layer leaving" src={previous} alt="" draggable={false} onAnimationEnd={() => setPrevious(null)} />}
    <img key={current.url} className="photo-layer entering" src={current.url} alt={current.name} draggable={false}
      onLoad={() => { failures.current = 0; }} onError={failed} />
    {pictures.length > 1 && <>
      <button className="photo-nav prev" aria-label={t("Vorheriges Bild")} onClick={() => go(-1)}><ChevronLeft size={26} /></button>
      <button className="photo-nav next" aria-label={t("Nächstes Bild")} onClick={() => go(1)}><ChevronRight size={26} /></button>
    </>}
    {c.photoInfo && <div className="photo-info">
      <strong>{info?.name ?? current.name}</strong>
      {taken > 0 && <small>{new Date(taken).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" })}</small>}
    </div>}
    {listing.truncated && <span className="photo-missing">{t("{n} von mehr als {n} Bildern", { n: listing.items.length })}</span>}
    {listing.missing > 0 && <span className="photo-missing" title={t("{n} Bilder fehlen", { n: listing.missing })}>{t("{n} fehlen", { n: listing.missing })}</span>}
  </div>;
}
