// One switch as a card of its own on a phone or tablet: the microphone, "Nicht stören", the OLED protection, a single PC
// action. They all have one look (direct/soloFace.ts): the card is the button, with symbol, name and state as large as it
// allows. On is seen without reading, card and symbol take the accent; off they are calm. Loaded only there (Controls.tsx
// DeckTile with `solo`), the panel keeps its tile.
import { useRef, type CSSProperties } from "react";
import { LockKeyhole } from "lucide-react";
import { t } from "../i18n";
import type { DeckTileProps } from "./Controls";
import { linesOf, textEm, useCardRoom, type CardRoom } from "./direct/cardRoom";
import { soloFace, type SoloText } from "./direct/soloFace";
import { useDirectGesture } from "./direct/useDirectGesture";
import { useTapTarget } from "./tapTarget";
import "./soloTile.css";

/** The lock before a state the device may only look at (em, soloTile.css). */
const LOCK = 1.25;
const px = (value: number) => `${Math.round(value * 100) / 100}px`;

/** The look for a card and its numbers for soloTile.css. All of them are as large as the widest switch may be. */
export function soloLook(text: SoloText, room: CardRoom, locked = false) {
  const em = (words: string, light = false) => textEm(words, light ? 500 : 620, room.font) + (light && locked ? LOCK : 0);
  const face = soloFace(text, { ...room, em, widest: Math.max(...[t("Mikrofon"), t("Nicht stören"), t("OLED-Schutz")].map((name) => em(name))) });
  return { face, style: { "--solo-icon": px(face.icon), "--solo-gap": px(face.gap), "--solo-side": px(face.side), "--solo-font": px(face.name.font),
    "--solo-small": px(face.state?.font ?? 0), "--solo-text": px(Math.max(face.name.width, face.state?.width ?? 0) + 1) } as CSSProperties };
}

export function SoloTile({ icon: Icon, title, short = [], state, shortState = [], pressed, disabled = false, refused = false, busy = false, locked = false, onClick, onHold, label, className = "", target }: DeckTileProps) {
  const box = useRef<HTMLButtonElement>(null);
  const { face, style } = soloLook({ names: [title, ...short], states: [state, ...shortState], live: pressed !== undefined }, useCardRoom(box), locked);
  // The name says what the tile shows (WCAG 2.5.3): a shorter wording that is no part of it goes in front.
  const full = `${label ?? `${title}, ${state}`}${locked ? `, ${t("Nur ansehen")}` : ""}`;
  const name = [...[face.name.text, face.state?.text ?? ""].filter((text) => !full.toLowerCase().includes(text.toLowerCase())), full].join(", ");
  const g = useDirectGesture({ onTap: onClick, onLongPress: onHold, label: name, disabled }), finger = useTapTarget(target);
  return <button ref={box} className={`solo-tile ${className}`} data-look={face.look} data-name-lines={face.name.lines} data-state-lines={face.state?.lines}
    aria-pressed={pressed} aria-busy={busy || undefined} aria-disabled={refused || undefined} data-refused={refused || undefined} title={`${title} · ${state}`}
    {...g.surface} {...g.button} onPointerDown={(event) => { finger.down(event); g.surface.onPointerDown(event); }} onClick={(event) => finger.tap(() => g.button.onClick(event))(event)} style={{ ...g.surface.style, ...style }}>
    <span className="solo-tile-icon" aria-hidden="true"><Icon strokeWidth={1.8} /></span>
    <strong>{face.name.text}</strong>
    {face.state && <small>{locked && <LockKeyhole aria-hidden="true" />}{face.state.text}</small>}
  </button>;
}

/** The same look for a card that only says something, such as Discord without a connection: no button. `notes`: what
 * explains it, shown below is the first that fits there in whole lines; the first is part of the card's name anyway. */
export function SoloInfo({ icon: Icon, names, states, notes, off = false, room }: Pick<DeckTileProps, "icon"> & { names: string[]; states: string[]; notes: string[]; off?: boolean; room: CardRoom }) {
  const font = Math.max(12, Math.min(11 + Math.min(room.width, room.height) * .014, 17) * room.scale), width = Math.min(room.width - 28, font * 30);
  const high = (text: string) => linesOf(text, width / font, (words) => textEm(words, 450, room.font)) * font * 1.35;
  const note = notes.find((text) => high(text) <= room.height * .3 - 10);
  const { face, style } = soloLook({ names, states, live: true }, note ? { ...room, height: room.height - high(note) - 8 } : room);
  const whole = `${names[0]}, ${states[0]}. ${notes[0]}`.replace(/\u00a0/g, " ");
  return <div className="solo-info" role="note" aria-label={whole} title={whole} data-off={off || undefined}>
    <div className="solo-tile" data-look={face.look} data-name-lines={face.name.lines} data-state-lines={face.state?.lines} style={style}>
      <span className="solo-tile-icon" aria-hidden="true"><Icon strokeWidth={1.8} /></span>
      <strong>{face.name.text}</strong>
      {face.state && <small>{face.state.text}</small>}
    </div>
    {note && <p style={{ fontSize: px(font), maxWidth: px(width) }}>{note}</p>}
  </div>;
}
