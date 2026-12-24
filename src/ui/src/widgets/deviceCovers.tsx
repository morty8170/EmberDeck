// The covers of the games on a phone or tablet.
//
// The PC takes 20 commands a second and 40 at once from a device, for everything its page does (RemoteServer.cs
// CommandsPerSecond, CommandBurst). What comes on top it drops without a word, and after 40 dropped ones it ends the
// session (DropsToClose). Until 0.35.1 every cover that was drawn was asked for at the same moment, so the whole list of
// about 90 games or more ended it, and a large card on a tablet as well. Now only the covers in sight are asked for, a few
// at a time and only while the PC takes more than the rest of the page may need (bridge.ts commandsLeft): a slider or a tap
// in between is sent at once and never dropped. A list that is closed asks no more.
//
// The address of a cover ends with its session (/m/<cap>/…), so a new session forgets them all. A picture that stands there
// stays as it is; what has none yet, or is drawn from then on, is asked for anew.
//
// Loaded with the card of the devices. On the PC (its own page, the preview, the pictures of the devices) the covers come
// as ever: Games.tsx GameCover.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { coverCache } from "../artworkCache";
import { commandsLeft } from "../bridge";
import { useDeckActions } from "../DeckContext";
import type { RemoteLink } from "../remote/remoteLink";
import { useLink } from "../remote/useLink";
import { hostRole } from "../transport";
import { CoverPicture, GameCover, type CoverProps } from "./Games";

/** So many questions are on their way at the same time; so many commands stay free for the rest of the page. */
const AT_ONCE = 6, KEPT = 15;

interface Want {
  id: string;
  /** What must be in sight: the frame around the cover (the cover itself may be hidden until its picture is there). */
  frame: Element | null;
  /** 2: in sight, 1: close to it, 0: neither. In sight until the browser has said so: without its word every cover comes,
   * one after the other. */
  near: number;
  /** Its address, null: the PC has none; undefined: the link went away before the PC could say. */
  ask: () => Promise<string | null | undefined>;
  hear: (src: string | null) => void;
}
/** The covers still without an address, in the order they were drawn; the games whose question is on its way. */
const wants = new Set<Want>(), asking = new Set<string>();
/** The session with the PC that the known addresses belong to. */
let session = 0;
let timer: ReturnType<typeof setTimeout> | undefined, sight: IntersectionObserver | null = null;

function next() {
  clearTimeout(timer);
  while (asking.size < AT_ONCE) {
    let first: Want | undefined;
    for (const want of wants) if (want.near > (first?.near ?? 0) && !asking.has(want.id)) first = want;
    if (!first) return;
    const missing = KEPT + 1 - commandsLeft();
    // (The PC takes one more every 50 ms.)
    if (missing > 0) { timer = setTimeout(next, Math.ceil(missing * 50)); return; }
    void send(first);
  }
}
async function send({ id, ask }: Want) {
  const at = session;
  asking.add(id);
  const src = await ask();
  // (An answer from the session before: its address is void, and the cover is asked for anew already.)
  if (at !== session) return;
  asking.delete(id);
  // (Lost with the link: asked for again when it is back.)
  if (src === undefined) return;
  coverCache.set(id, src);
  for (const want of wants) if (want.id === id) { drop(want); want.hear(src); }
  next();
}
function drop(want: Want) {
  wants.delete(want);
  if (want.frame) sight?.unobserve(want.frame);
  if (!wants.size) { sight?.disconnect(); sight = null; }
}
/** Asks for a cover in the session `at`, or takes what is known in it. Returns the function that takes the wish back. */
function ask(at: number, want: Want): (() => void) | undefined {
  if (at !== session) {
    session = at;
    coverCache.clear();
    asking.clear();
  }
  const known = coverCache.get(want.id);
  if (known !== undefined) { want.hear(known); return; }
  wants.add(want);
  if (want.frame && typeof IntersectionObserver === "function") {
    // (Lists scroll inside the page: the margin counts for them by scrollMargin, for the page itself by the other one.)
    sight ??= new IntersectionObserver((seen) => {
      const near = new Map(seen.map(({ target, isIntersecting, boundingClientRect: { top, bottom } }) => [target, !isIntersecting ? 0 : bottom > 0 && top < innerHeight ? 2 : 1]));
      for (const want of wants) want.near = near.get(want.frame!) ?? want.near;
      next();
    }, { rootMargin: "260px", scrollMargin: "260px" } as IntersectionObserverInit);
    sight.observe(want.frame);
  }
  next();
  return () => drop(want);
}

const never = () => () => undefined;
/** The session with the PC that is open now; null: none at this moment. (0: a page without a link of its own.) */
const openSession = (link: RemoteLink | null) => {
  const state = link?.get();
  return !state ? 0 : state.state === "open" ? state.sessionAt ?? 0 : null;
};

function DeviceCover({ game, onPlain }: CoverProps) {
  const { run } = useDeckActions(), link = useLink(), at = useSyncExternalStore(link?.subscribe ?? never, () => openSession(link));
  const root = useRef<HTMLSpanElement>(null);
  /** The game whose picture stands there. */
  const shown = useRef<string | null>(null);
  const known = () => (at === session ? coverCache.get(game.id) : undefined);
  const [src, setSrc] = useState(known);
  useEffect(() => {
    if (at === null || shown.current === game.id) return;
    shown.current = null;
    return ask(at, { id: game.id, frame: root.current?.parentElement ?? null, near: 2, hear: setSrc,
      ask: async () => await run("games.cover", { id: game.id }, { quiet: true }) ?? (openSession(link) === null ? undefined : null) });
  }, [at, game.id, run, link]);
  // A picture that cannot be fetched under an address of this session cannot be read by the PC; under another one it only
  // came too late.
  return <CoverPicture ref={root} game={game} src={src} onPlain={onPlain} onShown={() => { shown.current = game.id; }} onBroken={() => setSrc(known() === src ? null : undefined)} />;
}

/** A game's cover on the card of the devices. */
export const CardCover = (props: CoverProps) => (hostRole() === "remote" ? <DeviceCover {...props} /> : <GameCover {...props} />);
