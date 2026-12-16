// Picture frame: a folder or a few chosen pictures as a slideshow. The host serves the pictures read-only from
// https://photos.emberdeck.local/ (PhotoService); the profile stores only the source's random id and its name.
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, FolderOpen, ImagePlus, Images, LoaderCircle, RefreshCw } from "lucide-react";
import { useDeckActions, useProfile } from "./DeckContext";
import type { Widget } from "./types";
import { hostRole } from "./transport";
import { useWidgetArgs } from "./widgetContext";
import { orderPictures, photoFailureLimit, pictureRetryMs, type Picture, type PhotoSource } from "./featureConfig";
import { useWidgetEdit } from "./featureHooks";
import { locale, t } from "./i18n";
import { useControlStyle } from "./widgets/direct/controlStyle";
// On a phone or tablet with direct controls: tap = the picture large, swipe = next/previous (widgets/infoDirect.tsx).
import { PhotoOpen } from "./widgets/infoDirectParts";

/** What the frame's arrows need in a card (CSS px at --font-scale 1; widgets/direct/README.md). */
export const photosNormalSize = { width: 260, height: 190 } as const;

/** exists: the folder is still there; unsupported: pictures in formats the frame does not show (HEIC, TIFF …);
 * truncated: the folder holds more pictures than the frame lists. */
export type Listing = { found: boolean; exists?: boolean; unsupported?: number; missing: number; items: Picture[]; truncated?: boolean };

/** Buttons to choose a folder or single pictures; the choice goes straight into this widget. */
export function PhotoPicker({ onPicked, compact = false }: { onPicked: (source: PhotoSource) => void; compact?: boolean }) {
  const { run } = useDeckActions();
  const pick = async (method: "photos.pickFolder" | "photos.pickFiles") => {
    const result = await run(method);
    if (result?.id) onPicked({ id: result.id, name: result.name.slice(0, 120), kind: result.kind });
  };
  // Pictures are chosen on the PC (its folders and its dialog): a phone, a tablet or the preview says where.
  if (hostRole() !== "panel") return <small className="muted photo-picker-pc">{t("Am PC einrichten.")}</small>;
  return <div className={`photo-picker ${compact ? "compact" : ""}`}>
    <button className="secondary-button" onClick={() => void pick("photos.pickFolder")}><FolderOpen size={18} />{t("Ordner wählen")}</button>
    <button className="secondary-button" onClick={() => void pick("photos.pickFiles")}><ImagePlus size={18} />{t("Bilder wählen")}</button>
  </div>;
}

export function PhotoFrame({ widget }: { widget: Widget }) {
  const { run } = useDeckActions();
  const deviceArgs = useWidgetArgs();
  const profile = useProfile();
  const edit = useWidgetEdit(widget.id);
  const c = widget.config;
  const source = c.photoSource;
  const [listing, setListing] = useState<Listing | null>(null);
  const [index, setIndex] = useState(0);
  const [previous, setPrevious] = useState<string | null>(null);
  const [info, setInfo] = useState<{ name: string; taken?: number | null } | null>(null);
  const seed = useRef(Date.now());
  // Pictures that failed to load in a row; at the limit the frame stops (no endless requests) and offers to read again.
  const [failures, setFailures] = useState(0);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!source) { setListing(null); return; }
    let live = true;
    const load = () => void run("photos.list", deviceArgs({ id: source.id }, ["id"])).then((result) => { if (live) setListing(result ?? { found: false, missing: 0, items: [] }); });
    load();
    // New pictures in the folder show up without a restart.
    const timer = window.setInterval(load, 600_000);
    return () => { live = false; window.clearInterval(timer); };
  }, [source?.id, run, reload]); // eslint-disable-line react-hooks/exhaustive-deps
  const pictures = useMemo(() => listing ? orderPictures(listing.items, c.photoOrder ?? "shuffle", seed.current) : [], [listing, c.photoOrder]);
  const current = pictures.length ? pictures[index % pictures.length] : null;
  const stopped = pictures.length > 0 && failures >= photoFailureLimit(pictures.length);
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
    if (pictures.length < 2 || stopped) return;
    const timer = window.setTimeout(() => goRef.current(1), Math.max(3, c.photoSeconds ?? 30) * 1000);
    return () => window.clearTimeout(timer);
  }, [index, pictures.length, c.photoSeconds, stopped]);
  // A drive that comes back is noticed without a tap: after five minutes the frame reads the folder again.
  useEffect(() => {
    if (!stopped) return;
    const timer = window.setTimeout(() => { setFailures(0); setReload((r) => r + 1); }, pictureRetryMs);
    return () => window.clearTimeout(timer);
  }, [stopped]);
  // Load the next picture ahead, so the change is not a blank moment.
  useEffect(() => {
    if (pictures.length < 2 || failures > 0) return;
    const next = new Image();
    next.src = pictures[(index + 1) % pictures.length].url;
  }, [index, pictures, failures]);
  useEffect(() => {
    // Date and name of a picture are read on the PC only (a phone and the preview show the picture alone).
    if (!c.photoInfo || !current || failures > 0 || hostRole() !== "panel") { setInfo(null); return; }
    let live = true;
    void run("photos.info", { url: current.url }).then((result) => { if (live) setInfo(result ?? null); });
    return () => { live = false; };
  }, [c.photoInfo, current?.url, run, failures > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (picked: PhotoSource) => edit((config) => { config.photoSource = picked; });
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("photos", root, photosNormalSize) === "direct";
  if (!source) return <div className="photo-frame empty">
    <Images size={32} strokeWidth={1.4} />
    <strong>{t("Eigene Bilder zeigen")}</strong>
    <span>{t("Einen Ordner oder einzelne Bilder wählen. Sie bleiben, wo sie sind.")}</span>
    <PhotoPicker onPicked={choose} />
  </div>;
  if (!listing) return <div className="photo-frame empty"><LoaderCircle className="spin" size={28} /><span>{t("Bilder werden gelesen …")}</span></div>;
  if (!listing.found || !current) return <div className="photo-frame empty">
    <Images size={32} strokeWidth={1.4} />
    {listing.exists && source.kind !== "files" ? <>
      <strong>{t("Keine passenden Bilder")}</strong>
      <span>{listing.unsupported
        ? t("„{name}“ enthält {n} Bilder in einem Format, das der Bilderrahmen nicht zeigt (z. B. HEIC oder TIFF). Unterstützt: JPG, PNG, WebP, GIF, BMP, AVIF.", { name: source.name, n: listing.unsupported })
        : t("Der Ordner „{name}“ enthält keine unterstützten Bilder (JPG, PNG, WebP, GIF, BMP, AVIF).", { name: source.name })}</span>
    </> : <>
      <strong>{t("Bilder nicht gefunden")}</strong>
      <span>{t("„{name}“ wurde verschoben, umbenannt oder ist auf diesem PC nicht vorhanden.", { name: source.name })}</span>
    </>}
    <PhotoPicker onPicked={choose} compact />
  </div>;
  // Stop after the limit: ask the host for the list once more (files may be gone), then wait for "Neu einlesen".
  const failed = () => {
    const next = failures + 1;
    setFailures(next);
    if (next >= photoFailureLimit(pictures.length)) setReload((r) => r + 1);
    else go(1);
  };
  if (stopped) return <div className="photo-frame empty">
    <Images size={32} strokeWidth={1.4} />
    <strong>{t("Bilder nicht lesbar")}</strong>
    <span>{t("„{name}“ ist gerade nicht erreichbar, etwa ein getrenntes Laufwerk, oder die Bilder sind beschädigt. Neuer Versuch in 5 Minuten.", { name: source.name })}</span>
    <button className="secondary-button" onClick={() => { setFailures(0); setReload((r) => r + 1); }}><RefreshCw size={18} />{t("Neu einlesen")}</button>
    <PhotoPicker onPicked={choose} compact />
  </div>;
  const taken = info?.taken ?? current.date;
  return <div ref={root} className={`photo-frame show fit-${c.photoFit ?? "cover"} ${c.photoRound ?? true ? "round" : ""} transition-${transition}`}>
    {previous && previous !== current.url && transition !== "none" && <img key={`old-${previous}`} className="photo-layer leaving" src={previous} alt="" draggable={false} onAnimationEnd={() => setPrevious(null)} />}
    <img key={current.url} className="photo-layer entering" src={current.url} alt={current.name} draggable={false}
      onLoad={() => { if (failures) setFailures(0); }} onError={failed} />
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
    {direct && <PhotoOpen picture={{ url: current.url, name: info?.name ?? current.name, date: taken ?? undefined }} index={index % pictures.length} total={pictures.length} onStep={go} />}
  </div>;
}
