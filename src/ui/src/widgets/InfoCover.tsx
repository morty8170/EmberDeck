// A value of a read-only card in its normal look as the button that opens its sheet (lane L9i1: the network card's
// download, upload and ping, the weather card): transparent over the value, at least 44 × 44 px, with a small chevron so
// it can be seen that a tap opens more. Press and keyboard focus show through remote.css (.info-cover), the device
// page's own stylesheet, so all of it works before the sheets (ReadOnlyDirect.tsx) are loaded. The parent is positioned.
import type { CSSProperties, ReactNode, Ref } from "react";
import { createPortal } from "react-dom";
import { ChevronRight } from "lucide-react";
import type { PartState } from "../lazyPart";

const pendingStyle: CSSProperties = { position: "fixed", left: 16, right: 16, bottom: "calc(16px + env(safe-area-inset-bottom, 0px))", zIndex: "var(--z-sheet)",
  padding: 12, borderRadius: 16, background: "#1b1c22", color: "#f1f1f3", boxShadow: "0 -8px 30px #0008" };
/** The frame of a sheet that is not there yet (lazyPart's `frame`): nothing for the first moment, then the usual loading
 * line – or the message with "Erneut versuchen" when the file is missing – in a calm panel at the bottom of the page
 * (in the page's root like the sheet: a card may keep fixed parts in its own box). A second tap on the value closes it. */
export function pendingSheetFrame(content: ReactNode, state: PartState): ReactNode {
  if (state === "waiting" || typeof document === "undefined") return null;
  return createPortal(<div className="info-sheet-pending" style={pendingStyle}>{content}</div>, document.querySelector(".app") ?? document.body);
}

/** Over the whole value and only over it, never smaller than a finger: the device page makes each box that holds a cover
 * at least 44 px high (remote.css), so the button never reaches over a neighbouring value. */
const coverStyle: CSSProperties = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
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
