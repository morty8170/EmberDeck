// What a key of the capture card is called and what it says right now. Pure, so a test can ask for every state
// (captureKeys.test.ts holds the whole table of the design, first match wins).
//
// A key does what it says. The exceptions stand on it as a word: it cannot work here, its screen is not there, the last seconds are off
// or wait for a game, a capture is not saved yet.
import { screenNames } from "../screens/screenNames";
import { AREA, clipSeconds, shownCaptureKeys } from "./captureGrammar";
import type { CaptureAbility, CaptureScreen, CaptureState } from "./captureTypes";
import { captureWords as words, lengthText } from "./captureWords";

/** How long a key says what became of its capture, when "saving" begins to be worth a word, and how long "one moment" stands (ms). */
export const SAID = 4000, SLOW = 300, MOMENT = 2000;

/** A key: with the screen it stands for now, or with the seconds it saves. `lost`: that screen is not connected, or this PC never knew
 * it. */
export interface CaptureKey { key: string; screen: CaptureScreen | null; lost?: "missing" | "unknown"; seconds?: number }

/** The keys of a card: screens in the order of the desk, EmberDeck's own last and what is missing behind it, then the area, then the
 * clips, the shortest first. Two that mean the same screen now show once. */
export function cardKeys(keys: readonly string[] | undefined, { screens, missing }: CaptureState): CaptureKey[] {
  const shown = new Set<string>();
  const place = ({ key, screen, seconds }: CaptureKey) => seconds ? screens.length + seconds : key === AREA ? screens.length + 1 : screen ? screens.indexOf(screen) : screens.length;
  return shownCaptureKeys(keys).map((key): CaptureKey => {
    const seconds = clipSeconds(key);
    if (seconds) return { key, screen: null, seconds };
    if (key === AREA) return { key, screen: null };
    const own = key.slice("screen:".length), main = own === "main", screen = screens.find((s) => main ? s.main : s.key === own) ?? null;
    return screen ? { key, screen } : { key, screen, lost: main || missing.includes(own) ? "missing" : "unknown" };
  }).filter(({ screen }) => !screen || (!shown.has(screen.monitor) && !!shown.add(screen.monitor))).sort((a, b) => place(a) - place(b));
}

/** `names`, `line`: the name and the quiet line under it, each with shorter wordings. "screens": the drawing of the desk with this
 * screen filled (ScreensGlyph.tsx). */
export interface KeyName { names: string[]; line: string[]; symbol: "camera" | "screens" | "monitor" | "area" | "clip" }
/** Whether it is the key of a whole screen. */
const isScreen = ({ key, seconds }: CaptureKey) => !seconds && key !== AREA;

/** How many screens there are to choose from, besides the one EmberDeck is on. */
const toChoose = (screens: readonly CaptureScreen[]) => screens.filter(({ place }) => place !== "deck").length;

/** One key says what it does, and where if there are several screens; several say where each one looks. */
export function keyName({ key, screen, seconds }: CaptureKey, all: readonly CaptureKey[], screens: readonly CaptureScreen[]): KeyName {
  if (seconds) return { names: words.clip(seconds), line: words.ready(lengthText(seconds)), symbol: "clip" };
  if (key === AREA) return { names: words.area(), line: words.orWindow(), symbol: "area" };
  const count = toChoose(screens), placed = !!screen && screen.place !== "deck" && screen.place !== "number";
  const symbol = placed && count > 1 ? "screens" : "monitor";
  if (!screen) return { names: words.shot(), line: words.shot(), symbol };
  if (screen.place === "deck" || all.filter(isScreen).length > 1) return { names: screenNames(screen), line: words.shot(), symbol };
  return count > 1 ? { names: words.shot(), line: [...screenNames(screen), ""], symbol } : { names: words.shot(), line: words.whole(), symbol: "camera" };
}

/** What a layer explains (CaptureLayers.tsx). */
export type WhyTopic = Exclude<CaptureAbility, "ok" | "unchecked"> | "waiting" | "battery" | "noScreen" | "noPicture" | "busy" | "crashed" | "failed";

/** `words`: what stands under the name instead of its quiet line, or null. `picture`: of which capture, `done`: its file exists.
 * `flaw`: it is there, but black or not copied: a check mark alone would say too much. `answer`: it says how a capture goes, not only
 * how the key stands; the tile that hides the key says that instead of it. `level`: how full the seconds are, 0 to 1, while they are
 * not. `tap`: what a tap does ("ask": the one question about the last seconds, "start": as the person had them before). */
export interface KeyFace {
  tone: "calm" | "rest" | "on" | "wrong"; words: string[] | null; picture: string | null; done: boolean; flaw: boolean; answer: boolean; level?: number;
  tap: "shoot" | "area" | "cancel" | "save" | "ask" | "start" | "why" | "screen" | "unsaved" | "none"; why?: WhyTopic;
}
const calm: KeyFace = { tone: "calm", words: null, picture: null, done: false, flaw: false, answer: false, tap: "shoot" }, answer: KeyFace = { ...calm, answer: true };

const isBlack = ({ last, result }: CaptureState) => !!last?.black && last.id === result?.id;
/** The words for a finished capture. */
function savedWords(state: CaptureState): string[] {
  const { result } = state;
  if (isBlack(state)) return words.black();
  if (result?.seconds) return words.savedClip(lengthText(result.seconds));
  return result?.copied ? words.savedCopied() : result?.copied === false ? words.savedNotCopied() : words.saved();
}

/** Whole seconds that a clip would have now. */
export const kept = ({ replay }: CaptureState, now: number) => replay.state === "held" ? Math.floor(replay.held ?? 0)
  : replay.state === "running" && replay.since ? Math.max(0, Math.min(replay.holds || Infinity, Math.floor((now - replay.since) / 1000))) : 0;

/** How a clip key stands while nothing of it is on its way. */
function clipStands(seconds: number, state: CaptureState, now: number): KeyFace {
  const { replay, screens } = state, rest = (said: string[], why?: WhyTopic): KeyFace => ({ ...calm, tone: "rest", words: said, tap: why ? "why" : "none", why });
  const wrong = (said: string[], why: WhyTopic): KeyFace => ({ ...calm, tone: "wrong", words: said, tap: "why", why });
  if (replay.reason === "crashed") return rest(words.crashed(), "crashed");
  if (replay.mode === "off") return { ...calm, tone: "rest", words: words.off(), tap: replay.asked ? "start" : "ask" };
  switch (replay.state) {
    case "running": case "held": {
      const have = kept(state, now), place = toChoose(screens) > 1 && replay.place ? screenNames({ place: replay.place, number: replay.number ?? 0 })[0] : null;
      return have >= seconds ? { ...calm, tone: "on", words: words.ready(lengthText(seconds), place), tap: "save" } : { ...calm, words: words.filling(Math.max(1, have)), level: have / seconds, tap: "save" };
    }
    case "waiting": return rest(words.waiting(), "waiting");
    case "paused": return replay.reason === "battery" ? rest(words.battery(), "battery") : replay.reason === "noScreen" ? rest(words.noScreen(), "noScreen") : rest(words.pause());
    case "failed": return replay.reason === "driver" ? rest(words.starting()) : replay.reason === "busy" ? rest(words.busy(), "busy")
      : replay.reason === "noPicture" ? wrong(words.noPicture(), "noPicture") : wrong(words.failed(), "failed");
    default: return rest(words.starting()); // "starting", and "off" for the moment until the PC knows that this card needs seconds
  }
}

/** `answers`: whether the key speaks for a capture that was asked for as `key` (its own; the first one on the page also for one
 * no key stands for, captureStage.ts). */
export function captureFace({ key, lost, seconds }: CaptureKey, state: CaptureState, now: number, answers: (key: string) => boolean = (asked) => asked === key): KeyFace {
  const { shots, clips, waiting, result, busy } = state, area = key === AREA, tap = seconds ? "save" : area ? "area" : "shoot", able: CaptureAbility = seconds ? clips : shots;
  if (able !== "ok" && able !== "unchecked") return { ...calm, tone: "rest", words: words.impossible(), tap: "why", why: able };
  if (lost) return { ...calm, tone: "rest", words: lost === "unknown" ? words.unknownScreen() : words.noScreen(), tap: "screen" };
  if (waiting && answers(waiting.key)) return { ...answer, tone: "wrong", words: words.unsaved(), tap: "unsaved" };
  const ended = result && answers(result.key) ? result : null, age = ended ? now - ended.at : 0;
  if (ended?.id && age < SAID) return { ...answer, tone: seconds ? "on" : "calm", words: savedWords(state), picture: ended.id, done: true, flaw: isBlack(state) || ended.copied === false, tap };
  // Off or waiting: the key says so anyway, and whoever pressed a keyboard shortcut hears it as a message (captureAnswer.ts).
  if (ended?.error === "notReady") { if (age < MOMENT && !["off", "waiting", "paused"].includes(state.replay.state)) return { ...answer, words: words.wait(), tap }; }
  // A screen's key says it until the next tap; one for clips has to say again how it stands.
  else if (ended?.error && (!seconds || age < SAID)) return { ...answer, tone: "wrong", words: words.failed(), tap };
  // With a game in front nothing may lie over it: the key says before that it takes the whole screen of the game.
  const stands = seconds ? clipStands(seconds, state, now) : area ? { ...calm, words: state.game ? words.game() : null, tap } as KeyFace : calm;
  if (!busy || !answers(busy.key)) return stands;
  if (busy.kind === "area") return { ...answer, words: words.choosing(), tap: "cancel" };
  const slow = now - busy.at > SLOW;
  return { ...answer, tone: seconds ? "on" : "calm", words: slow ? words.saving() : stands.words, picture: busy.id ?? null, tap: seconds && slow ? "none" : tap };
}

/** In how many ms a key says something else by itself; null: only when the PC has something new. `longest`: the longest clip on the
 * card, whose level rises once a second until it is full. */
export function nextChange(state: CaptureState, now: number, longest = 0): number | null {
  const { result, busy, replay } = state, have = kept(state, now), rises = replay.state === "running" && replay.since && have < longest && have < replay.holds;
  const times = [result?.id ? result.at + SAID : 0, result?.error && longest ? result.at + (result.error === "notReady" ? MOMENT : SAID) : 0, busy ? busy.at + SLOW + 1 : 0,
    rises ? replay.since! + (have + 1) * 1000 : 0].filter((at) => at > now);
  return times.length ? Math.min(...times) - now : null;
}
