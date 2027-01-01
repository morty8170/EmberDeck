// OLED protection on a phone or tablet (right "PC-Steuerung", lane L8a of the Android app plan): the PC decides the
// monitor (the widget's saved one, or the only one besides EmberDeck's own) and its emergency key; the device switches the
// cover on and off and shows where it goes. Loaded only where such a tile shows on a device (Controls.tsx). With the
// direct controls (lane L9p: its own card too small, or the PC controls' card says so through `direct`) the tap still
// switches, but the right is checked first and the preview on the PC never sends (pcDirect.ts).
import { useState } from "react";
import { useDeckActions } from "../DeckContext";
import { OledIcon } from "../DeckIcons";
import { t } from "../i18n";
import { useDisplays } from "../remote/displays";
import { useWidgetArgs } from "../widgetContext";
import { DeckTile, useOwnCard } from "./Controls";
import { pcTileNormalSize, useDirectGuard } from "./pcDirect";
import { useUnderSheet } from "./pcDirectCover";

export function DeviceOled({ compact, direct: inCard = false }: { compact: boolean; direct?: boolean }) {
  const { run, worked } = useDeckActions();
  const args = useWidgetArgs();
  // Under the "+N" sheet that shows this tile again it rests (pcDirectCover.ts).
  const [list, again] = useDisplays(!useUnderSheet());
  const [busy, setBusy] = useState(false);
  const own = useOwnCard("oled", !compact, pcTileNormalSize);
  const direct = compact ? inCard : own.direct;
  const guard = useDirectGuard();
  const active = list?.oledActive ?? false;
  const target = list?.monitors.find((m) => m.id === list.oledTarget), others = list?.monitors.filter((m) => !m.panel) ?? [];
  // The name stays; below it how it stands and where, among the PC controls in one word. With several monitors the PC does
  // not say which one is covered: another widget may have started it.
  const states = !list ? ["…"] : active ? [others.length === 1 ? t("Läuft auf {display}", { display: others[0].label }) : t("Läuft am PC"), t("Ein")]
    : target ? [`${t("Aus")} · ${target.label}`, t("Aus")]
    : [list.monitors.length < 2 ? t("2. Monitor fehlt") : t("Ziel am PC wählen"), t("Kein Ziel")];
  const [state, ...shortState] = compact ? states.slice(-1) : states, ready = active || target;
  // What a tap does is part of the spoken name only.
  const label = [t("OLED-Schutz"), ...(states[0].includes(state) ? [] : [state]), states[0]].join(", ") + (ready ? `. ${active ? t("Ausschalten") : t("Einschalten")}` : "");
  return <>{own.probe}
    <DeckTile className={compact ? "oled-toggle" : ""} icon={OledIcon} title={t("OLED-Schutz")} short={["OLED"]} state={state} shortState={shortState} label={label}
      pressed={active} solo={!compact} busy={busy || !list} disabled={busy || !ready}
      onClick={() => {
        if (direct && !guard("oled.toggle", "pcControl")) return;
        setBusy(true);
        void Promise.resolve(run("oled.toggle", args({}))).then((on) => {
          setBusy(false);
          if (typeof on === "boolean") worked(on ? t("OLED-Schutz am PC eingeschaltet.") : t("OLED-Schutz am PC beendet."));
          again();
        });
      }} /></>;
}
