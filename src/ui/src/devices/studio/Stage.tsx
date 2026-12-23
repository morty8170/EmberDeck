// The stage: one real phone page in its frame, as large as the window allows. It is only looked at; everything is done in
// the layer above it (StageOverlay.tsx), in the panel's own document.
import "../../locales/en-studio";
import { useState } from "react";
import { t } from "../../i18n";
import { PreviewFrame } from "../../preview/PreviewFrame";
import { StageOverlay } from "./StageOverlay";
import { useStudioRoomContext } from "./store";

export function Stage() {
  const { studio, choice, frame, size, scopes, rights, half } = useStudioRoomContext();
  const design = half === "design";
  const [page, setPage] = useState<HTMLIFrameElement | null>(null);
  return <section className="st-stage" aria-label={design ? t("Anordnung von „{name}“", { name: studio.device.name }) : t("Vorschau von „{name}“", { name: studio.device.name })} data-tour="device-preview" data-side={studio.side}
    onClick={design ? (event) => { if (!(event.target as Element).closest("[data-card]")) studio.select(null); } : undefined}>
    {/* The page marked in the list at the right, in both halves: the list and the device never show two different ones. */}
    {choice && <PreviewFrame device={studio.device.info?.id ?? studio.device.form} layoutId={frame.layoutId} profile={frame.profile} size={size} orientation={studio.side} scopes={scopes} rights={rights} stage={studio.page} onFrame={setPage} />}
    {design && <StageOverlay frame={page} />}
  </section>;
}
