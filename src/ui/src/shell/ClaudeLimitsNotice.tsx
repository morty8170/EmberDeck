// Once after the update: since 0.26.0 the Claude limits refresh by themselves only when that is switched on (each
// automatic probe spends about 1.6k tokens of the person's Claude plan), and 0.26.0 did not say so. Profiles from
// before get the mark in migration 4 (profile.ts); the card comes in the small slot top right (HintCard.tsx) once
// Claude Code is signed in, and only while nothing else is offered there.
import { useEffect, useEffectEvent } from "react";
import { agentReady } from "../agentStatus";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { HintCard } from "../HintCard";
import { t } from "../i18n";
import type { Profile } from "../types";

/** `free`: calm, and no other card (update, community) is shown. */
export function useClaudeLimitsNotice(settings: Profile["settings"], free: boolean) {
  const { update, toast } = useDeckActions();
  const signedIn = useSnapshot((s) => agentReady(s.claude) && !s.claude.limitsBlocked);
  const due = settings.onboarding?.claudeLimitsNotice === true;
  const auto = settings.claudeLimitsAuto === true;
  const clear = (p: Profile) => {
    const onboarding = { ...p.settings.onboarding };
    delete onboarding.claudeLimitsNotice;
    p.settings.onboarding = onboarding;
  };
  // Switched on elsewhere (KI-Center, settings) before the card came: nothing left to say.
  const settle = useEffectEvent(() => update(clear, { history: false }));
  useEffect(() => { if (due && auto) settle(); }, [due, auto]);
  return {
    notice: free && due && !auto && signedIn,
    /** "Aus lassen": the card does not come again; the switch stays in the settings and the KI-Center. */
    keep: () => { update(clear, { history: false }); toast(t("Die automatische Aktualisierung findest du unter Einstellungen → KI-Agenten.")); },
    enable: () => { update((p) => { clear(p); p.settings.claudeLimitsAuto = true; }); toast(t("Claude-Limits aktualisieren sich wieder automatisch, alle 15 Minuten, solange sie zu sehen sind.")); },
  };
}

export function ClaudeLimitsCard({ onKeep, onEnable }: { onKeep: () => void; onEnable: () => void }) {
  return <HintCard label={t("Claude-Limits")} onDismiss={onKeep} actions={<>
    <button className="secondary-button" onClick={onKeep}>{t("Aus lassen")}</button>
    <button className="primary-button" onClick={onEnable}>{t("Automatisch aktualisieren")}</button>
  </>}>
    <h2>{t("Claude-Limits aktualisieren sich nicht mehr von selbst")}</h2>
    <p>{t("Seit Version 0.26.0 fragt EmberDeck die Limits deines Claude-Abos nur noch automatisch ab, wenn du das einschaltest: Jede Abfrage kostet etwa 1.600 Tokens. Ohne sie zeigen Widgets und KI-Center den letzten Stand mit Uhrzeit, und „Aktualisieren“ im KI-Center liest die Limits einmal.")}</p>
  </HintCard>;
}
