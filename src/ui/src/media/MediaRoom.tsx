// What lies behind the player: the cover once more, large and soft (coverTones.ts makes one small picture of it per title, so
// nothing is blurred while it is shown), or the theme's own calm ground while nothing plays, the title has no cover, or
// "Albumcover als Hintergrund" is switched off. Between two titles one short fade; while a game runs and with "Bewegung
// reduzieren" the change is at once (mediaRoom.css). App puts it between the theme's wallpaper, which it covers and which is not
// painted then, and the view "Medien"; the window and the sheet of a card have it inside.
import { useRef, useState } from "react";
import { useProfile, useSnapshot } from "../DeckContext";
import { useCoverLook } from "./coverTones";
import "./mediaRoom.css";

/** The pictures on top of each other, the newest last; "" is the theme's ground. */
export function CoverRoom() {
  const own = useProfile().settings.dynamicBackground ?? true, cover = useSnapshot((s) => (own && s.media?.available ? s.media.cover : null) ?? null);
  const { state, picture, ground } = useCoverLook(cover);
  // (While the first cover is read, the ground waits; one that nobody may read is none.)
  const now = state === "read" && picture ? picture : "", [layers, setLayers] = useState<{ id: number; picture: string; ground?: string }[]>(() => [{ id: 0, picture: now, ground }]), next = useRef(1);
  if (layers.at(-1)!.picture !== now && state !== "reading") setLayers([...layers.slice(-1), { id: next.current++, picture: now, ground }]);
  return <div className="media-room" aria-hidden="true">{layers.map(({ id, picture: at, ground: under }, i) => <i key={id} data-new={i > 0 || undefined} style={at ? { backgroundImage: `url("${at}")`, backgroundColor: under } : undefined}
    onAnimationEnd={() => setLayers((all) => all.slice(-1))} />)}</div>;
}
