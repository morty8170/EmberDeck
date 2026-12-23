// Setup step "Wie möchtest du EmberDeck nutzen?": a panel next to the PC, a phone or tablet, or both. Preselected from
// the installer, else by the number of monitors; the PC takes the choice with "Weiter" (remote.usage, and for phones and
// tablets remote.configure with remote access on), which starts or stops its server. A refusal (a toast says why) keeps
// the setup on this step.
import "../locales/en-remote-pc";
import "../locales/en-start35";
import { useEffect, type RefObject } from "react";
import type { RemoteStatus } from "../commands";
import { useDeckActions } from "../DeckContext";
import { msg, t } from "../i18n";
import { usages, type Usage } from "../types";
import { PictureChoices } from "./PictureChoices";
import { UsageArt } from "./SetupArt";
import { applyUsage } from "./setupRemote";

/** Name and line of each way. */
export const usageLabels: Record<Usage, [string, string]> = {
  panel: [msg("Zweiter Bildschirm"), msg("Ein kleiner Monitor oder Touch-Panel neben dem PC.")],
  devices: [msg("Handy & Tablet"), msg("Dein Dashboard auf Handy oder Tablet. Kein zweiter Monitor nötig.")],
  both: [msg("Beides"), msg("Ein Bildschirm am PC und dazu Handy oder Tablet.")],
};

export function UsageStep({ usage, onChange, status, take, beforeNext }: {
  usage: Usage;
  onChange: (usage: Usage) => void;
  /** What the PC has now (null while unknown): an unchanged usage is not sent again. */
  status: RemoteStatus | null;
  take: (status: RemoteStatus) => unknown;
  beforeNext: RefObject<(() => Promise<void | false>) | null>;
}) {
  const { run } = useDeckActions();
  useEffect(() => {
    beforeNext.current = async () => {
      if (!await applyUsage(run, usage, status, take)) return false;
      // A preselection becomes the choice: the way through the setup no longer follows the number of monitors.
      onChange(usage);
    };
    return () => { beforeNext.current = null; };
  });
  return <div className="setup-step usage-step">
    <PictureChoices label={t("Wie möchtest du EmberDeck nutzen?")} value={usage} onChange={onChange}
      options={usages.map((id) => ({ id, name: t(usageLabels[id][0]), detail: t(usageLabels[id][1]), art: <UsageArt usage={id} /> }))} />
  </div>;
}
