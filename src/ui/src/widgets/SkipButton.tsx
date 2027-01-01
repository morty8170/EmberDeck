// "5 Sekunden zurück" and "5 Sekunden vor": the same two buttons in every player that has them (the media card and window of the
// PC, the card and the sheet of a phone or tablet). Where they stand and whether a card has room is the player's own business.
import { RotateCcw, RotateCw } from "lucide-react";
import "../locales/en-media";
import { t } from "../i18n";
import { SKIP_SECONDS } from "../useSeek";

/** Larger than the other symbols: the number inside stays one that can be read. */
const drawn = { height: "64%", width: "auto" };

export function SkipButton({ back = false, onSkip }: { back?: boolean; onSkip: (seconds: number) => void }) {
  const Arrow = back ? RotateCcw : RotateCw, name = back ? t("5 Sekunden zurück") : t("5 Sekunden vor");
  return <button type="button" className="icon-button media-skip" aria-label={name} title={name} onClick={() => onSkip(back ? -SKIP_SECONDS : SKIP_SECONDS)}>
    <Arrow strokeWidth={1.7} style={drawn} aria-hidden="true"><text x="12" y="15.9" textAnchor="middle" fontSize="11" fontWeight="700" stroke="none" fill="currentColor">{SKIP_SECONDS}</text></Arrow>
  </button>;
}
