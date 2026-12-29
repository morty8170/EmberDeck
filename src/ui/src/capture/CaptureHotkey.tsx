// The keyboard shortcuts for a screenshot and for the last seconds. They belong to this PC (capture.json), not to the profile, so they stand
// in the capture settings and in the list of all shortcuts with the same field, and an imported profile never brings one.
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { comboFromEvent, comboLabel, defaultHotkeys, hotkeyActions, isHotkeyAction, typedCharacter } from "../hotkeys";
import { t } from "../i18n";
import "../locales/en-capture-pc";
import "../locales/en-settings35";
import { clipsRest } from "./captureSaid";
import { captureState, type CaptureSettings } from "./captureTypes";

/** The settings of this PC as the host has them; `set` asks it to change them and takes what it answers. */
export function useCaptureSettings() {
  const { run } = useDeckActions(), [settings, take] = useState<CaptureSettings | null>(null), live = useRef(true);
  const read = useCallback(() => Promise.resolve(run("capture.settings")).then((answer) => { if (answer && live.current) take(answer); }), [run]);
  useEffect(() => { live.current = true; void read(); return () => { live.current = false; }; }, [read]);
  /** What the host refused stays as it is there: read again, the deck's message says why. */
  const set = async (answer: Promise<CaptureSettings | null | undefined>) => { const next = await answer; if (next && live.current) take(next); else if (next === undefined) await read(); };
  return { settings, set };
}

const kinds = { shot: { action: "captureShot", suggested: "Ctrl+Alt+F9" }, clip: { action: "captureClip", suggested: "Ctrl+Alt+F10" } } as const;

export function CaptureHotkeyField({ what, settings, onSet }: { what: "shot" | "clip"; settings: CaptureSettings | null; onSet: (answer: Promise<CaptureSettings | null | undefined>) => void }) {
  const { run, toast } = useDeckActions(), own = useProfile().settings.hotkeys ?? defaultHotkeys, [recording, setRecording] = useState(false), [typed, setTyped] = useState<string | null>(null);
  // The key itself works; what it would do now is another thing.
  const rests = useSnapshot((s) => { const capture = what === "clip" ? captureState(s.capture) : null; return capture ? clipsRest(capture) : ""; });
  const { action, suggested } = kinds[what], combo = settings?.hotkeys[what] ?? null, state = settings?.hotkeyStatus[what], name = hotkeyActions[action];
  const save = (key: string | null) => { onSet(Promise.resolve(run("capture.configure", { hotkeys: { [what]: key } }))); };
  // One combination, one action: a key EmberDeck uses for something else is said by its name.
  const free = (wanted: string) => {
    const other = what === "shot" ? "clip" : "shot";
    const used = settings?.hotkeys[other] === wanted ? kinds[other].action : own.enabled ? Object.entries(own.bindings).find(([, value]) => value === wanted)?.[0] : undefined;
    if (used) toast(t("{combo} nutzt EmberDeck schon für „{name}“.", { combo: comboLabel(wanted), name: isHotkeyAction(used) ? hotkeyActions[used] : used }));
    return !used;
  };
  useEffect(() => {
    if (!recording) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault(); event.stopPropagation();
      if (event.key === "Escape") return setRecording(false);
      const wanted = comboFromEvent(event);
      if (!wanted) return;
      setRecording(false);
      if (!free(wanted)) return;
      const character = typedCharacter(event);
      setTyped(character);
      if (character) toast(t("{combo} tippt auf diesem Tastaturlayout „{character}“. Solange das Kürzel aktiv ist, lässt sich das Zeichen nicht mehr eingeben.", { combo: comboLabel(wanted), character }));
      save(wanted);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });
  return <div className={`hotkey-row ${combo && state && state !== "ok" ? "problem" : ""}`}>
    <span className="hotkey-name">{name}</span>
    <button type="button" className={`hotkey-combo ${recording ? "recording" : ""}`} disabled={!settings} aria-label={t("{action}: {combo}, ändern", { action: name, combo: combo ? comboLabel(combo) : t("keine Taste") })} onClick={() => setRecording(!recording)}>
      {recording ? t("Tasten drücken … (Esc bricht ab)") : combo ? comboLabel(combo) : "—"}</button>
    {combo && (typed || state) && <span className="hotkey-states">
      {typed && <small className="hotkey-state">{t("tippt auf diesem Layout „{character}“", { character: typed })}</small>}
      {state && <small className="hotkey-state">{state === "ok" ? rests || <><Check size={14} />{t("aktiv")}</> : state === "belegt" ? t("von anderem Programm belegt") : t("ungültig")}</small>}
    </span>}
    {!combo && !recording && settings && <button type="button" className="text-button hotkey-suggestion" onClick={() => { if (free(suggested)) { setTyped(null); save(suggested); } }}>{t("Vorschlag: {combo}", { combo: comboLabel(suggested) })}</button>}
    {combo && <button type="button" className="icon-button small" aria-label={t("{action} entfernen", { action: name })} onClick={() => { setTyped(null); save(null); }}><X size={16} /></button>}
  </div>;
}

/** The same fields in the list of all shortcuts (MoreSettings.tsx). */
export function CaptureHotkeyRows() {
  const { settings, set } = useCaptureSettings();
  return <><CaptureHotkeyField what="shot" settings={settings} onSet={(answer) => void set(answer)} /><CaptureHotkeyField what="clip" settings={settings} onSet={(answer) => void set(answer)} /></>;
}
