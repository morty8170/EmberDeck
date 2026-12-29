// A shortcuts card with buttons of its own for the program in front (WidgetConfig.programs). Off by default, so it loads with the first
// card that has it switched on, never on a phone or tablet; the PC looks for the program in front only while such a card is shown.
import { useContext, useEffect, useRef, useState, type ComponentType, type ReactNode, type RefObject } from "react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { SketchContext } from "../widgetContext";
import type { ShortcutTilesProps } from "./Shortcuts";
import "./programButtons.css";

/** So long after a press nothing changes, and so long after a change a tap means what stood there before. */
const REST = 600, FRESH = 350;
/** Such cards on the screen: the PC looks for the program in front while there is one. */
let following = 0;

type TilesProps = ShortcutTilesProps & { Tiles: ComponentType<ShortcutTilesProps> };
export function ProgramTiles(props: TilesProps) {
  const drawn = useContext(SketchContext), { Tiles, ...own } = props;
  // In the editor: the page that is open there, with its name, so it is arranged as on the dashboard. Nothing is looked up.
  return typeof drawn === "string" ? <Page name={drawn}><Tiles {...own} /></Page> : <FrontTiles {...props} />;
}
function Page({ name, box, children }: { name?: string; box?: RefObject<HTMLDivElement | null>; children: ReactNode }) {
  return <div ref={box} className="program-page" data-named={name ? "" : undefined}>{name && <small className="program-name" role="status">{name}</small>}{children}</div>;
}
function FrontTiles({ Tiles, ...props }: TilesProps) {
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
  return <Page name={page?.name} box={box}><Tiles {...props} config={ids ? { shortcutIds: ids } : props.config} fresh={() => performance.now() - changed.current < FRESH} /></Page>;
}
