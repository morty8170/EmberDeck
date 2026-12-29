// How long a clip is: the five lengths most people want, one's own that are in use, and "Eigene …" for any other one from 5 seconds to
// 5 minutes. One row for all three places: the card's settings (several, each a key of its own), a button of the shortcut editor and the
// keyboard shortcut (one of them, or everything that is kept).
import { useState } from "react";
import { evenRow } from "../evenRow";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import "../locales/en-capture-pc";
import { clipLengths, clipLongest, clipShortest } from "./captureGrammar";
import { lengthText } from "./captureWords";

const OwnDuration = lazyPart(() => import("../OwnDuration").then((m) => m.OwnDuration));

/** `onPick`: a tap on a length. `onOwn`: one that was set in the picker; it is wanted, also when it stood there already. `onAll`: offers
 * "Alles" in front, chosen while nothing else is. `mayAdd`: asked before the picker opens. */
export function ClipLengths({ label, chosen, onPick, onOwn = onPick, onAll, mayAdd, className = "choice-chips" }: {
  label: string; chosen: readonly number[]; onPick: (seconds: number) => void; onOwn?: (seconds: number) => void; onAll?: () => void; mayAdd?: () => boolean; className?: string;
}) {
  const [own, setOwn] = useState(false), mine = chosen.filter((seconds) => !clipLengths.includes(seconds)).sort((a, b) => a - b);
  const chips = [...(onAll ? [{ name: t("Alles"), on: !chosen.length, pick: onAll }] : []), ...[...clipLengths, ...mine].map((seconds) => ({ name: lengthText(seconds), on: chosen.includes(seconds), pick: () => onPick(seconds) }))];
  return <>
    <div className={`${className} even-row`} role="group" aria-label={label} style={evenRow([...chips.map(({ name }) => name), t("Eigene …")])}>
      {chips.map(({ name, on, pick }) => <button key={name} type="button" aria-pressed={on} className={on ? "active" : ""} onClick={pick}>{name}</button>)}
      <button type="button" aria-haspopup="dialog" onClick={() => { if (!mayAdd || mayAdd()) setOwn(true); }}>{t("Eigene …")}</button>
    </div>
    {own && <OwnDuration title={t("Eigene Länge")} subtitle={t("Von 5 Sekunden bis 5 Minuten.")} fields="ms" min={clipShortest} max={clipLongest} limits={{ short: t("Mindestens 5 Sekunden."), long: t("Höchstens 5 Minuten.") }}
      initial={mine.at(-1) ?? 45} startLabel={t("Übernehmen")} takes onStart={(seconds) => { setOwn(false); onOwn(seconds); }} onClose={() => setOwn(false)} />}
  </>;
}
