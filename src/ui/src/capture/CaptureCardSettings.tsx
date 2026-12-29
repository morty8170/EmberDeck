// The card's own settings, two questions: which screens stand on it as keys (the person's desk as a drawing) and how many of the last
// seconds a clip has, several to choose in each, also lengths of one's own. Where files go, sound, quality and the shortcuts are the PC's settings, one tap further
// (CaptureSettings.tsx).
import { Check, ChevronRight } from "lucide-react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import "../locales/en-capture-pc";
import { hasKey, isChosen, lostKeys, withKey, withoutKey } from "./captureChoice";
import { AREA, captureKeyLimit, clipSeconds, shownCaptureKeys } from "./captureGrammar";
import type { WhyTopic } from "./captureKeys";
import "./captureSettings.css";
import { captureState, type CaptureScreen } from "./captureTypes";
import { whyWords } from "./captureWhy";
import { ClipLengths } from "./ClipLengths";
import { ScreenMap } from "./ScreenMap";

export function CaptureCardSettings({ keys, onChange }: { keys: readonly string[] | undefined; onChange: (keys: string[]) => void }) {
  const { run, toast } = useDeckActions(), state = captureState(useSnapshot((s) => s.capture));
  if (!state) return <p className="muted">{t("Wird gelesen …")}</p>;
  const off = (gone: CaptureScreen | string) => { const next = withoutKey(keys, gone); if (next === "last") toast(t("Die Karte braucht mindestens eine Taste.")); else onChange(next); };
  const full = () => toast(t("Höchstens sechs Tasten. Nimm erst eine weg."));
  const on = (key: string) => { const next = withKey(keys, key); if (next === "full") full(); else onChange(next); };
  const lengths = shownCaptureKeys(keys).flatMap((key) => clipSeconds(key) ?? []);
  const pick = async (screen: CaptureScreen) => {
    if (isChosen(keys, screen)) return off(screen);
    // The main screen stays "the main screen", whichever that is one day; any other one gets a key of its own on this PC.
    const key = screen.main ? "main" : screen.key ?? (await run("capture.screen", { monitorId: screen.monitor }))?.key;
    if (key) on(`screen:${key}`);
  };
  const lost = lostKeys(keys, state.screens), cannot = state.clips === "ok" || state.clips === "unchecked" ? null : whyWords(state.clips as WhyTopic);
  return <div className="field cap-choice">
    <span className="field-label">{t("Screenshot von")}</span>
    <ScreenMap screens={state.screens} chosen={(screen) => isChosen(keys, screen)} onPick={(screen) => void pick(screen)} label={t("Screenshot von")} />
    <button type="button" className="screen-tile screen-area" aria-label={`${t("Bereich oder Fenster")}, ${t("Du wählst mit der Maus am PC.")}`} aria-pressed={hasKey(keys, AREA)} onClick={() => hasKey(keys, AREA) ? off(AREA) : on(AREA)}><strong>{hasKey(keys, AREA) && <Check aria-hidden="true" />}{t("Bereich oder Fenster")}</strong><small>{t("Du wählst mit der Maus am PC.")}</small></button>
    {lost.map((key) => <button key={key} type="button" className="screen-lost" onClick={() => off(key)}><span>{t("Ein Bildschirm, der nicht angeschlossen ist")}</span><strong>{t("Entfernen")}</strong></button>)}
    <span className="field-label">{t("Clip der letzten Sekunden")}</span>
    <ClipLengths label={t("Clip der letzten Sekunden")} chosen={lengths} onPick={(seconds) => lengths.includes(seconds) ? off(`clip:${seconds}`) : on(`clip:${seconds}`)} onOwn={(seconds) => on(`clip:${seconds}`)}
      mayAdd={() => { const room = shownCaptureKeys(keys).length < captureKeyLimit; if (!room) full(); return room; }} />
    {cannot && <p className="muted">{cannot.title} {cannot.text}</p>}
    <p className="muted">{t("Jede Auswahl wird eine eigene Taste, höchstens sechs.")}</p>
    <button type="button" className="text-button" onClick={() => openSettingsTab("capture")}>{t("Ordner, Ton und Qualität einstellen")}<ChevronRight size={16} aria-hidden="true" /></button>
  </div>;
}
