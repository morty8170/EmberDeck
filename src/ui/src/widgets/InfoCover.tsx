// A value of a read-only card in its normal look as the button that opens its sheet (lane L9i1: the network card's
// download, upload and ping, the weather card): transparent over the value, at least 44 × 44 px, with a small chevron so
// it can be seen that a tap opens more. Press and keyboard focus show through remote.css (.info-cover), the device
// page's own stylesheet, so all of it works before the sheets (InfoDirect.tsx) are loaded. The parent is positioned.
import type { CSSProperties, Ref } from "react";
import { ChevronRight } from "lucide-react";

/** Over the whole value, centred, never smaller than a finger (a low row gets a taller target). */
const coverStyle: CSSProperties = { position: "absolute", left: 0, right: 0, top: "50%", transform: "translateY(-50%)", height: "100%",
  minWidth: 44, minHeight: 44, zIndex: 1, padding: 0, border: 0, borderRadius: "inherit" };
/** The chevron: in the top corner of a box, or at the end of a row. */
const cueStyles: Record<"corner" | "end", CSSProperties> = {
  corner: { position: "absolute", top: 4, right: 4, display: "grid", opacity: .6 },
  end: { position: "absolute", top: "50%", right: 2, transform: "translateY(-50%)", display: "grid", opacity: .6 },
};

export function InfoCover({ name, tile, cue = "corner", onOpen, ref }:
  { name: string; tile?: string; cue?: "corner" | "end"; onOpen: (button: HTMLButtonElement) => void; ref?: Ref<HTMLButtonElement> }) {
  return <button ref={ref} type="button" className="info-cover" data-tile={tile} aria-haspopup="dialog" aria-label={name} style={coverStyle}
    onClick={(event) => onOpen(event.currentTarget)}>
    <span className="info-cue" aria-hidden="true" style={cueStyles[cue]}><ChevronRight size={14} strokeWidth={2} /></span>
  </button>;
}
