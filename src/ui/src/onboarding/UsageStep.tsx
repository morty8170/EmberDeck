// Setup step "Wie möchtest du EmberDeck nutzen?": a panel next to the PC, a phone or tablet, or both. Preselected from
// the installer, else by the number of monitors; the PC takes the choice with "Weiter" (remote.usage, and for phones and
// tablets remote.configure with remote access on), which starts or stops its server. A refusal (a toast says why) keeps
// the setup on this step.
import "../locales/en-remote-pc";
import { useEffect, type RefObject } from "react";
import { Monitor, MonitorSmartphone, Smartphone, type LucideIcon } from "lucide-react";
import type { RemoteStatus } from "../commands";
import { useDeckActions } from "../DeckContext";
import { msg, t } from "../i18n";
import { useRadioGroup } from "../radioGroup";
import { usages, type Usage } from "../types";

export const usageLabels: Record<Usage, [string, string, LucideIcon]> = {
  panel: [msg("Zweiter Bildschirm"), msg("Ein kleiner Monitor oder Touch-Panel neben dem PC."), Monitor],
  devices: [msg("Handy & Tablet"), msg("iPhone, iPad oder Android im selben WLAN, Android auch per USB-Kabel. Kein zweiter Monitor nötig."), Smartphone],
  both: [msg("Beides"), msg("Ein Bildschirm am PC und dazu Handy oder Tablet."), MonitorSmartphone],
};

export function UsageStep({ usage, onChange, status, onStatus, beforeNext }: {
  usage: Usage;
  onChange: (usage: Usage) => void;
  /** What the PC has now (null while unknown): an unchanged usage is not sent again. */
  status: RemoteStatus | null;
  onStatus: (status: RemoteStatus) => void;
  beforeNext: RefObject<(() => Promise<void | false>) | null>;
}) {
  const { run } = useDeckActions();
  // One Tab stop, arrow keys choose (radioGroup.ts).
  const radios = useRadioGroup(usages, usage);
  useEffect(() => {
    beforeNext.current = async () => {
      let now = status;
      if (now?.usage !== usage) {
        const result = await run("remote.usage", { usage });
        if (!result) return false;
        onStatus(now = result);
      }
      // Phones and tablets: remote access on, and an autostart without a panel waits hidden in the notification area.
      if (usage !== "panel" && (!now?.enabled || !now.startHidden)) {
        const result = await run("remote.configure", { enabled: true, startHidden: true });
        if (!result) return false;
        onStatus(result);
      }
      // A preselection becomes the choice: the way through the setup no longer follows the number of monitors.
      onChange(usage);
    };
    return () => { beforeNext.current = null; };
  });
  return <div className="usage-step">
    <div className="usage-choices" role="radiogroup" aria-label={t("Wie möchtest du EmberDeck nutzen?")} onKeyDown={radios.onKeyDown}>
      {usages.map((id, index) => {
        const [name, detail, Icon] = usageLabels[id];
        return <button key={id} role="radio" aria-checked={usage === id} tabIndex={radios.tabIndex(index)} className={usage === id ? "active" : ""} onClick={() => onChange(id)}>
          <Icon size={30} /><strong>{t(name)}</strong><small>{t(detail)}</small>
        </button>;
      })}
    </div>
    <p className="setup-note">{t("Du kannst das später jederzeit ändern (Einstellungen → Anzeige & Geräte).")}</p>
  </div>;
}
