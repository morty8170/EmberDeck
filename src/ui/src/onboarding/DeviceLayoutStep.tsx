// Setup step "So sieht es aus": what the device shows, beside the live preview in the device's frame (the real phone page
// with the device's size and data areas, PreviewFrame). "Wie am PC" follows the Start dashboard, so a widget added on the
// PC appears on the device by itself; without a PC screen the same pages are the "Standardseiten" every device starts
// with; a template from onboarding/presets.ts becomes the Start dashboard the device follows. Every answer has a small
// picture of its first page. The preview shows the profile the end of the setup creates (setupResult), upright or turned.
// Arranging the pages is "Handy & Tablet"'s work; one line says so.
import "../locales/en-remote-pc";
import "../locales/en-devices35";
import "../locales/en-start35";
import { useEffect, useMemo, useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import type { DeviceDefaults, RemoteDeviceInfo } from "../commands";
import { useDeckActions, useProfile } from "../DeckContext";
import { displayOf } from "../devices/displayOf";
import { isRights } from "../devices/newDeviceRights";
import { PageBlocks } from "../devices/studio/parts";
import { t } from "../i18n";
import { PreviewFrame } from "../preview/PreviewFrame";
import { deviceSizes, type PreviewOrientation } from "../preview/deviceSizes";
import { defaultPreviewScopes } from "../preview/previewHost";
import { useRadioGroup } from "../radioGroup";
import type { Onboarding, Usage } from "../types";
import { presetById, presetPages, type Capability, type DashboardPreset } from "./presets";
import { deviceTemplates, setupResult } from "./setupRemote";

const auto = "auto";
const sides: readonly PreviewOrientation[] = ["portrait", "landscape"];

export function DeviceLayoutStep({ device, preset, caps, onboarding, usage, onChoose, onOrientation }: {
  /** The device paired in this run, with the side chosen here (`onOrientation`; the end of the setup saves it). */
  device: RemoteDeviceInfo | null;
  onOrientation: (side: PreviewOrientation) => void;
  /** The dashboard the setup puts on the Start view otherwise (the PC's way). */
  preset: DashboardPreset;
  caps: Set<Capability>;
  onboarding: Onboarding;
  usage: Usage;
  onChoose: (template: string | undefined) => void;
}) {
  const profile = useProfile();
  const { run } = useDeckActions();
  // Without a device: the rights a new one gets, so the preview shows what it will show.
  const [defaults, setDefaults] = useState<DeviceDefaults | null>(null);
  const example = !device;
  useEffect(() => {
    if (!example) return;
    let active = true;
    void run("remote.defaults", {}, { quiet: true }).then((result) => { if (active && isRights(result)) setDefaults(result); });
    return () => { active = false; };
  }, [example, run]);
  const [exampleSide, setExampleSide] = useState<PreviewOrientation>("portrait");
  const [zoom, setZoom] = useState(false);
  const chosen = onboarding.devicePreset && presetById(onboarding.devicePreset) ? onboarding.devicePreset : auto;
  // The template the first answer shows anyway is not offered a second time (a re-run that keeps the Start pages and the
  // phone and tablet part alone show the person's own pages there).
  const shownAnyway = onboarding.path === "remote" || (onboarding.rerun && !onboarding.apply) ? null : preset.id;
  const options = [auto, ...deviceTemplates.filter((id) => id === chosen || id !== shownAnyway)];
  const radios = useRadioGroup<string>(options, chosen);
  const result = useMemo(() => setupResult(profile, preset, caps, onboarding, device, true), [profile, preset, caps, onboarding, device]);
  const display = displayOf(device, onboarding.remoteDevice);
  const size = display.reported ?? deviceSizes[display.typical];
  const side = device ? display.orientation : exampleSide;
  const switchSides = useRadioGroup(sides, side);
  // The first page of every answer, for its picture.
  const connected = [...caps].sort().join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const templates = useMemo(() => new Map(deviceTemplates.map((id) => [id as string, presetPages(presetById(id)!, caps)[0]])), [connected]);
  const followed = useMemo(() => setupResult(profile, preset, caps, { ...onboarding, devicePreset: undefined }, null).profile.layouts.standard[0], [profile, preset, caps, onboarding]);
  const answer = (id: string): [string, string] => {
    const template = id === auto ? null : presetById(id);
    return template ? [template.name, template.tagline]
      : usage === "devices" ? [t("Standardseiten"), t("Die Seiten, mit denen jedes Gerät anfängt.")]
      : [t("Wie am PC"), t("Zeigt die Seiten deines PCs. Neue Widgets erscheinen von selbst.")];
  };
  return <div className="devicelayout-step">
    <div className="devicelayout-choices">
      <div className="preset-list" role="radiogroup" aria-label={t("Was soll das Gerät zeigen?")} onKeyDown={radios.onKeyDown}>
        {options.map((id, index) => {
          const [name, detail] = answer(id), page = id === auto ? followed : templates.get(id);
          return <button key={id} role="radio" aria-checked={chosen === id} tabIndex={radios.tabIndex(index)} className={`devicelayout-choice ${chosen === id ? "active" : ""}`}
            onClick={() => onChoose(id === auto ? undefined : id)}>
            <span className="page-picture">{page && <PageBlocks page={page} side={side} width={side === "portrait" ? 30 : 54} height={side === "portrait" ? 54 : 30} />}</span>
            <span><strong><span className="preset-name">{name}</span></strong><small>{detail}</small></span>
          </button>;
        })}
      </div>
      {/* The phone and tablet part alone (update card) never changes the PC's Start pages (setupResult). */}
      {chosen !== auto && onboarding.path === "remote" && <p className="setup-note">{t("Eigene Seiten nur für dieses Gerät. Dein PC bleibt, wie er ist.")}</p>}
      {chosen !== auto && onboarding.path !== "remote" && usage === "both" && <p className="setup-note">{t("Dein PC bekommt dieselben Seiten.")}</p>}
      {chosen !== auto && onboarding.path !== "remote" && onboarding.rerun && <p className="setup-note">{t("Vor dem Übernehmen wird dein jetziges Dashboard als Profil gesichert (Einstellungen → Seiten & Profile).")}</p>}
      <p className="setup-note">{t("Später ziehst du unter „Handy & Tablet“ Widgets aus dem Regal auf die Seite. Hoch- und Querformat ordnen sich von selbst.")}</p>
    </div>
    <div className="devicelayout-preview">
      <PreviewFrame layoutId={result.layoutId} size={size} orientation={side} scopes={device?.scopes ?? defaults?.scopes ?? defaultPreviewScopes} rights={display.rights ?? (defaults ? { ...defaults, name: "" } : undefined)} profile={result.profile} enlarged={zoom} />
      <div className="devicelayout-bar">
        <span className="devicelayout-name">{device ? device.name : t("Vorschau ohne Gerät")}</span>
        <div className="side-switch" role="radiogroup" aria-label={t("Ausrichtung")} onKeyDown={switchSides.onKeyDown}>
          {sides.map((id, index) => <button key={id} role="radio" aria-checked={side === id} tabIndex={switchSides.tabIndex(index)} className={side === id ? "active" : ""} onClick={() => (device ? onOrientation : setExampleSide)(id)}>
            {id === "portrait" ? t("Hochformat") : t("Querformat")}</button>)}
        </div>
        {/* A toggle: its name stays, aria-pressed alone says whether it is on. */}
        <button className="secondary-button" aria-pressed={zoom} aria-label={t("Vorschau vergrößern")} title={t("Vorschau vergrößern")} onClick={() => setZoom(!zoom)}>
          {zoom ? <ZoomOut size={20} /> : <ZoomIn size={20} />}
        </button>
      </div>
    </div>
  </div>;
}
