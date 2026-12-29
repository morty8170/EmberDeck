// What a key of the capture card is called and what it says right now. Pure, so a test can ask for every state
// (captureKeys.test.ts holds the whole table of the design, first match wins).
//
// A key does what it says. The exceptions stand on it as a word: it cannot work here, its screen is not there, its picture is
// not saved yet.
import { screenNames } from "../screens/screenNames";
import { cardCaptureKeys } from "./captureGrammar";
import type { CaptureScreen, CaptureState } from "./captureTypes";
import { captureWords as words } from "./captureWords";

/** How long a key says what became of its capture, and when "saving" begins to be worth a word (ms). */
export const SAID = 4000, SLOW = 300;

/** A key with the screen it stands for now. `lost`: that screen is not connected, or this PC never knew it. */
export interface CaptureKey { key: string; screen: CaptureScreen | null; lost?: "missing" | "unknown" }

/** The keys of a card in the order of the desk, EmberDeck's own screen last and what is missing behind it. Two that mean the
 * same screen now show once. */
export function cardKeys(keys: readonly string[] | undefined, { screens, missing }: CaptureState): CaptureKey[] {
  const shown = new Set<string>();
  const place = ({ screen }: CaptureKey) => screen ? screens.indexOf(screen) : screens.length;
  return cardCaptureKeys(keys).map((key): CaptureKey => {
    const own = key.slice("screen:".length), main = own === "main", screen = screens.find((s) => main ? s.main : s.key === own) ?? null;
    return screen ? { key, screen } : { key, screen, lost: main || missing.includes(own) ? "missing" : "unknown" };
  }).filter(({ screen }) => !screen || (!shown.has(screen.monitor) && !!shown.add(screen.monitor))).sort((a, b) => place(a) - place(b));
}

/** `names`, `line`: the name and the quiet line under it, each with shorter wordings. "screens": the drawing of the desk with this
 * screen filled (ScreensGlyph.tsx). */
export interface KeyName { names: string[]; line: string[]; symbol: "camera" | "screens" | "monitor" }

/** How many screens there are to choose from, besides the one EmberDeck is on. */
const toChoose = (screens: readonly CaptureScreen[]) => screens.filter(({ place }) => place !== "deck").length;

/** One key says what it does, and where if there are several screens; several say where each one looks. */
export function keyName({ screen }: CaptureKey, all: readonly CaptureKey[], screens: readonly CaptureScreen[]): KeyName {
  const count = toChoose(screens), placed = !!screen && screen.place !== "deck" && screen.place !== "number";
  const symbol = placed && count > 1 ? "screens" : "monitor";
  if (!screen) return { names: words.shot(), line: words.shot(), symbol };
  if (screen.place === "deck" || all.length > 1) return { names: screenNames(screen), line: words.shot(), symbol };
  return count > 1 ? { names: words.shot(), line: [...screenNames(screen), ""], symbol } : { names: words.shot(), line: words.whole(), symbol: "camera" };
}

/** `words`: what stands under the name instead of its quiet line, or null. `picture`: of which capture, `done`: its file exists.
 * `flaw`: it is there, but black or not copied: a check mark alone would say too much. `answer`: it says how a capture goes, not only
 * how the key stands; the tile that hides the key says that instead of it. `tap`: what a tap does. */
export interface KeyFace { tone: "calm" | "rest" | "wrong"; words: string[] | null; picture: string | null; done: boolean; flaw: boolean; answer: boolean; tap: "shoot" | "why" | "screen" | "unsaved" }
const calm: KeyFace = { tone: "calm", words: null, picture: null, done: false, flaw: false, answer: false, tap: "shoot" }, answer: KeyFace = { ...calm, answer: true };

const isBlack = ({ last, result }: CaptureState) => !!last?.black && last.id === result?.id;
/** The words for a finished capture. */
function savedWords(state: CaptureState): string[] {
  const { result } = state;
  if (isBlack(state)) return words.black();
  return result?.copied ? words.savedCopied() : result?.copied === false ? words.savedNotCopied() : words.saved();
}

/** `answers`: whether the key speaks for a capture that was asked for as `key` (its own; the first one on the page also for one
 * no key stands for, captureStage.ts). */
export function captureFace({ key, lost }: CaptureKey, state: CaptureState, now: number, answers: (key: string) => boolean = (asked) => asked === key): KeyFace {
  const { shots, waiting, result, busy } = state;
  if (shots !== "ok") return { ...calm, tone: "rest", words: words.impossible(), tap: "why" };
  if (lost) return { ...calm, tone: "rest", words: lost === "unknown" ? words.unknownScreen() : words.noScreen(), tap: "screen" };
  if (waiting?.kind === "shot" && answers(waiting.key)) return { ...answer, tone: "wrong", words: words.unsaved(), tap: "unsaved" };
  const ended = result && answers(result.key) ? result : null;
  if (ended?.id && now - ended.at < SAID) return { ...answer, words: savedWords(state), picture: ended.id, done: true, flaw: isBlack(state) || ended.copied === false };
  if (ended?.error) return { ...answer, tone: "wrong", words: words.failed() };
  if (busy?.kind === "shot" && answers(busy.key)) return { ...answer, words: now - busy.at > SLOW ? words.saving() : null, picture: busy.id ?? null };
  return calm;
}

/** In how many ms a key says something else by itself; null: only when the PC has something new. */
export function nextChange({ result, busy }: CaptureState, now: number): number | null {
  const times = [result?.id ? result.at + SAID : 0, busy ? busy.at + SLOW + 1 : 0].filter((at) => at > now);
  return times.length ? Math.min(...times) - now : null;
}
