// The home switches' card on the PC: tiles of one size that fill the card, with whole names and the state wherever there is
// room, divided as on a phone or tablet (evenGrid.ts). What does not fit stands behind "+N", a tile like the others or a
// narrow one beside them, which lists every chosen switch. Loaded with the first such card (extraWidgets.tsx); the look is
// homePanel.css.
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement } from "react";
import { LayoutGrid, Lightbulb } from "lucide-react";
import { useProfile } from "../DeckContext";
import { Dialog } from "../dialogs";
import { cardTextScale, useElementSize } from "../featureHooks";
import { FitLabel } from "../FitLabel";
import { t } from "../i18n";
import { emWidth } from "../textWidth";
import { evenGrid } from "./direct/evenGrid";
import "./homePanel.css";

/** Never rounded up: a name fills its line exactly where it decides about the letters' size. */
const px = (value: number) => `${Math.floor(value * 100) / 100}px`;

/** `node`: a tile (`.home-control`: symbol, name, state) with a key; `names`: what its name says. */
export function HomePanel({ tiles }: { tiles: readonly { names: readonly string[]; node: ReactElement }[] }) {
  const box = useRef<HTMLDivElement>(null), { width, height } = useElementSize(box), { fontScale } = useProfile().settings;
  const [{ gap, scale }, setType] = useState({ gap: 8, scale: 1 }), [all, setAll] = useState(false);
  // The text size stops growing on small cards (design/cardText.css): read again with either.
  useLayoutEffect(() => {
    const gap = parseFloat(getComputedStyle(box.current!).columnGap) || 8, scale = cardTextScale(box.current!);
    setType((old) => old.gap === gap && old.scale === scale ? old : { gap, scale });
  }, [width, height, fontScale]);
  const g = evenGrid(tiles, { width, height, gap, scale, em: emWidth(620, 14) }, true);
  return <div ref={box} className="home-controls" data-look={g.look} data-lines={g.lines} data-state={g.state || undefined} data-slim={g.slim > 0 || undefined}
    style={{ gridTemplateColumns: `repeat(${g.cols},minmax(0,1fr))${g.slim ? ` ${px(g.slim)}` : ""}`, gridTemplateRows: `repeat(${g.rows},minmax(0,1fr))`, rowGap: px(g.apart),
      "--tile-font": px(g.font), "--tile-small": px(g.small), "--tile-icon": px(g.icon), "--tile-space": px(g.space), "--tile-side": px(g.side), "--tile-text": px(g.text + 1),
      "--tile-spare": px(g.spare), "--tile-top": px(g.top), "--tile-corner": px(g.round) } as CSSProperties}>
    {tiles.slice(0, g.shown).map(({ node }) => node)}
    {g.hidden > 0 && <button className="home-control home-more" onClick={() => setAll(true)} aria-haspopup="dialog"
      aria-label={t("Alle zeigen: {count} Schalter, {more} weitere", { count: tiles.length, more: g.hidden })}>
      <LayoutGrid size={24} /><span>+{g.hidden}</span><small><FitLabel options={[t("Alle zeigen"), t("Alle")]} /></small>
    </button>}
    {all && <Dialog icon={<Lightbulb size={24} />} title={t("Home-Schalter")} onClose={() => setAll(false)}>
      <div className="home-controls home-controls-all">{tiles.map(({ node }) => node)}</div>
    </Dialog>}
  </div>;
}
