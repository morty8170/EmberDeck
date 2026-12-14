// Starts from a phone or tablet (shortcut and game tiles, with the tier "Programme starten", over USB and Wi-Fi since
// ruling R44): a refusal of the host ("Nur am PC möglich.", "Für dieses Gerät nicht freigegeben.") marks that one tile
// calmly with that reason instead of a message on every tap and is said once to a screen reader (`notice`, a live
// text); a tile refused for this device also names, once, where on the PC the right is switched on (R43,
// RefusalTextContext). A later start of that tile that works takes the mark away again. Any other error (the PC is
// locked) is said once per tap. The device center's preview shows the tiles but never sends a start (only a phone does).
import { useCallback, useContext, useRef, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { hostRole } from "../transport";
import { RefusalTextContext, refusalOf } from "../widgetContext";

export function useDeviceStart() {
  const { toast } = useDeckActions();
  const refusalText = useContext(RefusalTextContext);
  /** Refused tiles: id → the reason shown on the tile (translated). */
  const [refused, setRefusedState] = useState<ReadonlyMap<string, string>>(() => new Map());
  const current = useRef(refused);
  const setRefused = useCallback((next: ReadonlyMap<string, string>) => { current.current = next; setRefusedState(next); }, []);
  const [notice, setNotice] = useState("");
  /** `method`: the host command `send` runs, for the way to its right. */
  const start = useCallback(async (id: string, label: string, send: () => Promise<unknown>, method = "shortcut.start") => {
    if (hostRole() !== "remote") return;
    try {
      await send();
      if (current.current.has(id)) { const next = new Map(current.current); next.delete(id); setRefused(next); }
      setNotice("");
      toast(t("{title} wird gestartet …", { title: label }));
    } catch (error) {
      const text = error instanceof Error ? error.message : "";
      const refusal = refusalOf(text);
      if (refusal) {
        // Said as the host means it: an area that is off for this device is not "only on the PC".
        const pcOnly = refusal !== "not-shared";
        const reason = pcOnly ? t("Nur am PC möglich.") : t("Für dieses Gerät nicht freigegeben.");
        const way = pcOnly ? null : refusalText?.(method) ?? null;
        const fresh = current.current.get(id) !== reason;
        setRefused(new Map(current.current).set(id, reason));
        setNotice(way ? t("{name}: {reason}", { name: label, reason: way })
          : pcOnly ? t("{name}: Nur am PC möglich.", { name: label }) : t("{name}: Für dieses Gerät nicht freigegeben.", { name: label }));
        // The way once per tile, visibly too (the tile itself only has room for the short reason).
        if (way && fresh) toast(way);
      } else toast(text || t("Aktion fehlgeschlagen."));
    }
  }, [toast, refusalText, setRefused]);
  return { refused, notice, start };
}
