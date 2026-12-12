// The contents of the small cards top right (HintCard.tsx): update notice and community invitation. The first button
// is always the quiet answer, which Escape inside the card gives too.
import { useDeckActions } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { HintCard } from "../HintCard";
import { t } from "../i18n";
import { autoUpdateNote } from "../onboarding/updatePolicy";
import type { UpdateMode, UpdateState } from "../types";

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
  return <HintCard label={t("Update verfügbar")} onDismiss={onSkip}>
    <h2>{t("Update verfügbar")}</h2>
    <p>{t("EmberDeck {latest} ist da. Deine Einstellungen und Dashboards bleiben beim Aktualisieren erhalten.", { latest: state.latest ?? "" })}</p>
    {note && <p className="muted">{note}</p>}
    <div className="hint-card-actions">
      <button className="secondary-button" onClick={onSkip}>{t("Später")}</button>
      <button className="secondary-button" onClick={onDetails}>{t("Details")}</button>
      {state.canInstall
        ? <button className="primary-button" onClick={() => void run("update.install")}>{t("Jetzt aktualisieren")}</button>
        : <button className="primary-button" onClick={() => void run("update.page")}>{t("Auf GitHub ansehen")}</button>}
    </div>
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
  return <HintCard label={t("EmberDeck-Community auf Discord")} onDismiss={onLater}>
    <h2><DiscordLogo size={20} />{t("Komm in die EmberDeck-Community")}</h2>
    <p>{t("Auf dem EmberDeck-Server bei Discord stellst du Fragen, teilst Ideen, meldest Fehler und erfährst von neuen Versionen. Der Link bleibt unter Einstellungen → Hilfe & Info.")}</p>
    <div className="hint-card-actions">
      <button className="secondary-button" onClick={onLater}>
        {lastChance ? t("Nein, danke") : t("Später")}</button>
      <button className="secondary-button" onClick={onMember}>{t("Bin schon dabei")}</button>
      <button className="primary-button" onClick={onJoin}>{t("Zum Discord-Server")}</button>
    </div>
  </HintCard>;
}
