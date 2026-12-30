// Starts from a phone or tablet (shortcut and game tiles, built widgets' blocks, with the tier "Programme starten", over USB
// and Wi-Fi since ruling R44): a refusal of the host ("Nur am PC möglich.", "Für dieses Gerät nicht freigegeben.") marks
// that one tile calmly with that reason instead of a message on every tap and is said once to a screen reader (`notice`,
// a live text); a tile refused for this device also names, once, where on the PC the right is switched on (R43,
// RefusalTextContext). A later start of that tile that works takes the mark away again. Any other error (the PC is
// locked) is said once per tap. A start with "Jedes Mal fragen", or one out of a file (lane L8b), answers with a question
// instead: `question` holds it until the person answers on the device (DeviceAsk.tsx), and only "yes" sends the same ids
// again with the question's single-use token. One start per tile at a time: a double tap sends once. The device center's
// preview shows the tiles but never sends a start (only a phone does).
import { useCallback, useContext, useRef, useState } from "react";
import type { DeviceAsk, DeviceSaved } from "../commands";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { saysStart } from "../remote/startNotice";
import { hostRole } from "../transport";
import { RefusalTextContext, refusalOf } from "../widgetContext";

/** The host's answer is a question (a start marked to ask first), not a start. */
export const isQuestion = (value: unknown): value is DeviceAsk => {
  const ask = (value as Partial<DeviceAsk> | null)?.ask;
  return !!ask && typeof ask === "object" && typeof ask.label === "string" && typeof ask.kind === "string" && typeof ask.token === "string";
};

/** "… wird gestartet …" with the ellipsis bound to the word before it (no line that holds only "…"). */
const startedText = (title: string) => t("{title} wird gestartet …", { title });
/** What a start that worked says; null: nothing. A capture lies on the PC when the answer comes, and only these words say so
 * here: also where a switch keeps silent (`start` false), and where the person wants to read nothing of a start (startNotice.ts). */
export const workedText = (result: unknown, title: string, start: boolean) =>
  (result as Partial<DeviceSaved> | null)?.saved === true ? t("{title}: am PC gespeichert", { title }) : start && saysStart() ? startedText(title) : null;

/** Sends the start; `token` is the question's, only after the person said yes on the device. */
export type StartSend = (token: string | null) => Promise<unknown>;
type Pending = { ask: DeviceAsk["ask"]; id: string; label: string; send: StartSend; method: string; quiet: boolean };

export function useDeviceStart() {
  const { toast } = useDeckActions();
  const refusalText = useContext(RefusalTextContext);
  /** Refused tiles: id → the reason shown on the tile (translated). */
  const [refused, setRefusedState] = useState<ReadonlyMap<string, string>>(() => new Map());
  const current = useRef(refused);
  const setRefused = useCallback((next: ReadonlyMap<string, string>) => { current.current = next; setRefusedState(next); }, []);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  /** Tiles whose start is on its way: a second tap meanwhile sends nothing. */
  const running = useRef(new Set<string>());
  /** One try; a question opens the dialog instead of a message. `quiet`: no "wird gestartet" (a switch, not a start). */
  const attempt = useCallback(async (id: string, label: string, send: StartSend, method: string, quiet: boolean, token: string | null) => {
    if (running.current.has(id)) return;
    running.current.add(id);
    try {
      const result = await send(token);
      if (isQuestion(result)) { if (!token) setPending({ ask: result.ask, id, label, send, method, quiet }); return; }
      if (current.current.has(id)) { const next = new Map(current.current); next.delete(id); setRefused(next); }
      setNotice("");
      const worked = workedText(result, label, !quiet);
      if (worked) toast(worked);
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
      } else toast(text ? t(text) : t("Aktion fehlgeschlagen."));
    } finally {
      running.current.delete(id);
    }
  }, [toast, refusalText, setRefused]);
  /** `method`: the host command `send` runs, for the way to its right. `quiet`: a switch (Home Assistant, a PC action)
   * that says nothing when it worked. */
  const start = useCallback(async (id: string, label: string, send: StartSend, method = "shortcut.start", quiet = false) => {
    if (hostRole() !== "remote") return;
    await attempt(id, label, send, method, quiet, null);
  }, [attempt]);
  /** The person's answer to the question: only "yes" sends again, with the question's token. */
  const answer = useCallback((yes: boolean) => {
    const asked = pending;
    setPending(null);
    if (yes && asked) void attempt(asked.id, asked.label, asked.send, asked.method, asked.quiet, asked.ask.token);
  }, [pending, attempt]);
  return { refused, notice, start, question: pending?.ask ?? null, answer };
}
