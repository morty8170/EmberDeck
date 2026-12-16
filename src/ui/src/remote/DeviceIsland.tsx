// The audio island on a phone or tablet (App.tsx; the panel keeps MediaIsland in NowPlaying.tsx as it is). Shaped like a
// phone's own island: a slim black capsule at the top centre, in the strip the device page keeps free above the cards
// (remote.css, never over a card), with the cover as a small circle and the live bars (only with motion allowed; the
// cover never turns here). A tap opens it into a black panel: cover, title and artist, the position, and previous, play
// and next only for a device allowed to control ("Bedienen"); without that it only shows. It closes on a tap outside,
// Escape, a swipe up or after a while without a touch.
import { useEffect, useRef, useState, type TouchEvent } from "react";
import { Music2, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import type { MediaAction, RemoteTierName } from "../commands";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { t } from "../i18n";
import { appLabel, Bars, Timeline } from "../NowPlaying";
import { hostRole } from "../transport";
import type { HostRole } from "../transportTypes";
import { useLinkState } from "./useLink";

/** Whether the opened island offers previous, play and next: on a phone or tablet only with "Bedienen" (or "Programme
 * starten"); the preview follows the shown device's tier as well (its {t:"scopes"} frame, "Nur ansehen": none) and,
 * without a device, shows them like the widgets' own buttons. */
export function islandControls(role: HostRole, tier: RemoteTierName | null | undefined): boolean {
  if (role === "remote") return tier === "control" || tier === "launch";
  return tier !== "view";
}

/** A swipe up of at least this many pixels closes the opened island. */
const SWIPE_CLOSE = 24;
/** Closes by itself after this long without a touch. */
const IDLE_MS = 9000;

/** `slot`: only the island's empty row (its layout is being edited: the capsule would lie over the editor, while the
 * strip keeps its height so the cards do not move). */
export function DeviceIsland({ slot = false }: { slot?: boolean }) {
  const reduced = useProfile().settings.reducedMotion;
  const raw = useSnapshot((s) => s.media);
  const media = raw?.available ? raw : undefined;
  const link = useLinkState();
  const controls = islandControls(hostRole(), link?.tier);
  const { run } = useDeckActions();
  const control = (action: MediaAction) => void run("media.control", { action });
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  const player = useRef<HTMLDivElement>(null);
  const idle = useRef(0);
  const swipe = useRef<number | null>(null);
  // Closed with Escape: the focus goes back to the capsule.
  const refocus = useRef(false);
  const live = !!media?.playing && !reduced;
  const touch = () => { window.clearTimeout(idle.current); idle.current = window.setTimeout(() => setOpen(false), IDLE_MS); };
  useEffect(() => {
    if (!open) {
      if (refocus.current) { refocus.current = false; pill.current?.focus({ preventScroll: true }); }
      return;
    }
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => setOpen(false), IDLE_MS);
    player.current?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); refocus.current = true; setOpen(false); } };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", key, true);
      window.clearTimeout(idle.current);
    };
  }, [open]);
  useEffect(() => { if (!media || slot) setOpen(false); }, [media, slot]);
  // No media session: an empty slot, so the strip above the cards keeps the island's row (remote.css) and the cards
  // do not move when music starts or stops at the PC.
  if (!media || slot) return <span className="device-island-slot" aria-hidden="true" hidden />;
  const can = media.controls;
  const cover = (size: number) => media.cover ? <img src={media.cover} alt="" draggable={false} /> : <Music2 size={size} aria-hidden="true" />;
  const onTouchStart = (e: TouchEvent) => { swipe.current = e.touches[0]?.clientY ?? null; };
  const onTouchEnd = (e: TouchEvent) => {
    const start = swipe.current, end = e.changedTouches[0]?.clientY;
    swipe.current = null;
    if (start != null && end != null && start - end >= SWIPE_CLOSE) setOpen(false);
  };
  return <div ref={root} className={`device-island${open ? " open" : ""}`} data-still={reduced || undefined} onPointerDown={touch}>
    {!open
      ? <button ref={pill} className="di-pill" aria-expanded={false} aria-label={t("{title}: Player öffnen", { title: media.title || t("Wiedergabe") })}
        onClick={() => setOpen(true)}>
        <span className="di-cover">{cover(14)}</span>
        {media.playing ? <Bars live={live} count={4} className="di-bars" /> : <Pause size={14} className="di-paused" aria-hidden="true" />}
      </button>
      : <div ref={player} className="di-player" role="region" aria-label={t("Wiedergabe")} tabIndex={-1} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="di-head">
          <span className="di-cover big">{cover(22)}</span>
          <div className="di-text"><strong>{media.title || t("Wiedergabe")}</strong><span>{media.artist || appLabel(media.source, media.appName)}</span></div>
        </div>
        <Timeline media={media} seekable={controls && !!can?.seek} />
        {controls && <div className="di-controls">
          <button aria-label={t("Vorheriger Titel")} disabled={!can?.previous} onClick={() => control("previous")}><SkipBack size={24} fill="currentColor" /></button>
          <button className="di-play" aria-label={media.playing ? t("Pause") : t("Abspielen")} disabled={!can?.play} onClick={() => control("toggle")}>
            {media.playing ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" />}</button>
          <button aria-label={t("Nächster Titel")} disabled={!can?.next} onClick={() => control("next")}><SkipForward size={24} fill="currentColor" /></button>
        </div>}
      </div>}
  </div>;
}
