// A small menu over things that do something when they are tapped (the live dashboard, the shelf). The press that closes it
// does nothing else: a surface over the whole window takes it, and stays until the finger or button is up again.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Popover, type PopoverProps } from "../devices/studio/ui";

/** After a press that moved no click follows. */
const LIFT_MS = 80;
export function Menu({ onClose, ...props }: Omit<PopoverProps, "open">) {
  const shield = useRef<HTMLDivElement>(null), pressed = useRef(false), timer = useRef(0), [over, setOver] = useState(false);
  useEffect(() => {
    // Before the menu hears of the press itself (Popover, on the document).
    const press = (event: PointerEvent) => { if (event.target === shield.current) pressed.current = true; };
    window.addEventListener("pointerdown", press, true);
    return () => { window.removeEventListener("pointerdown", press, true); window.clearTimeout(timer.current); };
  }, []);
  const lifted = () => { if (pressed.current) timer.current = window.setTimeout(onClose, LIFT_MS); };
  return <>
    {createPortal(<div ref={shield} className="menu-shield" onPointerUp={lifted} onPointerCancel={onClose} onClick={() => { if (pressed.current) onClose(); }} onContextMenu={(event) => event.preventDefault()} />, document.querySelector(".app") ?? document.body)}
    <Popover {...props} open={!over} onClose={() => { if (pressed.current) setOver(true); else onClose(); }} />
  </>;
}
