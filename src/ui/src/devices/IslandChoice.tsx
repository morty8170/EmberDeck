// „Audio-Insel“ of a phone or tablet in the device centre (DevicePanel.tsx, section „Anzeige“ after „Bedienung“; lane
// L10, integration item 18). Stored in the device's layout (DeviceLayout.island, profile.deviceLayouts): the device gets
// it with its layout and the live preview shows it at once, because both draw from that layout. What it does on the
// device: deviceLayouts.ts deviceIslandOn, read by App.tsx for the island and its row in the strip (remote.css: kept
// whenever an island can appear, none with „Aus“). The PC's own screen (the panel) keeps its setting in „Darstellung“.
// Its English loads with the device centre (en-remote-pc.ts).
import "../locales/en-remote-pc";
import { islandModes } from "../deviceLayouts";
import { ChoiceList } from "../dialogs/controls";
import { t } from "../i18n";
import type { DeviceLayout, IslandMode } from "../types";

export function IslandChoice({ layout, audioIsland, onChange }: {
  layout: DeviceLayout;
  /** The PC's own „Audio-Insel“ (settings.audioIsland), what „Wie am PC“ follows. */
  audioIsland: boolean | undefined;
  onChange: (island: IslandMode) => void;
}) {
  const stored = layout.island;
  const value: IslandMode = stored !== undefined && (islandModes as readonly unknown[]).includes(stored) ? stored : "auto";
  return <ChoiceList<IslandMode> label={t("Audio-Insel")} value={value} onChange={onChange} options={[
    { value: "auto", label: t("Wie am PC"),
      detail: audioIsland !== false ? t("Folgt der Einstellung „Audio-Insel“ am PC, gerade an.") : t("Folgt der Einstellung „Audio-Insel“ am PC, gerade aus.") },
    { value: "on", label: t("An"), detail: t("Oben in der Mitte, was am PC läuft. Die Zeile dafür bleibt frei, damit die Karten nicht springen.") },
    { value: "off", label: t("Aus"), detail: t("Keine Insel und keine Zeile dafür: Die Karten beginnen weiter oben.") },
  ]} />;
}
