// The weather card as the button that opens its sheet (lane L9i1): transparent over the card, at least 44 × 44 px, with a
// small chevron so it can be seen that a tap opens more. Press and keyboard focus show through remote.css (.info-cover),
// the device page's own stylesheet, so all of it works before the sheets (ReadOnlyDirect.tsx) are loaded. The parent is
// positioned.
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

/** Over the whole card, never smaller than a finger. */
const coverStyle: CSSProperties = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
  minWidth: 44, minHeight: 44, zIndex: 1, padding: 0, border: 0, borderRadius: "inherit" };

/** `title`: what a mouse reads over it on the PC, as the names under the button are out of its reach. */
export const InfoCover = ({ name, title, onOpen, ref }: { name: string; title?: string; onOpen: () => void; ref?: Ref<HTMLButtonElement> }) =>
  <button ref={ref} type="button" className="info-cover" aria-haspopup="dialog" aria-label={name} title={title} style={coverStyle} onClick={onOpen} />;
/** The chevron, a part of the card's first line. */
export const InfoCue = () => <span className="info-cue" aria-hidden="true" style={{ flex: "none", display: "grid", marginInlineStart: "auto", opacity: .6 }}><ChevronRight size={14} strokeWidth={2} /></span>;
