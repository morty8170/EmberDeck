// Keys for a button: pressed once, or tapped on the screen where there is no keyboard. Nobody types them as text.
import "../../locales/en-shortcut-editor";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Keyboard, Pointer, X } from "lucide-react";
import { useDeckActions, useProfile } from "../../DeckContext";
import { activeBindings, setHotkeyStatus } from "../../hotkeys";
import { t } from "../../i18n";
import { Choices, intoView } from "../controls";
import { inOrder, isModifier, keptByWindows, keyOf, keyRows, modifiers, sayKey, sayKeys, type KeyGroup } from "./keys";

/** While keys are recorded EmberDeck's own global shortcuts are off: Windows would keep those keys to itself. They come back whatever
 * ends the recording. */
function useQuietHotkeys(quiet: boolean) {
  const { run } = useDeckActions(), { settings: { hotkeys } } = useProfile();
  const set = useEffectEvent((bindings: Record<string, string>) => { void run("hotkeys.set", { bindings }, { quiet: true }).then((status) => { if (status && Object.keys(bindings).length) setHotkeyStatus(status); }); });
  const own = useEffectEvent(() => activeBindings(hotkeys));
  useEffect(() => {
    if (!quiet || !Object.keys(own()).length) return;
    set({});
    return () => set(own());
  }, [quiet]);
}

/** `onCancel`: it was opened for a new button: it listens at once, and giving up leads back. */
export function KeyMaker({ keys, onKeys, onCancel }: { keys: string; onKeys: (keys: string) => void; onCancel?: () => void }) {
  const [mode, setMode] = useState<"idle" | "listen" | "pad">(onCancel ? "listen" : "idle"), [held, setHeld] = useState<readonly string[]>([]), [note, setNote] = useState(""), [picked, setPicked] = useState<readonly string[]>([]), [group, setGroup] = useState<KeyGroup>("letters");
  const start = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (mode !== "idle") intoView(box.current); }, [mode, group]);
  const stop = () => { if (onCancel) { onCancel(); return; } setMode("idle"); setHeld([]); setNote(""); setPicked([]); window.setTimeout(() => { if (document.activeElement === document.body || !document.activeElement) start.current?.focus({ preventScroll: true }); }); };
  const done = useEffectEvent((all: readonly string[]) => { if (!onCancel) stop(); onKeys(inOrder(all).join("+")); }), end = useEffectEvent(stop);
  useQuietHotkeys(mode === "listen");
  useEffect(() => {
    if (mode !== "listen") return;
    let mods: string[] = [], main: string | null = null, ctrlAt = -1;
    const show = () => setHeld(inOrder([...mods, ...(main ? [main] : [])]));
    const down = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (event.key === "Escape" && !mods.length) { end(); return; }
      const key = keyOf(event);
      if (key && isModifier(key)) {
        // Alt Gr is told as Strg and Alt Gr in the same moment.
        if (key === "ALTGR" && event.timeStamp - ctrlAt < 25) mods = mods.filter((one) => one !== "CTRL");
        if (key === "CTRL") ctrlAt = event.timeStamp;
        if (!mods.includes(key)) mods.push(key);
      }
      else { main = key; setNote(key ? "" : t("Diese Taste geht hier nicht. Nimm eine andere.")); }
      show();
    };
    const up = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      // Windows tells only that this key went up.
      if (event.key === "PrintScreen") main = "PRINTSCREEN";
      if (main) { done([...mods, main]); return; }
      const key = keyOf(event);
      mods = mods.filter((one) => one !== key);
      if (key && !mods.length) setNote(t("Dazu gehört noch eine Taste."));
      show();
    };
    // Another window took the keys: they are let go there.
    const leave = () => { mods = []; main = null; show(); };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", leave);
    return () => { window.removeEventListener("keydown", down, true); window.removeEventListener("keyup", up, true); window.removeEventListener("blur", leave); };
  }, [mode]);

  // Tapped in any order: with Strg and the like before it a key is the last one; alone it waits, something may still belong to it.
  const mods = picked.filter(isModifier), whole = picked.find((key) => !isModifier(key)), take = (all: readonly string[]) => { if (!onCancel) stop(); onKeys(inOrder(all).join("+")); };
  const tap = (key: string) => { if (isModifier(key)) setPicked(inOrder(picked.includes(key) ? picked.filter((one) => one !== key) : [...picked, key])); else if (mods.length) take([...mods, key]); else setPicked(whole === key ? [] : [key]); };
  if (mode === "listen") return <div ref={box} className="we-keys" data-mode="listen">
    <strong className="we-keys-now" role="status">{held.length ? sayKeys(held.join("+")) : t("Drücke jetzt deine Tasten")}</strong>
    <p className="we-hint">{note || t("Zum Beispiel Strg und M zusammen. Loslassen, fertig.")}</p>
    <div className="we-starts"><button type="button" className="we-quiet" onClick={() => setMode("pad")}><Pointer size={19} aria-hidden="true" />{t("Auf dem Bildschirm tippen")}</button><button type="button" className="we-quiet" onClick={stop}>{t("Abbrechen")}</button></div>
  </div>;
  if (mode === "pad") return <div ref={box} className="we-keys" data-mode="pad">
    <header><strong className="we-keys-now" role="status">{whole ? sayKeys(picked.join("+")) : picked.length ? `${sayKeys(picked.join("+"))} + …` : t("Tippe die Tasten an")}</strong>{whole && <button type="button" className="we-quiet we-yes" onClick={() => take(picked)}>{t("Übernehmen")}</button>}<button type="button" className="we-icon" aria-label={t("Tasten schließen")} title={t("Tasten schließen")} onClick={stop}><X size={20} aria-hidden="true" /></button></header>
    <div className="we-pad" data-group="mods">{modifiers.map((key) => <button key={key} type="button" aria-pressed={picked.includes(key)} disabled={mods.length > 3 && !mods.includes(key)} onClick={() => tap(key)}>{sayKey(key)}</button>)}</div>
    <Choices<KeyGroup> label={t("Welche Tasten")} value={group} onChange={setGroup} options={[{ id: "letters", label: t("A bis Z") }, { id: "digits", label: t("0 bis 9") }, { id: "function", label: t("F1 bis F24") }, { id: "more", label: t("Weitere") }]} />
    <div className="we-pad" data-group={group}>{keyRows(group).map((row) => <div key={row[0]}>{row.map((key) => <button key={key} type="button" aria-pressed={whole === key} onClick={() => tap(key)}>{sayKey(key)}</button>)}</div>)}</div>
  </div>;
  return <div className="we-keys" data-mode="idle">
    {keys && keptByWindows(keys) && <p className="we-hint">{t("Diese Tasten behält Windows für sich. Ein Knopf kann sie nicht drücken.")}</p>}
    <div className="we-starts">
      {/* It must not hear the key that pressed it. */}
      <button ref={start} type="button" className="we-quiet" onClick={(event) => { event.currentTarget.blur(); setMode("listen"); }}><Keyboard size={19} aria-hidden="true" />{t("Tasten drücken")}</button>
      <button type="button" className="we-quiet" onClick={() => setMode("pad")}><Pointer size={19} aria-hidden="true" />{t("Auf dem Bildschirm tippen")}</button>
    </div>
  </div>;
}
