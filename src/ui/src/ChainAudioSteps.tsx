// Shortcut editor → Advanced → action chain: inserts the step "Audioprofil" (a saved audio profile, applied by the host
// like a tap in the mixer) into the chain and names the audio steps, whose JSON only holds the profile's id.
import { useState } from "react";
import { Plus } from "lucide-react";
import { useDeckActions, useProfile } from "./DeckContext";
import { t } from "./i18n";
import { addAudioStep, audioSteps } from "./chainSteps";

export function ChainAudioSteps({ chain, onChange }: { chain: string; onChange: (chain: string) => void }) {
  const { toast } = useDeckActions();
  const profiles = useProfile().settings.audioProfiles ?? [];
  const [choice, setChoice] = useState("");
  const selected = profiles.some((p) => p.id === choice) ? choice : profiles[0]?.id ?? "";
  const steps = audioSteps(chain, profiles);
  if (!profiles.length && !steps.length)
    return <p className="muted"><small>{t("Audioprofile legst du im Mixer an. Danach kannst du sie hier als Schritt einfügen.")}</small></p>;
  return <div className="field">
    <span className="field-label">{t("Schritt „Audioprofil“")}</span>
    {profiles.length > 0 && <div className="button-row">
      <select aria-label={t("Audioprofil für den Schritt")} value={selected} onChange={(e) => setChoice(e.target.value)}>
        {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <button className="secondary-button" onClick={() => {
        const result = addAudioStep(chain, selected);
        if ("error" in result) toast(t(result.error)); else onChange(result.chain);
      }}><Plus size={18} />{t("Als Schritt anhängen")}</button>
    </div>}
    {steps.map((step) => step.name
      ? <p key={step.position} className="muted"><small>{t("Schritt {n}: Audioprofil „{name}“", { n: step.position, name: step.name })}</small></p>
      : <p key={step.position} className="warning"><small>{t("Schritt {n}: Dieses Audioprofil gibt es nicht mehr. So startet die Kette nicht.", { n: step.position })}</small></p>)}
  </div>;
}
