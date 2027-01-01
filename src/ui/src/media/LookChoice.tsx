// The choice of the look the music has around a cover: each one as a small picture of it. For a media card, which may also have none
// (dialogs/WidgetSettings.tsx), and for the media page (MoreSettings.tsx).
import { Music2 } from "lucide-react";
import { visualizerLabels, visualizerStyles, type VisualizerStyle } from "../bars";
import { t } from "../i18n";
import { useRadioGroup } from "../radioGroup";
import { RoundCover } from "./RoundCover";
import "./lookChoice.css";

/** `none`: "Aus" can be chosen, too (null). */
export function LookChoice<T extends VisualizerStyle | null>({ label, value, onChange, none = false }: { label: string; value: T; onChange: (look: T) => void; none?: boolean }) {
  const looks: (VisualizerStyle | null)[] = [...(none ? [null] : []), ...visualizerStyles], radios = useRadioGroup<VisualizerStyle | null>(looks, value);
  return <div className="field"><span className="field-label">{label}</span>
    <div className="look-choice" role="radiogroup" aria-label={label} onKeyDown={radios.onKeyDown} data-count={looks.length}>
      {looks.map((look, i) => <button type="button" key={look ?? "off"} role="radio" aria-checked={look === value} tabIndex={radios.tabIndex(i)} onClick={() => onChange(look as T)}>
        <RoundCover look={look} sample><span><Music2 aria-hidden="true" /></span></RoundCover><span>{look ? visualizerLabels[look] : t("Aus")}</span></button>)}
    </div></div>;
}
