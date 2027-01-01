// The capture card on a phone or tablet, with the right "PC-Steuerung": a tap captures at the PC, and the file stays there. Equal
// tiles that fill the card (widgets/direct/EvenTiles.tsx), one for every key the card has on the PC. No picture ever comes here. A clip key
// leads to the switch for the last seconds while they are off, and when it is held (useDeviceTaps.tsx). Loaded only there
// (widgets/lateCards.tsx).
import { Camera, Check, History, Monitor, TriangleAlert } from "lucide-react";
import { t } from "../i18n";
import "../locales/en-capture";
import "../locales/en-phonefit";
import type { Widget } from "../types";
import { DeckTile, type DeckTileProps } from "../widgets/Controls";
import { EvenTiles, type EvenTile } from "../widgets/direct/EvenTiles";
import { useDirectGesture } from "../widgets/direct/useDirectGesture";
import { Nothing } from "../widgets/Nothing";
import { screenNames } from "../screens/screenNames";
import { AREA, shownCaptureKeys } from "./captureGrammar";
import { keyName } from "./captureKeys";
import { spokenKey } from "./captureSpoken";
import { captureWords as words } from "./captureWords";
import { useDeviceTaps } from "./useDeviceTaps";

/** A tile that is held for something else than its tap. */
function HeldTile({ onHold, holds, ...tile }: DeckTileProps & { onHold: () => void; holds: string }) {
  const { surface } = useDirectGesture({ onLongPress: onHold });
  return <DeckTile {...tile} surface={{ ...surface, "aria-description": holds }} />;
}

export function DeviceCapture({ widget }: { widget: Widget }) {
  // An area is chosen with the mouse at the PC.
  const chosen = shownCaptureKeys(widget.config.captureKeys).filter((key) => key !== AREA), { read, unanswered, keys, said, sheet } = useDeviceTaps(chosen);
  if (!chosen.length) return <Nothing icon={Camera} title={t("Nur am PC")} detail={t("Einen Bereich oder ein Fenster wählst du mit der Maus am PC.")} />;
  if (!read) return <Nothing icon={Camera} title={unanswered ? t("PC antwortet nicht") : t("Wird gelesen …")} />;

  const all = keys.map(({ at }) => at), single = all.filter(({ seconds }) => !seconds).length === 1;
  const tiles = keys.map(({ at: key, face, tap, hold }): EvenTile => {
    const { names, line, symbol } = keyName(key, all), { screen } = key;
    // One screen: where the picture goes as well, not only of which monitor it is.
    const says = (face.words ?? (single && !key.seconds ? words.onPc(screen && screen.place !== "only" ? screenNames(screen) : undefined) : line)).filter(Boolean);
    const tile = { icon: face.tone === "wrong" ? TriangleAlert : face.done ? Check : symbol === "clip" ? History : symbol === "camera" || single ? Camera : Monitor,
      title: names[0], short: names.slice(1), state: says[0], shortState: says.slice(1), level: face.level, refused: face.rests, className: face.tone === "on" ? "on" : "", label: spokenKey(key, names[0], says[0], face.words?.[0]), onClick: tap };
    return { names, bar: !!key.seconds, node: hold ? <HeldTile key={key.key} {...tile} onHold={hold} holds={t("Gedrückt halten: ausschalten")} /> : <DeckTile key={key.key} {...tile} /> };
  });
  return <>
    <EvenTiles title={t("Aufnahme")} icon={<Camera size={20} />} live tiles={tiles} />
    <span className="sr-only" role="status">{said}</span>
    {sheet}
  </>;
}
