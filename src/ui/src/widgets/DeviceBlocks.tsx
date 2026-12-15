// A built widget's blocks on a phone or tablet (lane L8b): live with the tier "Programme starten". The device knows of an
// action only what it is (RemoteProjection.Launch.cs), so a tap sends the widget's and the block's id ("custom.run";
// `long` for the hold action) and the PC takes the action from its saved profile, checking each kind's own data area and
// right. An action the PC marked asks here first (DeviceAsk.tsx); a refusal of one block is said once and never hides the
// widget (the command goes past DeckContext's run, which would give the whole widget way to a placeholder). Starts say
// that they start; switches say nothing when they worked. The device centre's preview never sends.
import { useCallback, useContext, useState, type ReactNode } from "react";
import { call } from "../bridge";
import type { DeviceAsk } from "../commands";
import type { Action, Block } from "../custom";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { hostRole } from "../transport";
import { RefusalTextContext, refusalOf, WidgetIdContext } from "../widgetContext";
import { DeviceAskDialog } from "./deviceParts";
import { isQuestion } from "./deviceStart";

type Asking = { ask: DeviceAsk["ask"]; block: string; long: boolean; label: string; start: boolean };

export function useDeviceBlocks(): { execute: (action: Action | undefined, block: Block, long: boolean) => void; dialog: ReactNode } {
  const widget = useContext(WidgetIdContext);
  const { toast } = useDeckActions();
  const refusalText = useContext(RefusalTextContext);
  const [asking, setAsking] = useState<Asking | null>(null);
  const send = useCallback(async (block: string, long: boolean, label: string, start: boolean, confirmed: boolean) => {
    if (hostRole() !== "remote" || !widget) return;
    try {
      const result = await call("custom.run", { widget, block, ...(long ? { long: true } : {}), ...(confirmed ? { confirmed: true } : {}) });
      if (isQuestion(result)) { if (!confirmed) setAsking({ ask: result.ask, block, long, label, start }); return; }
      if (start) toast(t("{title} wird gestartet …", { title: label }));
    } catch (error) {
      const text = error instanceof Error ? error.message : "";
      const refusal = refusalOf(text);
      toast(refusal === "not-shared" ? refusalText?.("custom.run") ?? t("Für dieses Gerät nicht freigegeben.")
        : refusal === "pc-only" ? t("{name}: Nur am PC möglich.", { name: label })
        : text || t("Aktion fehlgeschlagen."));
    }
  }, [widget, toast, refusalText]);
  const execute = useCallback((action: Action | undefined, block: Block, long: boolean) => {
    if (!action) return;
    void send(block.id, long, block.label || t("Knopf"), action.kind === "shortcut" || action.kind === "url", false);
  }, [send]);
  const dialog = asking && <DeviceAskDialog ask={asking.ask} onAnswer={(yes) => {
    const question = asking;
    setAsking(null);
    if (yes) void send(question.block, question.long, question.label, question.start, true);
  }} />;
  return { execute, dialog };
}
