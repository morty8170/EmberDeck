// OLED protection as a small button beside the way back, on every Standby place that has it. `missing`: why it cannot go on.
import { OledIcon } from "../DeckIcons";
import { t } from "../i18n";

export const OledButton = ({ active, missing, onPress }: { active: boolean; missing?: string; onPress: () => void }) =>
  <button type="button" className="ot-button ot-oled" aria-pressed={active} aria-label={active ? t("OLED-Schutz beenden") : t("OLED-Schutz")} disabled={!active && !!missing} title={active ? undefined : missing} onClick={onPress}>
    <OledIcon size={22} /><span>{active ? t("OLED-Schutz beenden") : t("OLED-Schutz")}</span></button>;
