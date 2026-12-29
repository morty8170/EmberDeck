// One key of the capture card: symbol, name and a line for its state; for a moment the picture it took, where the card has no other
// place for it.
import { useState, type CSSProperties } from "react";
import { useProfile } from "../DeckContext";
import { Camera, Check, History, LayoutGrid, Monitor, SquareDashedMousePointer, TriangleAlert } from "lucide-react";
import { FitLabel } from "../FitLabel";
import { t } from "../i18n";
import "../locales/en-capture-pc";
import { useDirectGesture } from "../widgets/direct/useDirectGesture";
import type { CaptureKey, KeyFace, KeyName } from "./captureKeys";
import { CapturePicture } from "./CaptureParts";
import type { CaptureState } from "./captureTypes";
import { ScreensGlyph } from "./ScreensGlyph";

/** A key with everything it says right now. `spoken`: its whole name, from the wordings that stand on the tile. */
export interface ShownKey { at: CaptureKey; name: KeyName; face: KeyFace; spoken: (name: string, line: string) => string }

/** The picture in the key itself, and below it how it went: a check mark, or a warning where not all of it went well. */
const Taken = ({ id, face, onShown }: { id: string; face: KeyFace; onShown?: (text: string) => void }) => <><CapturePicture id={id} />
  <span className="cap-strip" data-flaw={face.flaw || undefined}>{face.done && (face.flaw ? <TriangleAlert aria-hidden="true" /> : <Check aria-hidden="true" />)}<FitLabel wraps options={face.words ? [...face.words, ""] : [""]} onShown={onShown} /></span></>;

/** The tile the other keys stand behind: "+2", or the whole card as a door to them. It answers for a key nobody sees, so no capture
 * ends without a word. `narrow`: it has no room for a picture. */
export function MoreTile({ keys, hidden, narrow, onTap }: { keys: ShownKey[]; hidden: ShownKey[]; narrow: boolean; onTap: () => void }) {
  const door = hidden.length === keys.length, told = hidden.find(({ face }) => face.answer), face = told?.face, wrong = face?.tone === "wrong" || !!face?.flaw;
  const label = [door ? `${t("Aufnahme")} · ${t("Alle zeigen")}` : t("Alle zeigen: {count} Tasten, {more} weitere", { count: keys.length, more: hidden.length }), ...(face?.words ? [told!.name.names[0], face.words[0]] : [])].join(", ");
  return <button type="button" className="deck-tile cap-key cap-more" data-tone={face?.tone === "wrong" ? "wrong" : undefined} data-picture={face?.picture && !narrow ? "" : undefined} aria-label={label} title={label} onClick={onTap}>
    {face?.picture && !narrow ? <Taken id={face.picture} face={face} /> : <>
      {wrong ? <TriangleAlert aria-hidden="true" /> : face?.done ? <Check aria-hidden="true" /> : door ? <Camera aria-hidden="true" /> : <LayoutGrid aria-hidden="true" />}
      <span>{door ? t("Aufnahme") : `+${hidden.length}`}</span><small><FitLabel options={face?.words ?? [t("Alle zeigen"), t("Alle"), ""]} /></small></>}
  </button>;
}

/** The level steps once a second, and in five steps where the person wants little to move. */
const step = (level: number, calm: boolean) => `${Math.round((calm ? Math.floor(level * 5) / 5 : level) * 1000) / 10}%`;

/** `wording`: which of its names fits. `inside`: the picture shows in the key itself. `onHold`: a clip key that is held leads to the switch for the
 * last seconds, also on a card too small for anything else. */
export function KeyTile({ shown: { at: { screen }, name, face, spoken }, state, wording, inside, onTap, onHold }: { shown: ShownKey; state: CaptureState; wording: number; inside: boolean; onTap: () => void; onHold?: () => void }) {
  const { surface } = useDirectGesture({ onTap, onLongPress: onHold }), more = onHold && t("Gedrückt halten: ein- oder ausschalten");
  const line = face.words ?? name.line, [text, setText] = useState(line[0]), short = name.names[Math.min(wording, name.names.length - 1)], picture = inside && face.picture;
  const label = spoken(short, text), { reducedMotion } = useProfile().settings, fills = face.level !== undefined;
  return <button type="button" {...(onHold ? surface : { onClick: onTap })} className={`deck-tile cap-key${face.tone === "on" ? " on" : ""}`} style={{ ...(onHold && surface.style), ...(fills && { "--level": step(face.level!, reducedMotion !== false) }) } as CSSProperties} data-fills={fills || undefined} data-tone={face.tone === "calm" || face.tone === "on" ? undefined : face.tone} data-picture={picture ? "" : undefined} aria-label={label} aria-description={more} title={more ? `${label}\n${more}` : label}>
    {picture ? <Taken id={picture} face={face} onShown={setText} /> : <>
      {face.tone === "wrong" || face.flaw ? <TriangleAlert aria-hidden="true" /> : name.symbol === "screens" && screen ? <ScreensGlyph screens={state.screens} screen={screen} /> : name.symbol === "area" ? <SquareDashedMousePointer aria-hidden="true" /> : name.symbol === "clip" ? <History aria-hidden="true" /> : name.symbol === "camera" ? <Camera aria-hidden="true" /> : <Monitor aria-hidden="true" />}
      <span>{short}</span><small><FitLabel options={line} onShown={setText} /></small></>}
  </button>;
}
