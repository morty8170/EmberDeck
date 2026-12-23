import { useRef, useState } from "react";
import { useDeckActions, useProfile } from "../DeckContext";
import { percent } from "../numberFormat";

export type BackgroundPreview = { values: Partial<Record<BackgroundSetting, number>>; hideUi: boolean } | null;
type BackgroundSetting = "backgroundBrightness" | "backgroundTint" | "backgroundDim" | "backgroundBlur";
export const backgroundPreviewEvent = "emberdeck:background-preview";
/**
 * Fine-grained background slider. While dragging, the value is only previewed (App applies it to
 * the wallpaper and fades out the rest of the UI); it is saved once on release, so one drag is one
 * undo step and one profile save.
 */
export function BackgroundSlider({ setting, label, min, max }: { setting: BackgroundSetting; label: string; min: number; max: number }) {
  const { update } = useDeckActions();
  const profile = useProfile();
  const [draft, setDraft] = useState<number | null>(null);
  const dragging = useRef(false);
  const value = draft ?? profile.settings[setting] ?? 0;
  const px = setting === "backgroundBlur";
  const send = (preview: BackgroundPreview) => window.dispatchEvent(new CustomEvent(backgroundPreviewEvent, { detail: preview }));
  const commit = () => {
    dragging.current = false;
    if (draft === null) return send(null);
    const next = draft;
    setDraft(null);
    send(null);
    if (next !== profile.settings[setting]) update((p) => { p.settings[setting] = next; });
  };
  return (
    <label className={`field range-field background-slider ${draft !== null && dragging.current ? "preview-active" : ""}`}>
      <span>{label}<strong>{px ? `${Math.round(value)} px` : percent(value * 100, 0)}</strong></span>
      <input type="range" min={min} max={max} step={px ? "1" : "0.005"} value={value}
        onPointerDown={() => { dragging.current = true; setDraft(profile.settings[setting] ?? 0); send({ values: { [setting]: profile.settings[setting] ?? 0 }, hideUi: true }); }}
        onChange={(event) => { const next = Number(event.target.value); setDraft(next); send({ values: { [setting]: next }, hideUi: dragging.current }); }}
        onPointerUp={commit} onPointerCancel={commit} onKeyUp={commit} onBlur={commit} />
    </label>
  );
}
