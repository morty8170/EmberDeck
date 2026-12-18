// When the one-time question about the anonymous usage numbers shows (usage/ConsentDialog.tsx). The host decides
// whether it is due ("usage.consent": not decided, in a copy that can send): existing installations after the update
// that made it opt-in, and installations whose setup page was closed without an answer. App shows it at a calm moment –
// not over the first-run setup, its tour offer or the tour, the layout editor or another dialog – before "Neu in
// EmberDeck" and the other cards, which wait for it (`pending`). Never on a phone or tablet.
// After "Ja, gerne unterstützen" the same dialog thanks and invites to the community server on Discord (`thanks`),
// unless the invitation is answered already (onboarding/community.ts) or Discord says this is a member.
import { useEffect, useEffectEvent, useState } from "react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { t } from "../i18n";
import { communityDone } from "../onboarding/community";
import { toastDuration } from "../toastQueue";
import type { UsageConsentState } from "../types";

const consentEvent = "emberdeck:usage-consent";
/** Tells the question (and anyone else) about a decision recorded elsewhere (the settings switch). */
export function announceConsent(state: UsageConsentState) {
  window.dispatchEvent(new CustomEvent<UsageConsentState>(consentEvent, { detail: state }));
}
function onConsentChanged(listener: (state: UsageConsentState) => void) {
  const handler = (event: Event) => listener((event as CustomEvent<UsageConsentState>).detail);
  window.addEventListener(consentEvent, handler);
  return () => window.removeEventListener(consentEvent, handler);
}

export function useUsagePrompt(ready: boolean) {
  const { run, toast, update } = useDeckActions();
  const community = useProfile().settings.onboarding?.community;
  const member = useSnapshot((s) => s.discord?.community);
  const [consent, setConsent] = useState<UsageConsentState | null>(null);
  const [known, setKnown] = useState(false);
  const [thanks, setThanks] = useState(false);
  // The short confirmation of an answer ("Alles klar …") stays 7 s at the bottom; meanwhile what's new and the other
  // cards wait, so the large card never comes up under it with its buttons covered (0.33.1).
  const [settling, setSettling] = useState(false);
  useEffect(() => {
    if (!settling) return;
    const timer = window.setTimeout(() => setSettling(false), toastDuration(null));
    return () => window.clearTimeout(timer);
  }, [settling]);
  const load = useEffectEvent(() => {
    // A host that cannot be asked counts as known (nothing is due): what's new never waits for it.
    void run("usage.consent", {}, { quiet: true }).then((state) => { if (state) setConsent(state); setKnown(true); }, () => setKnown(true));
  });
  useEffect(() => { if (ready) load(); }, [ready]);
  // An answer given in the settings (usage/UsageSection.tsx) ends the question too.
  useEffect(() => onConsentChanged(setConsent), []);
  const due = ready && consent?.prompt === true;
  const settingsHint = t("Ändern kannst du das jederzeit unter Einstellungen → Hilfe & Info → Nutzungszahlen.");
  return {
    /** The host has said whether the question is due (what's new waits until then, so it never comes first and is
     * then covered by the question). */
    known: known || !ready,
    /** The question (or its thank-you page) is due: what's new and the other cards wait for it; App shows it once
     * nothing else is in front. */
    pending: due || thanks,
    /** The confirmation of an answer is still on screen (7 s): what's new and the other cards wait a little longer. */
    settling,
    /** The thank-you page with the community invitation after "Ja". */
    thanks,
    previous: consent?.previous === "on",
    /** The usage numbers are agreed to (here, in the settings or before): what's new that explains them once in full
     * (whatsNew.ts `stay`, 0.33.1) is skipped for them, shell/useTour.ts. */
    granted: consent?.state === "granted",
    /** An answer of the person; the host records it (and stops at once for "Nein"). */
    choose: async (granted: boolean) => {
      const state = await run("usage.consent.set", { choice: granted ? "granted" : "denied", source: "prompt" });
      if (!state) return;
      const invite = granted && !community?.done && member !== true;
      if (invite) setThanks(true);
      setConsent(state);
      if (!invite) {
        toast(granted ? t("Danke für deine Unterstützung! {hint}", { hint: settingsHint }) : t("Alles klar, es wird nichts gesendet. {hint}", { hint: settingsHint }));
        setSettling(true);
      }
    },
    /** "Zum Discord-Server" on the thank-you page: opens the invite and answers the invitation for good. */
    join: () => {
      setThanks(false);
      update((p) => { p.settings.onboarding = { ...p.settings.onboarding, community: communityDone(p.settings.onboarding?.community) }; });
      void run("system.open", { name: "community" });
    },
    /** "Vielleicht später": the regular invitation may still come days later (onboarding/community.ts). */
    later: () => setThanks(false),
  };
}
