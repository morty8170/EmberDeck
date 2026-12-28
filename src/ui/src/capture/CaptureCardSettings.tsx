// The card's own settings: which screens stand on it as keys. The person's desk as a drawing, several to choose; where the pictures go
// and the shortcut are the PC's settings, one tap further (CaptureSettings.tsx).
import { ChevronRight } from "lucide-react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import "../locales/en-capture";
import { isChosen, lostKeys, withKey, withoutKey } from "./captureChoice";
import "./captureSettings.css";
import { captureState, type CaptureScreen } from "./captureTypes";
import { ScreenMap } from "./ScreenMap";

export function CaptureCardSettings({ keys, onChange }: { keys: readonly string[] | undefined; onChange: (keys: string[]) => void }) {
  const { run, toast } = useDeckActions(), state = captureState(useSnapshot((s) => s.capture));
  if (!state) return <p className="muted">{t("Wird gelesen …")}</p>;
  const off = (gone: CaptureScreen | string) => { const next = withoutKey(keys, gone); if (next === "last") toast(t("Eine Taste braucht die Karte.")); else onChange(next); };
  const pick = async (screen: CaptureScreen) => {
    if (isChosen(keys, screen)) return off(screen);
    // The main screen stays "the main screen", whichever that is one day; any other one gets a key of its own on this PC.
    const key = screen.main ? "main" : screen.key ?? (await run("capture.screen", { monitorId: screen.monitor }))?.key;
    if (!key) return;
    const next = withKey(keys, `screen:${key}`);
    if (next === "full") toast(t("Höchstens sechs Tasten. Nimm erst eine weg.")); else onChange(next);
  };
  const lost = lostKeys(keys, state.screens);
  return <div className="field cap-choice">
    <span className="field-label">{t("Screenshot von")}</span>
    <ScreenMap screens={state.screens} chosen={(screen) => isChosen(keys, screen)} onPick={(screen) => void pick(screen)} label={t("Screenshot von")} />
    {lost.map((key) => <button key={key} type="button" className="screen-lost" onClick={() => off(key)}><span>{t("Ein Bildschirm, der nicht angeschlossen ist")}</span><strong>{t("Entfernen")}</strong></button>)}
    <p className="muted">{t("Jede Auswahl wird eine eigene Taste, höchstens sechs.")}</p>
    <button type="button" className="text-button" onClick={() => openSettingsTab("capture")}>{t("Ordner und Tasten einstellen")}<ChevronRight size={16} aria-hidden="true" /></button>
  </div>;
}
