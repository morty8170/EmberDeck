// "Nutzungszahlen" in Hilfe & Info: the switch "Anonyme Nutzungszahlen senden" (on = consent, off = withdrawal, both
// recorded by the host in usage-consent, never in the profile), where things stand, the community statistic and the
// privacy details. Switching off stops at once, deletes the ID on this PC and asks the counting service to delete the
// entry; switching on again starts with a new ID.
import { useEffect, useState } from "react";
import { ChevronDown, ShieldCheck } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { Toggle } from "../dialogs";
import { locale, t } from "../i18n";
import type { UsageConsentState } from "../types";
import { CommunityStats, useCommunity } from "./CommunityStats";
import { PrivacyDetails } from "./PrivacyDetails";
import { announceConsent } from "./useUsagePrompt";
// Loads with "Hilfe & Info" (a lazy part of the settings window): not part of the start (bundleBudget.ts).
import "../styles/usage.css";

export function usageStatusText(consent: UsageConsentState | null): string {
  if (!consent) return t("Wird geladen …");
  if (consent.state === "granted") {
    const at = consent.at ? new Date(consent.at) : null;
    return at && !Number.isNaN(at.getTime())
      ? t("Eingeschaltet seit {date}. Danke für deine Unterstützung!", { date: at.toLocaleDateString(locale(), { dateStyle: "medium" }) })
      : t("Eingeschaltet. Danke für deine Unterstützung!");
  }
  if (consent.state === "denied") return t("Ausgeschaltet – es wird nichts gesendet.");
  return t("Noch nicht entschieden – es wird nichts gesendet.");
}

export function UsageSection() {
  const { run, toast } = useDeckActions();
  const [consent, setConsent] = useState<UsageConsentState | null>(null);
  const [busy, setBusy] = useState(false);
  const numbers = useCommunity();
  useEffect(() => {
    let live = true;
    void run("usage.consent", {}, { quiet: true }).then((state) => { if (live && state) setConsent(state); });
    return () => { live = false; };
  }, [run]);
  return <>
    <h3>{t("Nutzungszahlen")}</h3>
    <div className="usage-section">
      <Toggle label={t("Anonyme Nutzungszahlen senden")} checked={consent?.state === "granted"} disabled={!consent || busy} detail={usageStatusText(consent)}
        onChange={async (on) => {
          setBusy(true);
          try {
            const state = await run("usage.consent.set", { choice: on ? "granted" : "denied", source: "settings" });
            if (!state) return;
            setConsent(state);
            announceConsent(state);
            toast(on ? t("Danke! Die anonymen Nutzungszahlen sind eingeschaltet.") : t("Nutzungszahlen ausgeschaltet. Die ID auf diesem PC ist gelöscht."));
          } finally { setBusy(false); }
        }} />
      <p className="muted">{t("Hilft mir zu sehen, wie viele Menschen EmberDeck nutzen und welche Versionen noch laufen. Übermittelt werden nur eine zufällige Installations-ID und die EmberDeck-Version.")}</p>
      {consent && !consent.sends && <p className="muted">{t("Diese Kopie sendet nie (eigener Datenordner, portable Kopie oder Testversion).")}</p>}
      <CommunityStats numbers={numbers} compact />
      <details className="usage-details">
        <summary><ShieldCheck size={18} aria-hidden="true" />{t("Mehr zum Datenschutz")}<ChevronDown size={18} className="usage-chevron" aria-hidden="true" /></summary>
        <PrivacyDetails />
      </details>
    </div>
  </>;
}
