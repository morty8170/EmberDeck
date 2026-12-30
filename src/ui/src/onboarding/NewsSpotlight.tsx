// "Neu in EmberDeck" once after an update, as a large card over the deck (instead of the small card top right): the
// version, everything its summary lists (onboarding/whatsNew.ts), the short tour when the version has one, and the way
// to all release notes. It stays a hint card (HintCard.tsx): no dialog, it takes no focus, blocks no update or dialog,
// a tap beside it or Escape closes it like "Schließen", and it closes by itself after 25 s (the line along the bottom
// edge; it waits while the pointer or the focus is on it and while EmberDeck is hidden). Loads with its part (App), the
// PC only, so its styles do not count to the start (bundleBudget.ts).
//
// After the update that brought the designs Classic and Glass the card asks for one first (`design`, once:
// designQuestionDue in newsTour.ts); "Weiter" leads to what's new. A tap on a design shows it at once, on the deck behind
// the card too. "Schließen", Escape, "Weiter" and a design chosen end the question. A tap beside the card is no answer, and
// the step never closes by itself while someone chooses: untouched for ten minutes nobody is there. Both mean "later", the
// card goes and comes again at the next start (without the question if a design was chosen).
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { useProfile } from "../DeckContext";
import { DesignChoice } from "../DesignChoice";
import { HintCard } from "../HintCard";
import { t } from "../i18n";
import type { Usage } from "../types";
import { useReleaseNotes } from "./releaseNotes";
import "../locales/en-tours34";
import "../locales/en-whatsnew34";
import "../locales/en-whatsnew35";
import "../locales/en-whatsnew36";
import "../locales/en-whatsnew37";
import "../styles/news.css";

/** How long what's new stays without being touched; then it closes like "Schließen" (seen, the tour stays in the help). */
export const newsCardMs = 25_000;
/** How long the design question waits for someone (only while EmberDeck is visible: App.tsx, hintAside). */
export const designWaitMs = 600_000;

export function NewsSpotlight({ version, tour, earlier = false, design = false, designOnly = false, usage = null, onClose, onAll, onTour, onNext, onPostpone }: {
  version: string;
  tour: boolean;
  /** More skipped tours than the card carries: one calm line points to Hilfe & Info (no extra buttons). */
  earlier?: boolean;
  /** Asks for the design, Classic or Glass, before what's new; `onNext` leads on. */
  design?: boolean;
  /** Nothing follows the question (a quiet version, whatsNew.ts). */
  designOnly?: boolean;
  /** The PC's usage (null while unknown): phones and tablets follow the PC's design unless they have their own. */
  usage?: Usage | null;
  onClose: () => void;
  /** "Alle Neuerungen" / "Mehr ansehen": the help with all release notes. */
  onAll: () => void;
  onTour: () => void;
  /** "Weiter" after the question about the design. */
  onNext?: () => void;
  /** The question waits for the next start: the card goes, and nothing counts as seen. */
  onPostpone?: () => void;
}) {
  const { reducedMotion, interfaceDesign, onboarding } = useProfile().settings;
  // The version of before the update, as it was when the card came: closing the card counts this one as seen.
  const [seen] = useState(onboarding?.seenVersion);
  // Loaded already when the card comes from useTour (it offers what's new only with the notes there).
  const notes = useReleaseNotes();
  const items = notes?.cardRelease(seen, version)?.items ?? [];
  const later = useEffectEvent(() => onPostpone?.());
  useEffect(() => {
    if (!design) return;
    const timer = window.setTimeout(() => later(), designWaitMs);
    return () => window.clearTimeout(timer);
  }, [design, interfaceDesign]);
  // "Weiter" with the keyboard: its button goes, so the focus moves to the heading of what follows. A tap leaves the
  // focus out of the card (it takes none by itself), so the card can close by itself again.
  const heading = useRef<HTMLHeadingElement>(null);
  const goOn = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0) heading.current?.focus(); else event.currentTarget.blur();
    onNext?.();
  };
  return <HintCard className={`news-spotlight${design ? " asking" : ""}`} backdrop label={t("Neu in Version {version}", { version })} onDismiss={onClose}
    onBeside={design ? onPostpone : undefined} autoClose={design ? undefined : { ms: newsCardMs, reducedMotion }} actions={<>
      <button className="secondary-button" onClick={onClose}>{t("Schließen")}</button>
      {design ? designOnly ? <button key="done" className="primary-button" onClick={onClose}>{t("Fertig")}</button>
        : <button key="next" className="primary-button" onClick={goOn}>{t("Weiter")}</button>
        : tour
          ? <>
            <button className="secondary-button" onClick={onAll}>{t("Alle Neuerungen")}</button>
            <button className="primary-button" onClick={onTour}>{t("Neuheiten zeigen")}</button>
          </>
          : <button key="all" className="primary-button" onClick={onAll}>{t("Mehr ansehen")}</button>}
    </>}>
    <div className="news-head">
      <span className="news-icon" aria-hidden="true"><Sparkles size={26} /></span>
      <h2 ref={heading} tabIndex={-1}>{t("Neu in EmberDeck")}{" "}<span className="news-version">{version}</span></h2>
    </div>
    {design ? <>
      <p className="news-lead">{t("EmberDeck gibt es jetzt in zwei Designs. Dein Layout, deine Farben und deine Einstellungen bleiben, wie sie sind.")}</p>
      <DesignChoice title={t("Welches Design gefällt dir?")} />
      <p className="muted news-tour">{t("Ein Tipp zeigt es sofort. Ändern kannst du es jederzeit unter Einstellungen → Aussehen → Themes.")}
        {(usage === "devices" || usage === "both") && <>{" "}{t("Es gilt auch auf Handy und Tablet, solange ein Gerät kein eigenes Design hat.")}</>}</p>
    </> : <>
      <ul className="news-items">{items.slice(0, 6).map((item) => <li key={item}><Check size={18} aria-hidden="true" /><span>{item}</span></li>)}</ul>
      {tour && <p className="muted news-tour">{t("Eine kurze Tour zeigt dir direkt auf dem Dashboard, wo das Neue zu finden ist.")}</p>}
      {earlier && <p className="muted news-tour">{t("Touren zu früheren Versionen findest du unter Hilfe & Info.")}</p>}
    </>}
  </HintCard>;
}
