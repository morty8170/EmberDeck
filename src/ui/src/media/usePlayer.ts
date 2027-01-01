// What every media place needs of the player – the page, the window "Mediensteuerung", a card and its sheet: the state to show
// (with the play or pause just tapped), what a tap does, and whether this screen may do it. On the PC everything may be done. A
// phone or tablet asks its rights: without "Bedienen" (or "Programme und Shortcuts starten" for what starts an app) a control is
// calm, and a tap names the way to the switch instead of sending; the device centre's preview shows everything and never sends.
import { useContext, useEffect, useState } from "react";
import type { Command, MediaAction } from "../commands";
import { useDeckActions, useSnapshot, useSnapshotOf } from "../DeckContext";
import { t } from "../i18n";
import { useLinkState } from "../remote/useLink";
import { isSpotifySource, useSpotifyConnected } from "../Spotify";
import { hostRole } from "../transport";
import type { Media } from "../types";
import { canSeek, useSeek } from "../useSeek";
import { RefusalTextContext } from "../widgetContext";

/** What starts an app needs the higher tier (remote/grants.ts launchCommands; not loaded here, the PC does not need it). */
const starts = (method: Command) => method === "media.launch" || method === "media.resume";

export interface Hand {
  /** Whether this screen has the right to it: without it the control is drawn calm. */
  free: (method: Command) => boolean;
  /** Before sending: true where it may be sent. Without the right the way to it is said. */
  may: (method: Command) => boolean;
  /** Before opening what only shows until something in it is tapped: also in the preview, which never sends. */
  look: (method: Command) => boolean;
}
export function useHand(): Hand {
  const link = useLinkState(), refusal = useContext(RefusalTextContext), { toast } = useDeckActions(), role = hostRole();
  // (A preview without its link yet shows the controls and stays quiet.)
  const quiet = role === "preview" && !link;
  const free = (method: Command) => role === "panel" || quiet || link?.tier === "launch" || (link?.tier === "control" && !starts(method));
  const may = (method: Command) => {
    if (role === "panel") return true;
    if (!free(method)) { toast(refusal?.(method) ?? t("Für dieses Gerät nicht freigegeben.")); return false; }
    return role === "remote";
  };
  return { free, may, look: (method) => role === "preview" && free(method) ? true : may(method) };
}

/** The play or pause just tapped shows at once; the player's own word replaces it. */
export function usePlayer() {
  const { run } = useDeckActions(), hand = useHand(), { media: raw, mediaError: error } = useSnapshotOf("media", "mediaError"), last = useSnapshot((s) => s.mediaLast) ?? undefined;
  const [pending, setPending] = useState<{ playing: boolean; until: number } | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { setPending(null); }, [raw?.playing, raw?.title]);
  const media: Media | undefined = raw?.available ? (pending && Date.now() < pending.until ? { ...raw, playing: pending.playing } : raw) : undefined;
  const { shown, seek, skip } = useSeek(raw?.available ? raw : undefined);
  const control = (action: MediaAction) => {
    if (!hand.may("media.control")) return;
    if (action === "toggle") setPending({ playing: !media?.playing, until: Date.now() + 3000 });
    void run("media.control", { action, source: media?.source });
  };
  const spotify = useSpotifyConnected(), plays = !!media && isSpotifySource(media);
  return {
    media, last, error, hand, control, busy,
    /** The state the timeline is drawn from: the place just asked for counts until the player says its own. */
    shown, skips: canSeek(media),
    seek: (position: number) => { if (hand.may("media.control")) seek(position); },
    skip: (seconds: number) => { if (hand.may("media.control")) skip(seconds); },
    /** Spotify is the player shown; its account is connected. */
    plays, connected: spotify,
    /** Going on with the last title takes a while when its app has to start first (up to 20 s, MusicService.ResumeAsync). */
    resume: async () => { if (!hand.may("media.resume")) return; setBusy(true); try { await run("media.resume"); } finally { setBusy(false); } },
  };
}
export type Player = ReturnType<typeof usePlayer>;
