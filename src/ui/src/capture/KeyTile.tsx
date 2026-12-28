// One key of the capture card: symbol, name and a line for its state; for a moment the picture it took, where the card has no other
// place for it.
import { useState } from "react";
import { Camera, Check, Monitor, TriangleAlert } from "lucide-react";
import { FitLabel } from "../FitLabel";
import type { CaptureKey, KeyFace, KeyName } from "./captureKeys";
import { CapturePicture } from "./CaptureParts";
import type { CaptureState } from "./captureTypes";
import { ScreensGlyph } from "./ScreensGlyph";

/** A key with everything it says right now. `spoken`: its whole name, from the wordings that stand on the tile. */
export interface ShownKey { at: CaptureKey; name: KeyName; face: KeyFace; spoken: (name: string, line: string) => string }

/** `wording`: which of its names fits. `inside`: the picture shows in the key itself. */
export function KeyTile({ shown: { at: { screen }, name, face, spoken }, state, wording, inside, onTap }: { shown: ShownKey; state: CaptureState; wording: number; inside: boolean; onTap: () => void }) {
  const line = face.words ?? name.line, [text, setText] = useState(line[0]), short = name.names[Math.min(wording, name.names.length - 1)], picture = inside && face.picture;
  const label = spoken(short, text);
  return <button type="button" className="deck-tile cap-key" data-tone={face.tone === "calm" ? undefined : face.tone} data-picture={picture ? "" : undefined} aria-label={label} title={label} onClick={onTap}>
    {picture ? <><CapturePicture id={picture} /><span className="cap-strip">{face.done && <Check aria-hidden="true" />}<FitLabel options={face.words ? [...face.words, ""] : [""]} onShown={setText} /></span></> : <>
      {face.tone === "wrong" ? <TriangleAlert aria-hidden="true" /> : name.symbol === "screens" && screen ? <ScreensGlyph screens={state.screens} screen={screen} /> : name.symbol === "camera" ? <Camera aria-hidden="true" /> : <Monitor aria-hidden="true" />}
      <span>{short}</span><small><FitLabel options={line} onShown={setText} /></small></>}
  </button>;
}
