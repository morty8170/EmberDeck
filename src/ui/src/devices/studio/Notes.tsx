// Quiet notes at the lower end of the left column: only the list above them gets shorter, the stage and the bars stay where
// they are. Each one is one short line with what can be done about it.
import "../../locales/en-remote-pc";
import "../../locales/en-studio";
import { useMemo } from "react";
import { t } from "../../i18n";
import { layoutOrientation } from "../../remote/orientation";
import { CenterHints } from "../CenterHints";
import { widgetName } from "../HiddenWidgets";
import { unplaced } from "../layout/follow";
import { tidyPage, unplacedToNewPage } from "../layout/model";
import type { PageSet } from "../layout/types";
import { widenedPages } from "../widened";
import { useStudioRoomContext } from "./store";

/** An update arranged the turned side of old pages anew (oldStrips.ts): how it was before is one tap away. Both answers are
 * one step of the history, which only runs beside the pages. */
function WidenedNote() {
  const { layout, half, answerWidened } = useStudioRoomContext();
  const pages = layout ? widenedPages(layout) : [];
  if (!layout || !pages.length || half !== "design") return null;
  return <div className="st-note" role="note">
    <p>{pages.length === 1 ? t("Das Update hat die Queransicht von „{name}“ neu angeordnet. Das Hochformat ist gleich geblieben.", { name: pages[0].name || layout.name })
      : t("Das Update hat die Queransicht von {n} Seiten neu angeordnet. Das Hochformat ist gleich geblieben.", { n: pages.length })}</p>
    <span>
      <button type="button" className="text-button" onClick={() => answerWidened(true)}>{t("Rückgängig")}</button>
      <button type="button" className="text-button" onClick={() => answerWidened(false)}>{t("So lassen")}</button>
    </span>
  </div>;
}

function SharedNote() {
  const { sharedBy, edit, half } = useStudioRoomContext();
  if (sharedBy < 2 || half !== "design") return null;
  return <div className="st-note" role="note">
    <p>{t("Diese Anordnung gilt für {n} Geräte.", { n: sharedBy })}</p>
    <span><button type="button" className="text-button" onClick={() => edit.ownCopy()}>{t("Nur für dieses Gerät")}</button></span>
  </div>;
}

/** Cards the device leaves out when it is held upright: an old page arranged by hand there is full without them (turned, every
 * card has its place). The page shown comes first, then the others. Both ways out are one step of the history. */
function LeftOutNote() {
  const { studio, layout, half, apply } = useStudioRoomContext(), { set, page, side } = studio;
  const at = [page, ...set.pages.keys()].find((index) => unplaced(set.pages[index], "portrait").length);
  const ways = useMemo(() => (at === undefined ? null : { here: tidyPage(set, at, "portrait"), away: unplacedToNewPage(set, at, "portrait") }), [set, at]);
  // A device that is never held upright leaves nothing out; whoever looks at that side sees why a card is missing there.
  if (half !== "design" || at === undefined || !ways || (side === "landscape" && layoutOrientation(layout) === "landscape")) return null;
  const cards = unplaced(set.pages[at], "portrait"), n = cards.length, select = cards[0].id, name = widgetName(cards[0]), { here, away } = ways;
  const nameOf = ({ pages }: PageSet, index: number) => pages[index].name || t("Seite {v}", { v: index + 1 }), where = nameOf(set, at), all = t("Im Hochformat hat jetzt alles Platz.");
  const makeRoom = () => { if (apply(here, { page: at, select, message: all })) studio.turn("portrait"); };
  return <div className="st-note st-sign" data-tone="warn" role="note">
    <p className="st-sign-text"><i className="st-sign-dot" aria-hidden="true" />{n === 1 ? t("Im Hochformat passt „{name}“ nicht auf „{page}“.", { name, page: where })
      : t("Im Hochformat passen {n} Widgets nicht auf „{page}“: {names}.", { n, page: where, names: cards.map(widgetName).join(", ") })}
      {!here && !away && <> {t("Entferne dort ein Widget oder verschiebe eines auf eine andere Seite.")}</>}</p>
    {(here || away) && <span>
      {here && <button type="button" className="text-button" onClick={makeRoom}>{t("Platz machen")}</button>}
      {away && <button type="button" className="text-button" onClick={() => apply(away.set, { page: away.page, select, message: n === 1 ? t("„{name}“ liegt jetzt auf „{page}“.", { name, page: nameOf(away.set, away.page) }) : all })}>{t("Auf eine neue Seite")}</button>}
    </span>}
  </div>;
}

export function Notes() {
  const { status, remote } = useStudioRoomContext();
  return <div className="st-notes">
    {status ? <CenterHints status={status} /> : remote.failed ? <div className="st-note" role="alert"><p>{t("Der Stand von Handy & Tablet ließ sich nicht lesen.")}</p>
      <span><button type="button" className="text-button" onClick={() => void remote.read()}>{t("Erneut lesen")}</button></span></div> : null}
    <LeftOutNote />
    <SharedNote />
    <WidenedNote />
  </div>;
}
