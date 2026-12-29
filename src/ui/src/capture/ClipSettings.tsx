// Settings, section "Aufnahme", the part about the last seconds: whether they are kept, of which screen, how good and with which sound.
// Off until somebody chooses here or answers the question of a card; the choice stands only in capture.json on this PC. Every row stays
// usable while clips are off, so everything can be set before.
import { useDeckActions } from "../DeckContext";
import { ChoiceChips, Toggle } from "../dialogs/controls";
import { t } from "../i18n";
import "../locales/en-capture-pc";
import { screenName } from "../screens/screenNames";
import type { WhyTopic } from "./captureKeys";
import { onEveryClip, staysInMemory } from "./captureSaid";
import type { CaptureMode, CaptureQuality, CaptureSettings, CaptureState } from "./captureTypes";
import { whyWords } from "./captureWhy";
import { captureWords, lengthText } from "./captureWords";

const qualities = (): [CaptureQuality, string][] => [["small", t("Klein")], ["normal", t("Normal")], ["full", t("Volle Größe")]];
const qualityName = (quality: CaptureQuality) => qualities().find(([one]) => one === quality)![1];
/** How it stands right now, in a sentence. */
function stands({ replay }: CaptureState): string {
  if (replay.reason === "crashed") return `${whyWords("crashed").title} ${whyWords("crashed").text}`;
  if (replay.mode === "off") return "";
  if (!replay.holds) return t("Noch braucht sie niemand: Leg eine Taste dafür auf die Karte „Aufnahme“ oder nimm unten ein Tastenkürzel.");
  switch (replay.state) {
    case "running": case "held": return t("Läuft gerade.");
    case "waiting": return `${whyWords("waiting").title} ${whyWords("waiting").text}`;
    case "paused": return replay.reason === "battery" || replay.reason === "noScreen" ? `${whyWords(replay.reason).title} ${whyWords(replay.reason).text}` : captureWords.pause()[0];
    case "failed": return replay.reason === "driver" ? captureWords.starting()[0] : `${whyWords(replay.reason as WhyTopic).title} ${whyWords(replay.reason as WhyTopic).text}`;
    default: return captureWords.starting()[0];
  }
}

export function ClipSettings({ state, settings, set }: { state: CaptureState; settings: CaptureSettings | null; set: (answer: Promise<CaptureSettings | null | undefined>) => unknown }) {
  const { run } = useDeckActions(), { clips, replay } = state;
  if (clips !== "ok" && clips !== "unchecked") { const { title, text } = whyWords(clips); return <><h3>{t("Clips")}</h3><p className="muted">{title} {text}</p></>; }
  const own = state.screens.filter(({ deck }) => !deck), change = (what: { clipScreen?: string; quality?: CaptureQuality; sound?: boolean }) => void set(Promise.resolve(run("capture.configure", what)));
  const pick = async (monitor: string) => {
    if (monitor === "auto") return change({ clipScreen: "auto" });
    const key = own.find((screen) => screen.monitor === monitor)?.key ?? (await run("capture.screen", { monitorId: monitor }))?.key;
    if (key) change({ clipScreen: key });
  };
  const from = settings?.clipScreen ?? "auto", chosen = own.find(({ key }) => key === from), usual = own.find(({ main }) => main), now = stands(state);
  return <>
    <h3>{t("Clips")}</h3>
    <ChoiceChips<CaptureMode> label={t("Letzte Sekunden bereithalten")} value={replay.mode} options={[["off", t("Aus")], ["games", t("Nur in Spielen")], ["always", t("Immer")]]} onChange={(mode) => void run("capture.replay", { mode })} />
    <p className="muted">{now && <span role="status">{now} </span>}{staysInMemory(replay.memory)}</p>
    <p className="muted">{onEveryClip()}</p>
    {own.length > 1 && <>
      <ChoiceChips label={t("Bildschirm für Clips")} value={from === "auto" ? "auto" : chosen?.monitor ?? "gone"} columns={own.length > 3 ? 3 : undefined}
        options={[["auto", t("Automatisch")], ...own.map((screen): [string, string] => [screen.monitor, screenName(screen)])]} onChange={(monitor) => void pick(monitor)} />
      <p className="muted">{from !== "auto" && !chosen ? t("Der gewählte Bildschirm ist nicht angeschlossen.") : t("Automatisch: der Bildschirm mit dem Spiel, sonst {name}.", { name: usual ? screenName(usual) : t("Hauptmonitor") })}</p></>}
    {settings && <>
      <ChoiceChips<CaptureQuality> label={t("Qualität der Clips")} value={settings.quality} options={qualities()} onChange={(quality) => change({ quality })} />
      <p className="muted">{t("30 s sind etwa {a} MB, mit „Klein“ etwa {b} MB.", { a: settings.megabytes[settings.quality], b: settings.megabytes.small })}
        {settings.used !== settings.quality && ` ${t("Für {length} nimmt EmberDeck „{quality}“, sonst reicht der Speicher nicht.", { length: lengthText(settings.seconds), quality: qualityName(settings.used) })}`}</p>
      <Toggle label={t("Ton vom PC")} detail={t("Auch Stimmen aus Gesprächen: Sag den anderen Bescheid. Dein Mikrofon wird nicht aufgenommen.")} checked={settings.sound} onChange={(sound) => change({ sound })} /></>}
  </>;
}
