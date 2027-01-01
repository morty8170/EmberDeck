// "Datenschutz bei den Nutzungszahlen": what is sent, how an installation is recognised, when, how long it is kept,
// Cloudflare's part, how to withdraw and what the community numbers count. The same words as "Details" on the setup's last
// page (src/EmberDeck.Setup), kept in docs/usage-consent-text.md; the full privacy policy opens on GitHub in the reader's language.
import { ExternalLink } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { language, t } from "../i18n";

/** The button to the full privacy policy on GitHub, in the reader's language. */
export function PrivacyPolicyLink({ className = "text-button" }: { className?: string }) {
  const { run } = useDeckActions();
  return <button className={className} onClick={() => void run("system.open", { name: language() === "de" ? "privacy-usage-de" : "privacy-usage" })}>
    <ExternalLink size={16} aria-hidden="true" />{t("Vollständige Datenschutzerklärung")}
  </button>;
}

/** `link`: the policy link below the rows (the question shows it in its answer row instead). */
export function PrivacyDetails({ link = true }: { link?: boolean }) {
  const rows: [string, string][] = [
    [t("Was gesendet wird"), t("Eine zufällige Installations-ID und die EmberDeck-Version. Die ID entsteht erst, wenn das Senden eingeschaltet ist, liegt in der Datei usage-id im EmberDeck-Datenordner und ist aus nichts abgeleitet – nicht aus Hardware, Windows-Konto oder Netzwerk.")],
    [t("Wiedererkennung"), t("Über die ID erkennt der Zähldienst dieselbe Installation wieder, damit sie nur einmal zählt. Gespeichert wird nicht die ID selbst, sondern nur ein Prüfwert (Hash) davon.")],
    [t("Wann"), t("Etwa eine Minute nach dem Start, danach alle 30 Minuten, solange EmberDeck läuft.")],
    [t("Wie lange"), t("Gespeichert werden der Hash, die Version und der Zeitpunkt der letzten Meldung. 31 Tage nach der letzten Meldung wird der Eintrag automatisch gelöscht.")],
    ["Cloudflare", t("Der Zähldienst läuft bei Cloudflare. Wie bei jeder Internetverbindung wird dabei deine IP-Adresse übertragen; Cloudflare verarbeitet sie zur Zustellung und zum Schutz vor Missbrauch (siehe Datenschutzerklärung von Cloudflare). EmberDeck speichert sie nicht, und alle Protokolle im Cloudflare-Konto des Projekts sind abgeschaltet.")],
    [t("Widerruf"), t("Jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen. EmberDeck sendet dann sofort nichts mehr, löscht die ID auf deinem PC und bittet den Zähldienst, deinen Eintrag zu löschen. Schaltest du es später wieder ein, entsteht eine neue ID.")],
    [t("Community-Zahlen"), t("Die Community-Zahlen ruft EmberDeck ohne ID ab. Das Anzeigen zählt nichts mit.")],
  ];
  return <div className="usage-privacy">
    <dl>{rows.map(([label, text]) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}</dl>
    {link && <PrivacyPolicyLink />}
  </div>;
}
