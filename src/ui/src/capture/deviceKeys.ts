// What the keys of a capture card say on a phone or tablet. The PC tells only how these keys stand ("capture.read"), so the words are
// the ones of the PC's card (captureKeys.ts), with what is different from afar: the file stays at the PC, and what is off or missing
// there is put right there. Pure (deviceKeys.test.ts).
import { t } from "../i18n";
import "../locales/en-capture";
import { captureFace, MOMENT, nextChange, SAID, SLOW, type CaptureKey } from "./captureKeys";
import type { CaptureScreen, CaptureState, DeviceCaptured, DeviceCaptures } from "./captureTypes";
import { whyWords } from "./captureWhy";
import { captureWords as words } from "./captureWords";

/** `ahead`: how many ms the PC's clock is ahead of the one here. */
export interface DeviceRead { state: CaptureState; locked: boolean; ahead: number }

/** The answer of "capture.read" in the shape of the PC's own state; null: none, or one this page does not know. */
export function deviceRead(value: unknown, now: number): DeviceRead | null {
  const v = value as Partial<DeviceCaptures> | null | undefined;
  if (!v || typeof v.now !== "number" || !v.screens || typeof v.screens !== "object" || !v.replay || typeof v.replay !== "object") return null;
  const screens: CaptureScreen[] = [], missing: string[] = [];
  for (const [key, { place, number = 0, missing: gone }] of Object.entries(v.screens)) {
    const own = key.slice("screen:".length), main = own === "main", known = screens.find((s) => s.number === number);
    if (gone || !place) missing.push(own);
    else if (known) { known.main ||= main; known.key ??= main ? null : own; }
    else screens.push({ monitor: String(number), place, number, key: main ? null : own, main });
  }
  return { locked: v.locked === true, ahead: v.now - now, state: { shots: v.shots ?? "ok", clips: v.clips ?? "ok", screens, missing, game: false, busy: null, result: null, waiting: null, last: null, since: 0, count: 0,
    replay: { ...v.replay, mode: v.replay.state === "off" ? "off" : "always", asked: true, holds: v.replay.holds ?? 0, microphone: false, memory: 0 } } };
}

/** The tap that was sent last: when, and what became of it. */
export interface Told { key: string; at: number; ended?: number; error?: DeviceCaptured["error"] }

/** `rests`: a tap captures nothing. `says`: what it answers instead. */
export interface DeviceFace { words: string[] | null; tone: "calm" | "on" | "wrong"; done: boolean; rests: boolean; says?: string; level?: number }

/** `now`: the clock here. */
export function deviceFace(key: CaptureKey, { state, locked, ahead }: DeviceRead, now: number, told: Told | null): DeviceFace {
  const face = (said: string[] | null, more: Partial<DeviceFace> = {}): DeviceFace => ({ words: said, tone: "calm", done: false, rests: false, ...more });
  if (locked) return face(words.deviceLocked(), { rests: true });
  const mine = told?.key === key.key ? told : null;
  if (mine?.ended && now - mine.ended < (mine.error === "tooFast" || mine.error === "notReady" ? MOMENT : SAID)) {
    switch (mine.error) {
      case undefined: return face(words.savedPc(), { tone: "on", done: true });
      case "tooFast": case "notReady": case "slow": return face(words.wait());
      case "often": return face(words.later());
      default: return face(words.failed(), { tone: "wrong" });
    }
  }
  const at = captureFace(key, state, now + ahead);
  if (mine && !mine.ended) return face(now - mine.at > SLOW ? words.saving() : at.words, { tone: "on", rests: true });
  switch (at.tap) {
    case "shoot": case "save": return face(at.words, { tone: at.tone === "on" ? "on" : "calm", level: at.level });
    case "ask": case "start": return face(words.deviceOff(), { rests: true, says: t("Clips schaltest du am PC ein.") });
    case "screen": return face(words.noScreen(), { rests: true, says: t("Dieser Bildschirm ist am PC nicht angeschlossen.") });
    case "why": {
      const { title, text } = whyWords(at.why!);
      // What helps is at the PC; "in den Einstellungen" would be looked for here.
      return face(at.words, { rests: true, says: at.why === "noScreen" ? title : `${title} ${text}` });
    }
    // Starting is over in a moment; a pause says at least that it is one.
    default: return face(at.words, { rests: true, says: state.replay.state === "paused" ? t("Die letzten Sekunden werden gerade nicht bereitgehalten.") : undefined });
  }
}

/** What a tap that saved nothing says besides the word on the key. */
export function deviceSays(error: DeviceCaptured["error"]): string | null {
  switch (error) {
    case "unsaved": return t("Nicht gespeichert. Am PC wartet noch eine Aufnahme.");
    case "slow": return t("Der PC speichert noch.");
    case "often": return t("Dieses Gerät hat gerade sehr viel aufgenommen. Später geht es weiter.");
    default: return null;
  }
}

/** In how many ms a key says something else by itself; null: only when the PC says something new. */
export function nextDeviceChange({ state, ahead }: DeviceRead, now: number, told: Told | null, longest: number): number | null {
  const times = [told && !told.ended ? told.at + SLOW + 1 - now : 0, told?.ended ? told.ended + MOMENT - now : 0, told?.ended ? told.ended + SAID - now : 0, nextChange(state, now + ahead, longest) ?? 0].filter((ms) => ms > 0);
  return times.length ? Math.min(...times) : null;
}
