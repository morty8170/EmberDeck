// Setup step "So sieht es aus": the live preview in the device's frame (the real phone page with the device's size and
// data areas, PreviewFrame) and what the device shows: "Wie mein PC-Dashboard (automatisch)" – the Start dashboard, so a
// widget added on the PC appears on the device by itself – or a template from onboarding/presets.ts, which becomes the
// Start dashboard the device follows. The preview shows the profile the end of the setup creates (setupResult).
import "../locales/en-remote-pc";
import { useMemo, useState } from "react";
import { RotateCw } from "lucide-react";
import type { RemoteDeviceInfo } from "../commands";
import { useProfile } from "../DeckContext";
import { t } from "../i18n";
import { PreviewFrame } from "../preview/PreviewFrame";
import { deviceSizes, fromDevice, type PreviewOrientation } from "../preview/deviceSizes";
import { defaultPreviewScopes } from "../preview/previewHost";
import { useRadioGroup } from "../radioGroup";
import type { Onboarding, Usage } from "../types";
import { presetById, type Capability, type DashboardPreset } from "./presets";
import { devicePlatform, deviceTemplates, setupResult } from "./setupRemote";

const auto = "auto";

export function DeviceLayoutStep({ device, preset, caps, onboarding, usage, onChoose }: {
  device: RemoteDeviceInfo | null;
  /** The dashboard the setup puts on the Start view otherwise (the PC's way). */
  preset: DashboardPreset;
  caps: Set<Capability>;
  onboarding: Onboarding;
  usage: Usage;
  onChoose: (template: string | undefined) => void;
}) {
  const profile = useProfile();
  const [orientation, setOrientation] = useState<PreviewOrientation>("portrait");
  const chosen = onboarding.devicePreset && presetById(onboarding.devicePreset) ? onboarding.devicePreset : auto;
  const options = [auto, ...deviceTemplates] as const;
  const radios = useRadioGroup<string>(options, chosen);
  const result = useMemo(() => setupResult(profile, preset, caps, onboarding, device, true), [profile, preset, caps, onboarding, device]);
  // Size: as the device reported it, else a typical one of its kind (the kind chosen in the setup before the name; an iPad
  // chosen without a paired device shows as a tablet).
  const kind = onboarding.remoteDevice;
  const android = devicePlatform(device, kind) === "android";
  const size = fromDevice(device?.viewport) ?? (device?.form === "tablet" || (!device && kind === "ipad")
    ? android ? deviceSizes["android-tablet"] : deviceSizes.ipad
    : android ? deviceSizes.android : deviceSizes.iphone);
  const scopes = device?.scopes ?? defaultPreviewScopes;
  return <div className="devicelayout-step">
    <div className="devicelayout-choices">
      <div className="preset-list" role="radiogroup" aria-label={t("Was soll das Gerät zeigen?")} onKeyDown={radios.onKeyDown}>
        {options.map((id, index) => {
          const template = id === auto ? null : presetById(id);
          const [name, detail] = template ? [template.name, template.tagline]
            : [t("Wie mein PC-Dashboard (automatisch)"), t("Zeigt das Start-Dashboard des PCs. Neue Widgets am PC erscheinen von selbst.")];
          return <button key={id} role="radio" aria-checked={chosen === id} tabIndex={radios.tabIndex(index)} className={`devicelayout-choice ${chosen === id ? "active" : ""}`}
            onClick={() => onChoose(id === auto ? undefined : id)}>
            <span><strong><span className="preset-name">{name}</span></strong><small>{detail}</small></span>
          </button>;
        })}
      </div>
      {/* The phone and tablet part alone (update card) never changes the PC's Start pages (setupResult). */}
      {chosen !== auto && onboarding.path === "remote" && <p className="setup-note">{t("Die Vorlage wird ein eigenes Geräte-Layout; dein Start-Dashboard am PC bleibt unverändert.")}</p>}
      {chosen !== auto && onboarding.path !== "remote" && usage === "both" && <p className="setup-note">{t("Die Vorlage wird auch das Start-Dashboard am PC-Bildschirm.")}</p>}
      {chosen !== auto && onboarding.path !== "remote" && onboarding.rerun && <p className="setup-note">{t("Vor dem Übernehmen wird dein jetziges Dashboard als Profil gesichert (Einstellungen → Seiten & Profile).")}</p>}
    </div>
    <div className="devicelayout-preview">
      <PreviewFrame layoutId={result.layoutId} size={size} orientation={orientation} scopes={scopes} profile={result.profile} />
      <div className="devicelayout-bar">
        <span>{device ? device.name : t("Vorschau ohne Gerät")} · {orientation === "portrait" ? `${size.width} × ${size.height}` : `${size.height} × ${size.width}`}</span>
        <button className="secondary-button" onClick={() => setOrientation((o) => o === "portrait" ? "landscape" : "portrait")}><RotateCw size={18} />{t("Drehen")}</button>
      </div>
    </div>
  </div>;
}
