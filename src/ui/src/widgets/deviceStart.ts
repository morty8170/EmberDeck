// Starts from a phone or tablet (shortcut and game tiles, only over USB with the tier "Programme starten"): a refusal of
// the host ("Nur am PC möglich.", "nicht freigegeben") marks that one tile calmly instead of a message on every tap and is
// said once to a screen reader (`notice`, a live text); a later start of that tile that works takes the mark away again.
// Any other error (the PC is locked) is said once per tap. The device center's preview shows the tiles but never sends a
// start (only a phone does).
import { useCallback, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { hostRole } from "../transport";
import { refusalOf } from "../widgetContext";

export function useDeviceStart() {
  const { toast } = useDeckActions();
  const [refused, setRefused] = useState<ReadonlySet<string>>(() => new Set());
  const [notice, setNotice] = useState("");
  const start = useCallback(async (id: string, label: string, send: () => Promise<unknown>) => {
    if (hostRole() !== "remote") return;
    try {
      await send();
      setRefused((ids) => { if (!ids.has(id)) return ids; const next = new Set(ids); next.delete(id); return next; });
      setNotice("");
      toast(t("{title} wird gestartet …", { title: label }));
    } catch (error) {
      const text = error instanceof Error ? error.message : "";
      if (refusalOf(text)) {
        setRefused((ids) => new Set(ids).add(id));
        setNotice(t("{name}: Nur am PC möglich.", { name: label }));
      } else toast(text || t("Aktion fehlgeschlagen."));
    }
  }, [toast]);
  return { refused, notice, start };
}
