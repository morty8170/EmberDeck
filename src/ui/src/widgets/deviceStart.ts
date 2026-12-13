// Starts from a phone or tablet (shortcut and game tiles, only over USB with the tier "Programme starten"): a refusal of
// the host ("Nur am PC möglich.", "Für dieses Gerät nicht freigegeben.") marks that one tile calmly with that reason
// instead of a message on every tap and is said once to a screen reader (`notice`, a live text); a later start of that
// tile that works takes the mark away again. Any other error (the PC is locked) is said once per tap. The device
// center's preview shows the tiles but never sends a start (only a phone does).
import { useCallback, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { hostRole } from "../transport";
import { refusalOf } from "../widgetContext";

export function useDeviceStart() {
  const { toast } = useDeckActions();
  /** Refused tiles: id → the reason shown on the tile (translated). */
  const [refused, setRefused] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [notice, setNotice] = useState("");
  const start = useCallback(async (id: string, label: string, send: () => Promise<unknown>) => {
    if (hostRole() !== "remote") return;
    try {
      await send();
      setRefused((ids) => { if (!ids.has(id)) return ids; const next = new Map(ids); next.delete(id); return next; });
      setNotice("");
      toast(t("{title} wird gestartet …", { title: label }));
    } catch (error) {
      const text = error instanceof Error ? error.message : "";
      const refusal = refusalOf(text);
      if (refusal) {
        // Said as the host means it: an area that is off for this device is not "only on the PC".
        const shared = refusal !== "not-shared";
        setRefused((ids) => new Map(ids).set(id, shared ? t("Nur am PC möglich.") : t("Für dieses Gerät nicht freigegeben.")));
        setNotice(shared ? t("{name}: Nur am PC möglich.", { name: label }) : t("{name}: Für dieses Gerät nicht freigegeben.", { name: label }));
      } else toast(text || t("Aktion fehlgeschlagen."));
    }
  }, [toast]);
  return { refused, notice, start };
}
