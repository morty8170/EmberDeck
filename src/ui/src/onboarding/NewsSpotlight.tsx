// "Neu in EmberDeck" once after an update, as a large card over the deck (instead of the small card top right): the
// version, everything its summary lists (onboarding/whatsNew.ts), the short tour when the version has one, and the way
// to all release notes. It stays a hint card (HintCard.tsx): no dialog, it takes no focus, blocks no update or dialog,
// a tap beside it or Escape closes it like "Schließen", and it closes by itself after 25 s (the line along the bottom
// edge; it waits while the pointer or the focus is on it and while EmberDeck is hidden). Loads with its part (App), the
// PC only, so its styles do not count to the start (bundleBudget.ts).
import { Check, Sparkles } from "lucide-react";
import { useProfile } from "../DeckContext";
import { HintCard } from "../HintCard";
import { t } from "../i18n";
import { useReleaseNotes } from "./releaseNotes";
import "../styles/news.css";

/** How long what's new stays without being touched; then it closes like "Schließen" (seen, the tour stays in the help). */
export const newsCardMs = 25_000;

export function NewsSpotlight({ version, tour, earlier = false, onClose, onAll, onTour }: {
  version: string;
  tour: boolean;
  /** More skipped tours than the card carries: one calm line points to Hilfe & Info (no extra buttons). */
  earlier?: boolean;
  onClose: () => void;
  /** "Alle Neuerungen" / "Mehr ansehen": the help with all release notes. */
  onAll: () => void;
  onTour: () => void;
}) {
  const { reducedMotion } = useProfile().settings;
  // Loaded already when the card comes from useTour (it offers what's new only with the notes there).
  const notes = useReleaseNotes();
  const items = notes?.releaseFor(version)?.items ?? [];
  return <HintCard className="news-spotlight" backdrop label={t("Neu in Version {version}", { version })} onDismiss={onClose}
    autoClose={{ ms: newsCardMs, reducedMotion }} actions={<>
      <button className="secondary-button" onClick={onClose}>{t("Schließen")}</button>
      {tour
        ? <>
          <button className="secondary-button" onClick={onAll}>{t("Alle Neuerungen")}</button>
          <button className="primary-button" onClick={onTour}>{t("Neuheiten zeigen")}</button>
        </>
        : <button className="primary-button" onClick={onAll}>{t("Mehr ansehen")}</button>}
    </>}>
    <div className="news-head">
      <span className="news-icon" aria-hidden="true"><Sparkles size={26} /></span>
      <h2>{t("Neu in EmberDeck")}{" "}<span className="news-version">{version}</span></h2>
    </div>
    <ul className="news-items">{items.slice(0, 6).map((item) => <li key={item}><Check size={18} aria-hidden="true" /><span>{item}</span></li>)}</ul>
    {tour && <p className="muted news-tour">{t("Eine kurze Tour zeigt dir direkt auf dem Dashboard, wo das Neue zu finden ist.")}</p>}
    {earlier && <p className="muted news-tour">{t("Touren zu früheren Versionen findest du unter Hilfe & Info.")}</p>}
  </HintCard>;
}
