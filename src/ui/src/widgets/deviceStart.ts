// Starts from a phone or tablet (shortcut and game tiles, only over USB with the tier "Programme starten"): a refusal of
// the host ("Nur am PC möglich.", "nicht freigegeben") marks that one tile calmly instead of a message on every tap; any
// other error (the PC is locked) is said once per tap.
import { useCallback, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { refusalOf } from "../widgetContext";

export function useDeviceStart() {
  const { toast } = useDeckActions();
  const [refused, setRefused] = useState<ReadonlySet<string>>(() => new Set());
  const start = useCallback(async (id: string, label: string, send: () => Promise<unknown>) => {
    try {
      await send();
      toast(t("{title} wird gestartet …", { title: label }));
    } catch (error) {
      const text = error instanceof Error ? error.message : "";
      if (refusalOf(text)) setRefused((ids) => new Set(ids).add(id));
      else toast(text || t("Aktion fehlgeschlagen."));
    }
  }, [toast]);
  return { refused, start };
}
