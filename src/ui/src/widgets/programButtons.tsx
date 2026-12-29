// A shortcuts card with buttons of its own for the program in front (WidgetConfig.programs). Off by default, so it loads with the first
// card that has it switched on, never on a phone or tablet; the PC looks for the program in front only while such a card is shown.
import { useEffect, useRef, useState, type ComponentType } from "react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import type { ShortcutTilesProps } from "./Shortcuts";
import "./programButtons.css";

/** So long after a press nothing changes, and so long after a change a tap means what stood there before. */
const REST = 600, FRESH = 350;
/** Such cards on the screen: the PC looks for the program in front while there is one. */
let following = 0;

export function ProgramTiles({ Tiles, ...props }: ShortcutTilesProps & { Tiles: ComponentType<ShortcutTilesProps> }) {
  const { run } = useDeckActions(), box = useRef<HTMLDivElement>(null), programs = props.config?.programs ?? [], front = useSnapshot((snapshot) => snapshot.activity?.front ?? null);
  const wanted = programs.find(({ exe, shortcuts }) => exe === front && shortcuts.length)?.exe ?? null;
  const [shown, setShown] = useState(wanted), press = useRef({ down: false, at: -REST }), changed = useRef(-FRESH);
  useEffect(() => {
    if (++following === 1) void run("programs.follow", { shown: true }, { quiet: true });
    return () => { if (--following === 0) void run("programs.follow", { shown: false }, { quiet: true }); };
  }, [run]);
  useEffect(() => {
    const element = box.current!, down = () => { press.current = { down: true, at: performance.now() }; }, up = () => { if (press.current.down) press.current = { down: false, at: performance.now() }; };
    element.addEventListener("pointerdown", down, true);
    for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, up, true);
    return () => { element.removeEventListener("pointerdown", down, true); for (const type of ["pointerup", "pointercancel"]) window.removeEventListener(type, up, true); };
  }, []);
  useEffect(() => {
    if (wanted === shown) return;
    let timer = 0;
    const look = () => { const rest = REST - (performance.now() - press.current.at); if (press.current.down || rest > 0) timer = window.setTimeout(look, press.current.down ? 100 : rest); else { changed.current = performance.now(); setShown(wanted); } };
    look();
    return () => window.clearTimeout(timer);
  }, [wanted, shown]);
  const page = programs.find(({ exe }) => exe === shown), ids = page?.shortcuts;
  return <div ref={box} className="program-page" data-named={page ? "" : undefined}>{page && <small className="program-name" role="status">{page.name}</small>}<Tiles {...props} config={ids ? { shortcutIds: ids } : props.config} fresh={() => performance.now() - changed.current < FRESH} /></div>;
}
