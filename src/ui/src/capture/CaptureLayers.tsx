// The quiet layers of the capture card: why something does not work, what is not saved yet, another screen for a key, the last captures,
// and all keys of a small card. Loaded when the first one opens.
import { useContext, useEffect, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { useWidgetEdit } from "../featureHooks";
import { t } from "../i18n";
import "../locales/en-capture";
import { QuietLayer } from "../shell/QuietLayer";
import { WidgetIdContext } from "../widgetContext";
import { withOther } from "./captureChoice";
import "./captureSettings.css";
import type { CaptureScreen, CaptureState } from "./captureTypes";
import { CaptureView } from "./CaptureView";
import { unsavedCause } from "./captureWords";
import { KeyTile, type ShownKey } from "./KeyTile";
import { ScreenMap } from "./ScreenMap";

/** What a layer is about. "view": the last captures, from `id` on; `ask`: with the question whether to delete it for good. */
export type CaptureLayer = { about: "why" } | { about: "keys" } | { about: "unsaved" } | { about: "screen"; key: string } | { about: "view"; id?: string; ask?: boolean };

export function CaptureLayers({ layer, state, keys, scale, onTap, onClose }: { layer: CaptureLayer; state: CaptureState; keys: ShownKey[]; scale: number; onTap: (key: ShownKey) => void; onClose: () => void }) {
  switch (layer.about) {
    case "why": return <Why state={state} onClose={onClose} />;
    case "unsaved": return <Unsaved state={state} onClose={onClose} />;
    case "screen": return <OtherScreen state={state} lost={layer.key} onClose={onClose} />;
    case "view": return <CaptureView state={state} start={layer.id} ask={layer.ask} scale={scale} onClose={onClose} />;
    case "keys": return <QuietLayer title={t("Aufnahme")} onClose={onClose}>
      <div className="cap-all cap-tiles" data-look="stack" data-lines="1" data-state="">
        {keys.map((key) => <KeyTile key={key.at.key} shown={key} state={state} wording={0} inside onTap={() => { onClose(); onTap(key); }} />)}
      </div>
    </QuietLayer>;
  }
}

/** Screenshots cannot be taken here at all: what it is, in one sentence. */
function Why({ state, onClose }: { state: CaptureState; onClose: () => void }) {
  const [title, text] = state.shots === "remoteSession" ? [t("Nicht über Remotedesktop."), t("Direkt am PC geht es wieder.")] : [t("Testkopie."), t("Diese Kopie nimmt nichts auf.")];
  return <QuietLayer title={title} onClose={onClose} actions={<button type="button" onClick={onClose}>{t("Schließen")}</button>}><p>{text}</p></QuietLayer>;
}

/** A key whose screen is not there: which one instead? A tap on one takes its place on the card. */
function OtherScreen({ state, lost, onClose }: { state: CaptureState; lost: string; onClose: () => void }) {
  const { run } = useDeckActions(), change = useWidgetEdit(useContext(WidgetIdContext) ?? ""), known = state.missing.includes(lost.slice("screen:".length));
  const pick = async (screen: CaptureScreen) => {
    const key = screen.main ? "main" : screen.key ?? (await run("capture.screen", { monitorId: screen.monitor }))?.key;
    if (!key) return;
    change((config) => { config.captureKeys = withOther(config.captureKeys, lost, `screen:${key}`); });
    onClose();
  };
  return <QuietLayer title={t("Welcher Bildschirm?")} onClose={onClose}>
    <p className="cap-other">{known ? t("Der gewählte Bildschirm ist nicht angeschlossen.") : t("Diese Karte kommt von einem anderen PC.")}</p>
    <ScreenMap screens={state.screens} onPick={(screen) => void pick(screen)} label={t("Welcher Bildschirm?")} />
  </QuietLayer>;
}

/** A picture that could not be saved is still there for a while: once more, or into another folder. */
function Unsaved({ state: { waiting, game }, onClose }: { state: CaptureState; onClose: () => void }) {
  const { run } = useDeckActions(), [working, setWorking] = useState(false), [again, setAgain] = useState(false), [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 10_000); return () => window.clearInterval(timer); }, []);
  if (!waiting) return null; // the card closes the layer now
  const minutes = Math.max(1, Math.ceil((waiting.until - now) / 60_000));
  const doing = async (what: Promise<unknown>) => { setWorking(true); setAgain(false); const well = await what; setWorking(false); if (well === false) setAgain(true); };
  return <QuietLayer title={t("Noch nicht gespeichert")} onClose={onClose} actions={<>
    <button type="button" disabled={working} onClick={() => void doing(Promise.resolve(run("capture.retry")))}>{t("Nochmal")}</button>
    <button type="button" className="main" disabled={working} onClick={() => void doing(Promise.resolve(run("capture.folder", { kind: "shot" })))}>{t("Anderer Ordner")}{game && <small>{t("verlässt das Spiel")}</small>}</button></>}>
    <p>{unsavedCause(waiting.error)}</p>
    <p role="status">{again ? t("Es hat wieder nicht geklappt.") : ""} {minutes > 1 ? t("Dein Bild ist noch da, {n} Minuten lang.", { n: minutes }) : t("Dein Bild ist noch da, eine Minute lang.")}</p>
  </QuietLayer>;
}
