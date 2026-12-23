// Which group of a device's settings is open. Whoever opens or closes one has chosen: that holds for every device and until
// EmberDeck is closed, and a way that leads to a group (openAt.ts) is such a choice too. Before the first choice "Aussehen"
// stands open wherever all of it has room beside the other four rows, so a high window shows at once what can be set and
// what it does to the device beside it. That is measured on the panel, not guessed from the window's size.
import { useCallback, useLayoutEffect, useState, type RefObject } from "react";
import { flushSync } from "react-dom";

export type SettingsGroup = "look" | "standby" | "rights" | "layout" | "device";
/** null: all closed; undefined: nobody has opened or closed one yet. */
export type OpenGroup = SettingsGroup | null | undefined;

let chosen: OpenGroup;
/** Tests only: nobody has chosen yet. */
export function forgetOpenGroup() { chosen = undefined; }

/** The choice, kept beyond the window's own life. */
export function useOpenGroup() {
  const [group, setGroup] = useState(chosen);
  return [group, useCallback((next: SettingsGroup | null) => { chosen = next; setGroup(next); }, [])] as const;
}

/** The group to show in this panel: the chosen one, else "Aussehen" where nothing has to scroll for it. It is settled
 * before the first paint, and again once the window has got another size; nothing else opens or closes it. */
export function useShownGroup(panel: RefObject<HTMLElement | null>, group: OpenGroup): SettingsGroup | null {
  const [room, setRoom] = useState(true), byItself = group === undefined;
  useLayoutEffect(() => {
    const element = panel.current;
    if (!byItself || !element) return;
    // Asked while "Aussehen" is open.
    const hasRoom = () => element.clientHeight > 0 && element.scrollHeight <= element.clientHeight;
    setRoom(hasRoom());
    let timer: number | undefined;
    const again = () => { flushSync(() => setRoom(true)); if (!hasRoom()) flushSync(() => setRoom(false)); };
    const resized = () => { window.clearTimeout(timer); timer = window.setTimeout(again, 150); };
    window.addEventListener("resize", resized);
    return () => { window.clearTimeout(timer); window.removeEventListener("resize", resized); };
  }, [panel, byItself]);
  return byItself ? (room ? "look" : null) : group;
}
