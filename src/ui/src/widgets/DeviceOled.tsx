// OLED protection on a phone or tablet (right "PC-Steuerung", lane L8a of the Android app plan): the PC decides the
// monitor (the widget's saved one, or the only one besides EmberDeck's own) and its emergency key; the device switches the
// cover on and off and shows where it goes. Loaded only where such a tile shows on a device (Controls.tsx). With the
// direct controls (lane L9p: its own card too small, or the PC controls' card says so through `direct`) the tap still
// switches, but the right is checked first and the device centre's preview never sends (pcDirect.ts).
import { useRef, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { OledIcon } from "../DeckIcons";
import { t } from "../i18n";
import { useDisplays } from "../remote/displays";
import { useWidgetArgs } from "../widgetContext";
import { DeckTile } from "./Controls";
import { useControlStyle } from "./direct/controlStyle";
import { pcTileNormalSize, useDirectGuard } from "./pcDirect";
import { useUnderSheet } from "./pcDirectCover";

export function DeviceOled({ compact, direct: inCard = false }: { compact: boolean; direct?: boolean }) {
  const { run, toast } = useDeckActions();
  const args = useWidgetArgs();
  // Under the "+N" sheet that shows this tile again it rests (pcDirectCover.ts).
  const [list, again] = useDisplays(!useUnderSheet());
  const [busy, setBusy] = useState(false);
  const tile = useRef<HTMLButtonElement>(null);
  const own = useControlStyle("oled", compact ? unattached : tile, pcTileNormalSize) === "direct";
  const direct = compact ? inCard : own;
  const guard = useDirectGuard();
  const active = list?.oledActive ?? false;
  const target = list?.monitors.find((m) => m.id === list.oledTarget);
  const detail = !list ? "…" : active ? t("Läuft am PC") : target?.label ?? (list.monitors.length < 2 ? t("2. Monitor fehlt") : t("Ziel am PC wählen"));
  const button = (
    <DeckTile className="oled-toggle" icon={OledIcon} title={active ? t("Wiederherstellen") : t("OLED-Schutz")} state={detail} pressed={active}
      solo={!compact} disabled={busy || !list || (!active && !target)} tileRef={tile}
      onClick={() => {
        if (direct && !guard("oled.toggle", "pcControl")) return;
        setBusy(true);
        void Promise.resolve(run("oled.toggle", args({}))).then((on) => {
          setBusy(false);
          if (typeof on === "boolean") toast(on ? t("OLED-Schutz am PC eingeschaltet.") : t("OLED-Schutz am PC beendet."));
          again();
        });
      }} />
  );
  return compact ? button : <div className="oled-content">{button}</div>;
}
/** A ref never attached: inside the PC controls the card decides. */
const unattached = { current: null };
