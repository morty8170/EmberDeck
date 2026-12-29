// The person's screens to choose from, drawn as they stand on the desk (deskMap.ts): for the card's settings, where several can be
// chosen, and for a key whose screen is gone, where one tap is enough.
import { useRef, type CSSProperties } from "react";
import { Check } from "lucide-react";
import { useSnapshot } from "../DeckContext";
import { useElementSize } from "../featureHooks";
import { t } from "../i18n";
import "../locales/en-capture";
import { screenName } from "../screens/screenNames";
import { px } from "./CaptureParts";
import type { CaptureScreen } from "./captureTypes";
import { deskMap } from "./deskMap";

/** `chosen`: the screens that are on, each a switch of its own; without it a tap only picks one. */
export function ScreenMap({ screens, chosen, onPick, label }: { screens: readonly CaptureScreen[]; chosen?: (screen: CaptureScreen) => boolean; onPick: (screen: CaptureScreen) => void; label: string }) {
  const monitors = useSnapshot((s) => s.monitors), box = useRef<HTMLDivElement>(null), { width } = useElementSize(box);
  const placed = screens.map(({ monitor }) => monitors.find(({ id }) => id === monitor));
  const boxes = width && placed.every((m) => !!m) ? deskMap(placed.map((m) => m!), width, 250) : null;
  const high = boxes ? Math.max(...boxes.map((b) => b.y + b.height)) : 0, left = boxes ? (width - Math.max(...boxes.map((b) => b.x + b.width))) / 2 : 0;
  return <div ref={box} className="screen-map" role="group" aria-label={label} data-drawn={boxes ? "" : undefined} style={boxes ? { height: px(high + 1) } : undefined}>
    {screens.map((screen, i) => {
      const on = chosen?.(screen), m = placed[i], at = boxes?.[i], size = m ? `${m.width} × ${m.height}` : "", roomy = !at || (at.height >= 78 && at.width >= 124);
      // One screen beside EmberDeck is called that already.
      const main = screen.main && screenName(screen) !== t("Hauptbildschirm") && t("Hauptbildschirm");
      return <button key={screen.monitor} type="button" className="screen-tile" aria-pressed={on} aria-label={[screenName(screen), size, main].filter(Boolean).join(", ")} onClick={() => onPick(screen)}
        style={at && { left: px(left + at.x), top: px(at.y), width: px(at.width), height: px(at.height) } as CSSProperties}>
        <strong>{on && <Check aria-hidden="true" />}{screenName(screen)}</strong>{size && <small>{size}</small>}{main && roomy && screens.length > 1 && <em>{main}</em>}</button>;
    })}
  </div>;
}
