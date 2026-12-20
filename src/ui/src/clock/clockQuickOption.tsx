// The clock's quick option in the widget library (dialogs/libraryOptions.ts): the design, drawn as small still clocks
// (the same picker as the clock's settings, compact) instead of text chips. The library's live preview shows the
// chosen design at once; "Hinzufügen" stores it like the settings do (withDesign: digital and analog the older way).
import { msg } from "../i18n";
import type { QuickOption } from "../dialogs/libraryOptions";
import { clockDesigns, designOf, withDesign, type ClockDesign } from "./clockConfig";
import { ClockDesignGrid } from "./ClockSettings";

export const clockDesignOption: QuickOption = {
  id: "design",
  label: msg("Design"),
  choices: () => clockDesigns.map((d) => [d.id, d.label] as const),
  value: (config) => designOf(config),
  apply: (config, value) => withDesign(config, value as ClockDesign),
  render: ({ label, config, choose }) => <ClockDesignGrid compact label={label} config={config} onChoose={choose} />,
};
