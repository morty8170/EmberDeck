// What can be set about one step: how loud, how bright, on or off, which screen, which keys, which text. A step without anything to
// set shows nothing. Every other field of the step stays as it is.
import "../../locales/en-editors";
import "../../locales/en-shortcut-editor";
import { useId, type ReactNode } from "react";
import { FolderOpen } from "lucide-react";
import type { StepFields } from "../../actions/stepCheck";
import { clipsRest } from "../../capture/captureSaid";
import { captureState, type CaptureScreen } from "../../capture/captureTypes";
import { lengthText } from "../../capture/captureWords";
import { ClipLengths } from "../../capture/ClipLengths";
import { ScreenMap } from "../../capture/ScreenMap";
import "../../capture/captureSettings.css";
import { useDeckActions } from "../../DeckContext";
import { t } from "../../i18n";
import { unitText } from "../../numberFormat";
import { Choices, decimalText, Field, StepRow, SwitchRow, TypedInput, useTyped } from "../controls";
import { webAddress } from "../custom/things";
import { KeyMaker } from "./KeyMaker";
import { screenName, switchWords, type Known } from "./steps";

const wrongAddress = (text: string) => (webAddress(text) ? null : t("Das ist keine Webadresse. Sie sieht zum Beispiel so aus: example.com"));
/** The two signs that only end a line, as some programs copy them, become an ordinary new line. */
export const plainLines = (text: string) => text.replace(/\r\n?|[\u2028\u2029]/g, "\n");

/** A text of several lines, written after a pause like every other one. An empty one is never written: a step needs it. */
export function TypedArea({ label, value, max, onWrite }: { label: string; value: string; max: number; onWrite: (text: string) => void }) {
  const id = useId(), { text, set, enter, leave } = useTyped(value, (next) => { if (next.trim()) onWrite(next); });
  return <div className="we-field"><label htmlFor={id}>{label}</label><textarea id={id} className="we-input" rows={4} maxLength={max} value={text} onFocus={enter} onBlur={() => { leave(); if (!text.trim()) set(value); }} onChange={(event) => set(plainLines(event.target.value).slice(0, max))} /></div>;
}

/** Goes up in steps that fit: 5 at a time, one at a time below 5. */
const by = (value: number, up: boolean, step: number) => (up ? (value < step ? value + 1 : Math.floor(value / step) * step + step) : value <= step ? value - 1 : Math.ceil(value / step) * step - step);
function Amount({ label, value, step = 5, min, max, say, onChange }: { label: string; value: number; step?: number; min: number; max: number; say: (value: number) => string; onChange: (value: number) => void }) {
  const go = (up: boolean) => onChange(Math.max(min, Math.min(max, by(value, up, step))));
  return <div className="we-group"><h4>{label}</h4><StepRow label={label} text={say(value)} less={value > min} more={value < max} onLess={() => go(false)} onMore={() => go(true)} /></div>;
}

/** Which screen a screenshot takes, on the same drawing of the desk as at the capture card. Only with more than one, or when it names one that is
 * not there now. */
function ShotScreen({ value, known, onChange }: { value: string | undefined; known: Known; onChange: (screen: string | undefined) => void }) {
  const { run } = useDeckActions(), screens = captureState(known.snapshot.capture)?.screens ?? [], key = value?.slice("screen:".length), chosen = (screen: CaptureScreen) => (key === "main" ? screen.main : key !== undefined && screen.key === key);
  if (screens.length < 2 && (value === undefined || screens.some(chosen))) return null;
  const pick = async (screen: CaptureScreen) => { const own = screen.main ? "main" : screen.key ?? (await run("capture.screen", { monitorId: screen.monitor }))?.key; if (own) onChange(`screen:${own}`); };
  return <div className="we-group"><h4>{t("Welcher Bildschirm")}</h4>
    <Choices label={t("Welcher Bildschirm")} value={value === undefined ? "front" : "one"} onChange={(next) => { if (next === "front") onChange(undefined); else onChange("screen:main"); }} options={[{ id: "front", label: t("Wo du gerade arbeitest") }, { id: "one", label: t("Immer derselbe") }]} />
    {value !== undefined && <ScreenMap screens={screens} chosen={chosen} onPick={(screen) => void pick(screen)} label={t("Welcher Bildschirm")} />}
    {value !== undefined && !screens.some(chosen) && <p className="we-hint">{t("Der gewählte Bildschirm ist gerade nicht da.")}</p>}</div>;
}

/** How much of the last seconds this button saves, everything that is kept or a length of its own, and why it would save nothing now. Which
 * screen and which sound stand in the settings. */
function ClipLength({ value, known, onChange }: { value: number | undefined; known: Known; onChange: (seconds: number | undefined) => void }) {
  const state = captureState(known.snapshot.capture), rests = state && clipsRest(state), most = value ?? state?.replay.holds;
  return <><div className="we-group"><h4>{t("Wie viel")}</h4><ClipLengths label={t("Wie viel")} className="we-choices" chosen={value ? [value] : []} onPick={onChange} onAll={() => onChange(undefined)} /></div>
    <p className="we-hint">{most ? t("Speichert, was gerade bereitliegt, höchstens {length}.", { length: lengthText(most) }) : t("Speichert, was gerade bereitliegt.")}</p>
    {rests && <p className="we-hint">{rests}. {t("Das stellst du in den Einstellungen unter „Aufnahme“ ein.")}</p>}</>;
}

/** A script or scene only starts; a thermostat on a button from before 0.36 keeps the one thing it has. */
const onlyOne = (entity: string) => /^(script|scene|climate)\./.test(entity);
export function StepValue({ step, known, pauses = 0, onChange }: { step: StepFields; known: Known; /** Seconds of the other pauses of the chain. */ pauses?: number; onChange: (step: StepFields) => void }): ReactNode {
  const { run } = useDeckActions(), { type, target, value } = step, set = (patch: Partial<StepFields>) => onChange({ ...step, ...patch });
  const percent = (n: number) => `${n}${unitText("%")}`, minutes = (n: number) => (n === 1 ? t("1 Minute") : t("{n} Minuten", { n })), number = Number(value);
  const switches = () => { const words = switchWords(step); return <Choices label={t("Was der Knopf macht")} value={typeof value === "string" ? value : undefined} onChange={(next) => set({ value: next })} options={(["toggle", "on", "off"] as const).map((id) => ({ id: id as string, label: words[id] }))} />; };
  /** Only with more than one, or when it names one that is not there now. */
  const screens = (usual: "all" | "auto") => {
    const all = known.snapshot.monitors ?? [], options = [{ id: usual as string, label: usual === "all" ? t("Alle") : t("Automatisch") }, ...all.map(({ id }) => ({ id, label: screenName(known, id)! }))], there = options.some(({ id }) => id === target);
    return (all.length > 1 || !there) && <div className="we-group"><h4>{t("Welcher Bildschirm")}</h4><Choices label={t("Welcher Bildschirm")} value={target} onChange={(next) => set({ target: next })} options={there ? options : [...options, { id: target, label: t("Gerade nicht da") }]} /></div>;
  };
  switch (type) {
    case "hotkey": return <KeyMaker keys={target} onKeys={(keys) => set({ target: keys })} />;
    case "text": return <TypedArea label={t("Dieser Text wird eingetippt")} value={target} max={500} onWrite={(text) => set({ target: text })} />;
    case "url": return <Field label={t("Adresse")}><TypedInput aria-label={t("Adresse")} value={target} maxLength={2000} inputMode="url" check={wrongAddress} onWrite={(typed) => set({ target: webAddress(typed)! })} /></Field>;
    case "volume": return target === "mute" ? switches() : target === "output" ? <Amount label={t("Wie laut")} value={number} min={0} max={100} say={percent} onChange={(n) => set({ value: n })} />
      : <Amount label={t("Bei jedem Tippen")} value={number} min={1} max={50} say={percent} onChange={(n) => set({ value: n })} />;
    case "mic": case "dnd": return switches();
    case "hdr": return <>{switches()}{screens("all")}</>;
    case "oled": return <>{switches()}{screens("auto")}</>;
    case "brightness": return <><Amount label={t("Wie hell")} value={number} min={0} max={100} say={percent} onChange={(n) => set({ value: n })} />{screens("all")}</>;
    case "sleeptimer": return target === "stop" ? null : <Amount label={t("Nach dieser Zeit")} value={number} min={1} max={720} say={minutes} onChange={(n) => set({ value: n })} />;
    case "timer": return <Amount label={t("Wie lange")} value={number} min={1} max={1440} say={minutes} onChange={(n) => set({ value: n })} />;
    case "wait": { const say = t("{n} s", { n: decimalText(number) }), most = Math.min(30, 60 - pauses); return <div className="we-group"><h4>{t("Wie lange")}</h4><StepRow label={t("Wie lange")} text={say} less={number > .5} more={number < most} onLess={() => set({ value: Math.max(.5, number - .5) })} onMore={() => set({ value: Math.min(most, number + .5) })} /></div>; }
    case "ha": {
      const domain = target.split(".")[0]!;
      if (onlyOne(target)) return null;
      const level = typeof value === "number", levels = ["light", "fan", "cover", "media_player"].includes(domain);
      return <>{levels ? <Choices label={t("Was der Knopf macht")} value={level ? "level" : String(value)} onChange={(next) => set({ value: next === "level" ? 50 : next })} options={[...(["toggle", "on", "off"] as const).map((id) => ({ id: id as string, label: switchWords(step)[id] })), { id: "level", label: t("Stufe") }]} /> : switches()}
        {level && <Amount label={t("Welche Stufe")} value={value} min={0} max={100} say={percent} onChange={(n) => set({ value: n })} />}</>;
    }
    case "capture": {
      const take = (next: string | number | undefined) => { const { value: _old, ...rest } = step; onChange(next ? { ...rest, value: next } : rest); };
      return target === "replay" ? <ClipLength value={typeof value === "number" ? value : undefined} known={known} onChange={take} /> : target === "screenshot" ? <ShotScreen value={typeof value === "string" ? value : undefined} known={known} onChange={take} /> : null;
    }
    case "claude": case "codex": return <>
      <TypedArea label={t("Diese Aufgabe bekommt die KI")} value={step.arguments ?? ""} max={2000} onWrite={(text) => set({ arguments: text })} />
      <div className="we-group"><h4>{t("In diesem Ordner")}</h4><button type="button" className="we-quiet" onClick={() => void run("project.pick").then((path) => { if (typeof path === "string" && path) set({ target: path }); })}><FolderOpen size={19} aria-hidden="true" /><span className="we-path">{target}</span></button></div>
      {type === "claude" && <SwitchRow label={t("In einem Fenster zum Mitlesen")} checked={value === "terminal"} onChange={(on) => { if (on) { set({ value: "terminal" }); return; } const { value: _gone, ...rest } = step; onChange(rest); }} />}</>;
    default: return null;
  }
}
/** Whether StepValue has anything to show. */
export const hasValue = ({ type, target }: Pick<StepFields, "type" | "target">) => ["capture", "hotkey", "text", "url", "volume", "mic", "dnd", "hdr", "oled", "brightness", "timer", "wait", "claude", "codex"].includes(type) || (type === "sleeptimer" && target !== "stop") || (type === "ha" && !onlyOne(target));
