// The bar below the device and its pages: the two sides at the left, the chosen card's tools at the right. Every control
// has its place from the bar's width, the language and the text size alone (barRoom.tsx, bars.css).
import { language } from "../../i18n";
import { useStep } from "./barRoom";
import { CardTools, CardToolsCopy } from "./CardTools";
import { placesFor } from "./places";
import { SideSwitch, SideSwitchCopy } from "./SideSwitch";
import "./bars.css";

/** What the bar leaves out while it has less and less room: the words in the card's buttons, a little air ("snug"), who
 * arranges a side, the names of the sizes, and last the button that removes the card (it is under "Mehr" then). */
const steps = ["", "words", "words snug", "words states", "words states sizes", "words states sizes remove"] as const;

/** The room here that this window and every wider one has. From 1280 px on the widgets' column grows faster than the window
 * (places.ts), so for a while a wider window has less of it. */
function steadyRoom(bar: HTMLElement) {
  const free = (width: number) => { const { side, pad } = placesFor(width, 0); return width - side - 2 * pad; };
  const here = bar.closest(".phone-studio")?.clientWidth ?? 0;
  let less = 0;
  for (let width = here; width < 2560; width += 10) less = Math.min(less, free(width) - free(here));
  return bar.clientWidth + less;
}

export function BottomBar() {
  const { room, step, copy } = useStep<HTMLDivElement>(steps, language(), steadyRoom);
  return <footer className="st-foot">
    <div ref={room} className="st-foot-row" data-less={step}><SideSwitch /><CardTools tucked={step.includes("remove")} /></div>
    {copy("st-foot-row", <><SideSwitchCopy /><CardToolsCopy /></>)}
  </footer>;
}
