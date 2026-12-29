// Picture frame: a folder or a few chosen pictures as a slideshow. The host serves the pictures read-only from
// https://photos.emberdeck.local/ (PhotoService); the profile stores only the source's random id and its name.
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, FolderOpen, ImagePlus, Images, LoaderCircle, RefreshCw } from "lucide-react";
import { inCard, lazyPart } from "./lazyPart";
import { useFitLevel } from "./remote/fitLevel";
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

const DeviceEmpty = lazyPart(() => import("./widgets/direct/DeviceEmpty").then((m) => m.DeviceEmpty), inCard);

/** What the frame's arrows need in a card (CSS px at --font-scale 1; widgets/direct/README.md). Alone, without the picture
 * as the button, only when asked to („Knöpfe wie am PC“). */
export const photosNormalSize = { width: 74, height: 36, asked: true } as const;

/** exists: the folder is still there; unsupported: pictures in formats the frame does not show (HEIC, TIFF …);
 * truncated: the folder holds more pictures than the frame lists; kept: screenshots of EmberDeck were left out. */
export type Listing = { found: boolean; exists?: boolean; unsupported?: number; missing: number; items: Picture[]; truncated?: boolean; kept?: boolean };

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

/** What the frame says while it has no picture to show: on the PC with the way to choose some (`children`), on a phone or
 * tablet as the other cards do (`detail`; `again`: a tap reads the folder again). */
function FrameNote({ title, detail, again, children }: { title: string; detail: string; again?: () => void; children: ReactNode }) {
  if (hostRole() !== "panel") return <DeviceEmpty icon={Images} title={title} detail={detail} help={again && t("Neu einlesen")} onHelp={again} acts />;
  return <div className="photo-frame empty">
    <Images size={32} strokeWidth={1.4} />
    <strong>{title}</strong>
    <span>{detail}</span>
    {children}
  </div>;
}
/** What a device leaves out when the lines on a picture do not fit whole (remote/photoCard.css): nothing, the picture's own
 * name between title and date, all but the first line. */
const captionLevels = ["all", "date", "title"] as const;
/** The lines on a picture, the most important one first. A file's name may break after its underscores on a device. */
function Caption({ lines: [first, ...rest] }: { lines: string[] }) {
  const small = rest.map((line) => <small key={line} title={line}>{line}</small>);
  return hostRole() === "panel" ? <div className="photo-info"><strong title={first}>{first}</strong>{small}</div>
    : <FittedCaption>
      <strong title={first}>{first.split(/(?<=_)(?=[^_])/).map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>)}</strong>{small}
    </FittedCaption>;
}
function FittedCaption({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useFitLevel(box, captionLevels, children);
  return <div ref={box} className="photo-info">{children}</div>;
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
  // Other pictures are worth a new try at once: on a device their addresses end with its session with the PC, and the PC
  // leaves out the ones it refused (PhotoService), so what a phone sent does not stop the show.
  const offered = listing && `${listing.items.length} ${listing.items[0]?.url}`;
  useEffect(() => setFailures(0), [offered]);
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
  // On a phone or tablet the picture is the whole card, without a title line: a title the person gave it stands on the
  // picture, before the picture's own name and date.
  const onDevice = hostRole() !== "panel";
  if (!source) return <FrameNote title={t("Eigene Bilder zeigen")} detail={onDevice ? t("Am PC einrichten.") : t("Einen Ordner oder einzelne Bilder wählen. Sie bleiben, wo sie sind.")}>
    <PhotoPicker onPicked={choose} />
  </FrameNote>;
  if (!listing) return onDevice ? <DeviceEmpty icon={LoaderCircle} title={t("Bilder werden gelesen …")} />
    : <div className="photo-frame empty"><LoaderCircle className="spin" size={28} /><span>{t("Bilder werden gelesen …")}</span></div>;
  if (!listing.found || !current) {
    const unfit = listing.exists && source.kind !== "files";
    return <FrameNote title={unfit ? t("Keine passenden Bilder") : t("Bilder nicht gefunden")}
      detail={!unfit ? t("„{name}“ wurde verschoben, umbenannt oder ist auf diesem PC nicht vorhanden.", { name: source.name })
        : listing.kept ? onDevice ? t("In „{name}“ liegen Screenshots. EmberDeck zeigt sie nur am PC.", { name: source.name })
          : t("In „{name}“ liegen Screenshots. Um sie zu zeigen, wähle genau ihren Ordner.", { name: source.name })
        : listing.unsupported ? t("„{name}“ enthält {n} Bilder in einem Format, das der Bilderrahmen nicht zeigt (z. B. HEIC oder TIFF). Unterstützt: JPG, PNG, WebP, GIF, BMP, AVIF.", { name: source.name, n: listing.unsupported })
          : t("Der Ordner „{name}“ enthält keine unterstützten Bilder (JPG, PNG, WebP, GIF, BMP, AVIF).", { name: source.name })}>
      <PhotoPicker onPicked={choose} compact />
    </FrameNote>;
  }
  // Stop after the limit: ask the host for the list once more (files may be gone), then wait for "Neu einlesen".
  const failed = () => {
    const next = failures + 1;
    setFailures(next);
    if (next >= photoFailureLimit(pictures.length)) setReload((r) => r + 1);
    else go(1);
  };
  const again = () => { setFailures(0); setReload((r) => r + 1); };
  if (stopped) return <FrameNote title={t("Bilder nicht lesbar")} again={again}
    detail={t("„{name}“ ist gerade nicht erreichbar, etwa ein getrenntes Laufwerk, oder die Bilder sind beschädigt. Neuer Versuch in 5 Minuten.", { name: source.name })}>
    <button className="secondary-button" onClick={again}><RefreshCw size={18} />{t("Neu einlesen")}</button>
    <PhotoPicker onPicked={choose} compact />
  </FrameNote>;
  const taken = info?.taken ?? current.date;
  const takenOn = taken > 0 ? new Date(taken).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" }) : "";
  // The whole picture (never cut off) leaves room beside it: there it stands behind itself, out of focus.
  const behind = onDevice && c.photoFit === "contain" && [previous !== current.url && transition !== "none" && previous, current.url].filter((url): url is string => !!url);
  const lines = [onDevice && !c.hideTitle && c.title, c.photoInfo && (info?.name ?? current.name), c.photoInfo && takenOn].filter((line): line is string => !!line);
  return <div ref={root} className={`photo-frame show fit-${c.photoFit ?? "cover"} ${c.photoRound ?? true ? "round" : ""} transition-${transition}`}>
    {behind && behind.map((url) => <img key={`behind-${url}`} className="photo-behind" src={url} alt="" aria-hidden="true" draggable={false} />)}
    {previous && previous !== current.url && transition !== "none" && <img key={`old-${previous}`} className="photo-layer leaving" src={previous} alt="" draggable={false} onAnimationEnd={() => setPrevious(null)} />}
    <img key={current.url} className="photo-layer entering" src={current.url} alt={current.name} draggable={false}
      onLoad={() => { if (failures) setFailures(0); }} onError={failed} />
    {pictures.length > 1 && <>
      <button className="photo-nav prev" aria-label={t("Vorheriges Bild")} onClick={() => go(-1)}><ChevronLeft size={26} /></button>
      <button className="photo-nav next" aria-label={t("Nächstes Bild")} onClick={() => go(1)}><ChevronRight size={26} /></button>
    </>}
    {lines.length > 0 && <Caption lines={lines} />}
    {(listing.truncated || listing.missing > 0) && <div className="photo-notes">
      {listing.missing > 0 && <span className="photo-missing" title={t("{n} Bilder fehlen", { n: listing.missing })}>{t("{n} fehlen", { n: listing.missing })}</span>}
      {listing.truncated && <span className="photo-missing" data-note="">{t("{n} von mehr als {n} Bildern", { n: listing.items.length })}</span>}
    </div>}
    {direct && <PhotoOpen picture={{ url: current.url, name: info?.name ?? current.name, date: taken ?? undefined }} index={index % pictures.length} total={pictures.length} onStep={go} />}
  </div>;
}
