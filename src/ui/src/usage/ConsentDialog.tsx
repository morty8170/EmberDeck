// The one-time question about the anonymous usage numbers ("Unterstütze EmberDeck") for an installation without a
// decision (the setup's last page was closed, a silent installation, an update from 0.32.0): what it is for, the community
// statistic, what is (not) sent, the privacy details one tap away, and two equal answers side by side. Unlike the setup's
// box, which is ticked in advance, nothing is preselected here, neither answer has the focus or answers Enter, and the
// question only ends with an answer (no X, no Escape, no tap beside it) – closing EmberDeck leaves it open for the next
// start. "Nein, danke" is a real button of the same size, font and weight as "Ja, gerne unterstützen" with a visible
// border (equivalent choice, DSK guidance on digital services; only the accept button carries the accent colour).
// After "Ja" the same dialog thanks and invites to the community server on Discord (`thanks`); that page closes freely.
import { useEffect, useState } from "react";
import { Check, Heart, ShieldCheck } from "lucide-react";
import { Dialog } from "../dialogs/Dialog";
import { DiscordLogo } from "../DeckIcons";
import { t } from "../i18n";
import { CommunityStats, useCommunity } from "./CommunityStats";
import { PrivacyDetails, PrivacyPolicyLink } from "./PrivacyDetails";
// Loads with this part (App loads it lazily, the PC only): not part of the start (bundleBudget.ts).
import "../styles/usage.css";

/** False for `ms` after the dialog (or its page `key`) appears, then true. */
function useArmed(ms: number, key: unknown): boolean {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    setArmed(false);
    const timer = window.setTimeout(() => setArmed(true), ms);
    return () => window.clearTimeout(timer);
  }, [ms, key]);
  return armed;
}

/** The five points of the question. */
export const consentPoints = () => [
  t("Kein Name, keine E-Mail, kein Konto"),
  t("EmberDeck speichert keine IP-Adressen"),
  t("Keine Hardwaredaten"),
  t("Keine Spiel- oder Widget-Daten"),
  t("Jederzeit abschaltbar"),
];

export function ConsentDialog({ previous, onChoose, thanks = false, onJoin = () => undefined, onLater = () => undefined }: {
  /** Counting was on by itself before (0.32): the question says that nothing is sent until the answer. */
  previous: boolean;
  onChoose: (granted: boolean) => Promise<unknown> | void;
  /** "Ja" was recorded: the thank-you page with the community invitation. */
  thanks?: boolean;
  /** "Zum Discord-Server" on the thank-you page. */
  onJoin?: () => void;
  /** "Vielleicht später", X or Escape on the thank-you page. */
  onLater?: () => void;
}) {
  const [page, setPage] = useState<"main" | "details">("main");
  const [busy, setBusy] = useState(false);
  const numbers = useCommunity();
  // A tap that closed what was in front (the tour offer, the settings) must not land on an answer: both answers become
  // active together after a moment (like the confirmation dialogs), the thank-you page's buttons after a shorter one.
  const armed = useArmed(thanks ? 500 : 900, thanks);
  const answer = async (granted: boolean) => {
    if (busy || !armed) return;
    setBusy(true);
    try { await onChoose(granted); } finally { setBusy(false); }
  };
  if (thanks) return <Dialog title={t("Danke für deine Unterstützung!")} icon={<Heart size={22} fill="currentColor" />}
    className="consent-dialog consent-thanks" onClose={onLater}>
    <div className="consent-scroll">
      <div className="consent-thanks-body">
        <span className="consent-thanks-logo" aria-hidden="true"><DiscordLogo size={34} /></span>
        <div>
          <p className="consent-lead">{t("Schön, dass du dabei bist! Komm doch auch in die EmberDeck-Community auf Discord: Dort stellst du Fragen, teilst Ideen und erfährst als Erste von neuen Versionen.")}</p>
          <p className="consent-data">{t("Ändern kannst du das jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen.")}</p>
        </div>
      </div>
    </div>
    <div className="consent-actions">
      <button className="secondary-button consent-decline" data-armed={armed} aria-disabled={!armed} onClick={() => { if (armed) onLater(); }}>{t("Vielleicht später")}</button>
      <button className="primary-button consent-accept" data-armed={armed} aria-disabled={!armed} onClick={() => { if (armed) onJoin(); }}><DiscordLogo size={20} />{t("Zum Discord-Server")}</button>
    </div>
  </Dialog>;
  const details = page === "details";
  return <Dialog title={details ? t("Datenschutz bei den Nutzungszahlen") : t("Unterstütze EmberDeck")} icon={details ? <ShieldCheck size={22} /> : <Heart size={22} />}
    className="consent-dialog" closable={false} onClose={() => undefined} onBack={details ? () => setPage("main") : undefined}>
    <div className="consent-scroll">
      {details ? <PrivacyDetails link={false} /> : <>
        {previous && <p className="consent-note">{t("Bisher hat EmberDeck automatisch mitgezählt. Ab jetzt zählt es nur noch mit deiner Zustimmung – bis du dich entscheidest, wird nichts gesendet.")}</p>}
        {/* One column on narrow windows, two on most screens, three on wide flat bars (usage.css). */}
        <div className="consent-body">
          <p className="consent-lead">{t("EmberDeck ist ein kostenloses Open-Source-Projekt, das ich in meiner Freizeit entwickle. Mit deiner Zustimmung hilfst du mir zu verstehen, wie viele Menschen EmberDeck nutzen und welche Versionen ich weiter unterstützen sollte.")}</p>
          <CommunityStats numbers={numbers} />
          <div className="consent-facts">
            <ul className="consent-points">{consentPoints().map((point) => <li key={point}><Check size={18} aria-hidden="true" />{point}</li>)}</ul>
            <p className="consent-data">{t("Übermittelt werden nur eine zufällige Installations-ID und deine EmberDeck-Version.")}</p>
            <button className="text-button consent-more" onClick={() => setPage("details")}><ShieldCheck size={18} aria-hidden="true" />{t("Mehr zum Datenschutz")}</button>
          </div>
        </div>
      </>}
    </div>
    <div className="consent-actions">
      {/* Very flat bars (1280 × 400): the way to the details moves into this row (usage.css); otherwise it is hidden. */}
      {!details && <button className="text-button consent-more consent-more-bar" onClick={() => setPage("details")}><ShieldCheck size={18} aria-hidden="true" />{t("Mehr zum Datenschutz")}</button>}
      {/* On the details page the full policy sits here, so the rows fit without scrolling. */}
      {details && <PrivacyPolicyLink className="text-button consent-policy" />}
      <button className="secondary-button consent-decline" disabled={busy} data-armed={armed} aria-disabled={!armed} onClick={() => void answer(false)}>{t("Nein, danke")}</button>
      <button className="primary-button consent-accept" disabled={busy} data-armed={armed} aria-disabled={!armed} onClick={() => void answer(true)}>{t("Ja, gerne unterstützen")}</button>
    </div>
  </Dialog>;
}
