// The contents of the small cards top right (HintCard.tsx): tour offer, what's new, update notice, phone and tablet,
// and community invitation. The first button is always the quiet answer, which Escape inside the card gives too.
import { Smartphone } from "lucide-react";
import { useDeckActions, useProfile } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { HintCard } from "../HintCard";
import { t } from "../i18n";
import { useReleaseNotes } from "../onboarding/releaseNotes";
import { autoUpdateNote } from "../onboarding/updatePolicy";
import type { UpdateMode, UpdateState, Usage } from "../types";

/** After the setup: a short tour, or not. It says what the tour of this usage shows (onboarding/tourChapters.ts,
 * firstTourFor): the dashboard on a panel, the device centre for phone and tablet alone, both for "Beides". */
export function TourOfferCard({ onStart, onDecline, usage = null }: { onStart: () => void; onDecline: () => void; usage?: Usage | null }) {
  const text = usage === "devices" ? t("In einer Minute zeigt EmberDeck dir die Gerätezentrale: Gerät koppeln, Vorschau, Anpassen, Rechte und die Einstellungen für Handy & Tablet. Abbrechen geht jederzeit.")
    : usage === "both" ? t("In zwei Minuten zeigt EmberDeck dir Menüleiste, Seiten und das Bearbeiten von Widgets, danach die Gerätezentrale für Handy & Tablet. Abbrechen geht jederzeit.")
    : t("In einer Minute zeigt EmberDeck dir Menüleiste, Seiten und das Bearbeiten von Widgets direkt auf dem Dashboard. Abbrechen geht jederzeit.");
  return <HintCard label={t("Tour anbieten")} onDismiss={onDecline} actions={<>
    <button className="secondary-button" onClick={onDecline}>{t("Nein, danke")}</button>
    <button className="primary-button" onClick={onStart}>{t("Tour starten")}</button>
  </>}>
    <h2>{t("Kurze Tour gefällig?")}</h2>
    <p>{text}</p>
  </HintCard>;
}

/** How long what's new stays without being touched; then it closes like "Schließen" (seen, the tour stays in the help). */
export const newsCardMs = 25_000;

/** Once after an update: the first points of what's new in `version`. Versions that changed menus or added something
 * to find offer a short, optional tour (`tour`); fix releases do not. Closes by itself after 25 s (HintCard). */
export function NewsCard({ version, tour, onClose, onAll, onTour }: {
  version: string;
  tour: boolean;
  onClose: () => void;
  /** "Alle Neuerungen" / "Mehr ansehen": the help with all release notes. */
  onAll: () => void;
  onTour: () => void;
}) {
  const { reducedMotion, usageStats } = useProfile().settings;
  // Loaded already when the card comes from useTour (it offers what's new only with the notes there).
  const notes = useReleaseNotes();
  return <HintCard label={t("Neu in Version {version}", { version: version })} onDismiss={onClose} autoClose={{ ms: newsCardMs, reducedMotion }} actions={<>
    <button className="secondary-button" onClick={onClose}>{t("Schließen")}</button>
    {tour
      ? <>
        <button className="secondary-button" onClick={onAll}>{t("Alle Neuerungen")}</button>
        <button className="primary-button" onClick={onTour}>{t("Neuheiten zeigen")}</button>
      </>
      : <button className="primary-button" onClick={onAll}>{t("Mehr ansehen")}</button>}
  </>}>
    <h2>{t("Neu in EmberDeck")}{" "}{version}</h2>
    <ul>{notes?.releaseFor(version)?.items.slice(0, 3).map((item) => <li key={item}>{item}</li>)}</ul>
    {tour && <p className="muted">{t("Eine kurze Tour zeigt dir direkt auf dem Dashboard, wo das Neue zu finden ist.")}</p>}
    {/* Not told yet about the anonymous usage numbers (host UsageStats): closing this card counts as told (useTour). */}
    {usageStats === undefined && <p className="muted">{t("EmberDeck zählt jetzt anonym, wie viele es nutzen: nur eine zufällige ID und die Version, keine persönlichen Daten. Abschaltbar unter Einstellungen → Hilfe & Info → Nutzungszahlen.")}</p>}
  </HintCard>;
}

/** "Update verfügbar": the new version, why an automatic update waits, and the way to install it or to its page. */
export function UpdateNoticeCard({ state, mode, game, onSkip, onDetails }: {
  state: UpdateState;
  mode: UpdateMode;
  game: boolean;
  onSkip: () => void;
  onDetails: () => void;
}) {
  const { run } = useDeckActions();
  const note = autoUpdateNote(state, mode, Date.now(), game);
  return <HintCard label={t("Update verfügbar")} onDismiss={onSkip} actions={<>
    <button className="secondary-button" onClick={onSkip}>{t("Später")}</button>
    <button className="secondary-button" onClick={onDetails}>{t("Details")}</button>
    {state.canInstall
      ? <button className="primary-button" onClick={() => void run("update.install")}>{t("Jetzt aktualisieren")}</button>
      : <button className="primary-button" onClick={() => void run("update.page")}>{t("Auf GitHub ansehen")}</button>}
  </>}>
    <h2>{t("Update verfügbar")}</h2>
    <p>{t("EmberDeck {latest} ist da. Deine Einstellungen und Dashboards bleiben beim Aktualisieren erhalten.", { latest: state.latest ?? "" })}</p>
    {note && <p className="muted">{note}</p>}
  </HintCard>;
}

/** Once after the update that brought phone and tablet (onboarding/remoteOffer.ts): what it is, that it stays off, and
 * set it up now, later or never. `windowUse`: EmberDeck runs as a window, so the line about not needing a second monitor. */
export function RemoteOfferCard({ windowUse, onLater, onDecline, onSetUp }: {
  windowUse: boolean;
  onLater: () => void;
  onDecline: () => void;
  onSetUp: () => void;
}) {
  return <HintCard label={t("Neu: EmberDeck auf Handy oder Tablet")} onDismiss={onLater} actions={<>
    <button className="secondary-button" onClick={onLater}>{t("Später")}</button>
    <button className="secondary-button" onClick={onDecline}>{t("Kein Interesse")}</button>
    <button className="primary-button" onClick={onSetUp}>{t("Einrichten")}</button>
  </>}>
    <h2><Smartphone size={20} aria-hidden="true" />{t("Neu: EmberDeck auf Handy oder Tablet")}</h2>
    <p>{t("Ohne zweiten Monitor: iPhone, iPad oder Android im selben WLAN zeigen dein Dashboard. Standardmäßig aus.")}</p>
    {windowUse && <p>{t("Ideal, wenn du keinen zweiten Monitor hast.")}</p>}
    <p className="muted">{t("Du findest es jederzeit unter Einstellungen → Handy & Tablet.")}</p>
  </HintCard>;
}

/** Invitation to the community server on Discord. */
export function CommunityCard({ lastChance, onLater, onMember, onJoin }: {
  /** The offer came back after "Später": its quiet answer is "Nein, danke". */
  lastChance: boolean;
  onLater: () => void;
  onMember: () => void;
  onJoin: () => void;
}) {
  return <HintCard label={t("EmberDeck-Community auf Discord")} onDismiss={onLater} actions={<>
    <button className="secondary-button" onClick={onLater}>
      {lastChance ? t("Nein, danke") : t("Später")}</button>
    <button className="secondary-button" onClick={onMember}>{t("Bin schon dabei")}</button>
    <button className="primary-button" onClick={onJoin}>{t("Zum Discord-Server")}</button>
  </>}>
    <h2><DiscordLogo size={20} />{t("Komm in die EmberDeck-Community")}</h2>
    <p>{t("Auf dem EmberDeck-Server bei Discord stellst du Fragen, teilst Ideen, meldest Fehler und erfährst von neuen Versionen. Der Link bleibt unter Einstellungen → Hilfe & Info.")}</p>
  </HintCard>;
}
