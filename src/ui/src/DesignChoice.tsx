// Classic or Glass: the choice of the interface design, the same control in the settings (Aussehen → Themes), in the
// setup's design step and once on "Neu in EmberDeck" after the update that brought both (onboarding/NewsSpotlight.tsx).
// A module of its own, so the card and the setup do not load the whole theme settings with it.
import { useId } from "react";
import { Check } from "lucide-react";
import { BackgroundArt } from "./Backgrounds";
import { inkOnAccent } from "./color";
import { useDeckActions, useProfile } from "./DeckContext";
import "./design/choice.css";
import { t } from "./i18n";
import { resolveDecor } from "./themePacks";
import { currentValues } from "./themes";
import type { InterfaceDesign, ThemeValues } from "./types";

/** Colours of a theme preview: the style's base colours in its scheme, with the theme's accent. */
export function swatchStyle(v: ThemeValues): React.CSSProperties {
  const { pack, scheme } = resolveDecor(v.style, v.decor);
  const base = pack.palettes[scheme]?.wall ?? ["#b1b8c5", "#293345", "#17202e", "#0b111c"];
  return { "--accent": v.accent, "--accent-ink": inkOnAccent(v.accent), "--sw-accent": v.accent, "--wall-a": `color-mix(in srgb, ${v.accent} ${(v.backgroundTint * 100).toFixed(0)}%, ${base[0]})`,
    "--wall-b": `color-mix(in srgb, ${v.accent} 28%, ${base[1]})`, "--wall-c": `color-mix(in srgb, ${v.accent} 12%, ${base[2]})`, "--wall-base": base[3] } as React.CSSProperties;
}

/** A tap applies at once and saves the choice. An absent preference is distinct from an explicit Classic choice: it
 * shows as Classic, and only a tap writes one. `title`: another heading than "Oberflächendesign". */
export function DesignChoice({ title }: { title?: string }) {
  const { update } = useDeckActions();
  const { settings } = useProfile();
  const id = useId();
  const value = settings.interfaceDesign ?? "classic";
  const theme = currentValues(settings);
  const { scheme } = resolveDecor(theme.style, theme.decor);
  const opaque = settings.reducedTransparency || theme.style === "flat";
  const apply = (design: InterfaceDesign) => { if (settings.interfaceDesign !== design) update((p) => { p.settings.interfaceDesign = design; }); };
  return <div className="design-choice" role="group" aria-labelledby={`${id}-title`} data-tour="design-choice">
    <h3 id={`${id}-title`}>{title ?? t("Oberflächendesign")}</h3>
    <div className="design-pair">
      {(["classic", "glass"] as const).map((design) => {
        const name = `${id}-${design}`, text = `${name}-text`;
        // Named by its visible name, described by the line below it (screen readers read both).
        return <button key={design} type="button" className="design-option" aria-labelledby={name} aria-describedby={text}
          aria-pressed={design === value} onClick={() => apply(design)}>
          <span className="design-sample" data-material={opaque ? "classic" : design} style={swatchStyle(theme)} aria-hidden="true">
            {theme.backgroundMedia?.type === "image" ? <img src={theme.backgroundMedia.url} alt="" /> :
              <BackgroundArt id={theme.background} scheme={scheme} />}
            <span>10:08</span><span className="design-meter"><i /><i /><i /><i /><i /><i /></span>
          </span>
          <strong id={name}>{design === "classic" ? "Classic" : "Glass"}{design === value && <Check size={18} aria-hidden="true" />}</strong>
          <small id={text}>{design === "classic" ? t("Ruhige, deckende Flächen") : t("Hintergrund mit Lichtbrechung")}</small>
        </button>;
      })}
    </div>
    {opaque && <p className="muted">{t("„Schlicht“ und reduzierte Transparenz lassen die Karten deckend.")}</p>}
  </div>;
}
