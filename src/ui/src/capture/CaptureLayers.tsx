// The quiet layers of the capture card: the one question about the last seconds, why something does not work, what is not saved yet,
// another screen for a key, the last captures, and all keys of a small card. Loaded when the first one opens.
import { Camera, CircleHelp, History, Monitor, TriangleAlert } from "lucide-react";
import { useContext, useEffect, useEffectEvent, useState } from "react";
import { approvalArmMs } from "../approvalGuard";
import { useArmed } from "../armed";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { useWidgetEdit } from "../featureHooks";
import { t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import "../locales/en-capture-pc";
import { topOverlay } from "../overlayStack";
import { QuietLayer } from "../shell/QuietLayer";
import { WidgetIdContext } from "../widgetContext";
import { withOther } from "./captureChoice";
import "./captureSettings.css";
import type { WhyTopic } from "./captureKeys";
import { captureState, type CaptureMode, type CaptureScreen, type CaptureState } from "./captureTypes";
import { onEveryClip, staysInMemory } from "./captureSaid";
import { CaptureView } from "./CaptureView";
import { whyWords } from "./captureWhy";
import { KeyTile, type ShownKey } from "./KeyTile";
import { ScreenMap } from "./ScreenMap";
import { useUnsaved } from "./useUnsaved";

/** What a layer is about. "view": the last captures, from `id` on; `ask`: with the question whether to delete it for good. */
export type CaptureLayer = { about: "why"; topic: WhyTopic } | { about: "ask" } | { about: "keys" } | { about: "unsaved" } | { about: "screen"; key: string } | { about: "view"; id?: string; ask?: boolean };

export function CaptureLayers({ layer, state, keys, scale, onTap, onLayer, onClose }: { layer: CaptureLayer; state: CaptureState; keys: ShownKey[]; scale: number; onTap: (key: ShownKey) => void; onLayer: (layer: CaptureLayer) => void; onClose: () => void }) {
  switch (layer.about) {
    case "why": return <Why topic={layer.topic} onClose={onClose} />;
    case "ask": return <Ask memory={state.replay.memory} onClose={onClose} />;
    case "unsaved": return <Unsaved state={state} onClose={onClose} />;
    case "screen": return <OtherScreen state={state} lost={layer.key} onClose={onClose} />;
    case "view": return <CaptureView state={state} start={layer.id} ask={layer.ask} scale={scale} onQuestion={() => onLayer({ about: "ask" })} onClose={onClose} />;
    case "keys": return <QuietLayer icon={<Camera size={24} />} title={t("Aufnahme")} onClose={onClose}>
      <div className="cap-all cap-tiles" data-look="stack" data-lines="1" data-state="">
        {keys.map((key) => <KeyTile key={key.at.key} shown={key} state={state} wording={0} inside onTap={() => { onClose(); onTap(key); }} />)}
      </div>
    </QuietLayer>;
  }
}

/** Why a key does nothing right now, in one sentence, and the one thing that can be done about it. */
function Why({ topic, onClose }: { topic: WhyTopic; onClose: () => void }) {
  const { run } = useDeckActions(), { title, text, way } = whyWords(topic);
  const go = () => { if (way!.settings) openSettingsTab("capture"); else void run("capture.replay", { mode: way!.mode! }); onClose(); };
  return <QuietLayer icon={<CircleHelp size={24} />} title={title} onClose={onClose} actions={<><button type="button" onClick={onClose}>{t("Schließen")}</button>{way && <button type="button" className="main" onClick={go}>{way.name}</button>}</>}><p>{text}</p></QuietLayer>;
}

/** The one question, at the first tap on a clip key: nothing of the PC is kept before somebody has said yes here. "Nicht jetzt" changes
 * nothing, so the next tap asks again. */
function Ask({ memory, onClose, device, onNo = onClose }: { memory: number; onClose: () => void; device?: string; onNo?: () => void }) {
  const { run } = useDeckActions(), say = (mode: CaptureMode) => () => { void run("capture.replay", { mode }); onClose(); };
  // A device's question comes up without a tap here, perhaps under a finger that is on its way to something else.
  const armed = useArmed(approvalArmMs, true), yes = (mode: CaptureMode) => device ? armed(say(mode)) : { onClick: say(mode) };
  return <QuietLayer icon={<History size={24} />} title={t("Die letzten Sekunden bereithalten?")} className={`cap-ask${device ? " cap-asked" : ""}`} guest={!!device} onClose={onNo} actions={<>
    <button type="button" onClick={onNo}>{t("Nicht jetzt")}</button>
    <button type="button" {...yes("always")}>{t("Immer")}</button>
    <button type="button" className="main" {...yes("games")}>{t("Nur in Spielen")}</button></>}>
    {device && <p>{t("„{device}“ hat danach gefragt.", { device })}</p>}
    <p>{t("Dann speichert ein Tipp, was gerade passiert ist.")}</p>
    <p>{onEveryClip()}</p>
    <p>{t("Mit Ton vom PC und Stimmen aus Gesprächen, ohne dein Mikrofon. Sag den anderen Bescheid.")}</p>
    <p>{staysInMemory(memory)}</p>
    <p>{t("Ein Zeichen in der Leiste unten zeigt, wann Sekunden bereitliegen. Tipp darauf, um es auszuschalten.")}</p>
  </QuietLayer>;
}

/** Nothing the person has open lies on the deck: no window, no other layer, no tour or large notice, not the layout editor; and it can be seen. */
const deckIsFree = () => document.visibilityState !== "hidden" && !topOverlay() && !document.querySelector(".quiet-layer:not(.cap-asked), .hint-backdrop, .tour, .update-screen, .app.is-editing");
/** The name a device gave itself, for a place between quotation marks: without any of its own, and without what cannot be seen. */
const plainName = (name: string) => name.replace(/[\p{C}\p{Zl}\p{Zp}"„“”‟«»″‶〝〞〟＂❝❞❠]/gu, "").trim() || t("Handy & Tablet");

/** The same question when a phone or tablet asked for it (ClipAsk.tsx), wherever the deck is. It waits for whatever the person has open, ends after
 * its time (the PC counts it as well, ClipQuestion.cs) and goes once they are on, whoever did that. */
export function ClipQuestion({ asked: { device, seconds }, onClose }: { asked: { device: string; seconds: number }; onClose: () => void }) {
  const { run } = useDeckActions(), replay = captureState(useSnapshot((s) => s.capture))?.replay, off = replay?.mode === "off", [free, setFree] = useState(deckIsFree);
  const close = useEffectEvent(onClose);
  useEffect(() => { if (!off) close(); }, [off]);
  useEffect(() => {
    const look = window.setInterval(() => setFree(deckIsFree()), 200), end = window.setTimeout(() => close(), seconds * 1000);
    return () => { window.clearInterval(look); window.clearTimeout(end); };
  }, [seconds]);
  return off && free ? <Ask memory={replay.memory} device={plainName(device)} onClose={onClose} onNo={() => { void run("capture.notNow"); onClose(); }} /> : null;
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
  return <QuietLayer icon={<Monitor size={24} />} title={t("Welcher Bildschirm?")} onClose={onClose}>
    <p className="cap-other">{known ? t("Der gewählte Bildschirm ist nicht angeschlossen.") : t("Diese Karte kommt von einem anderen PC.")}</p>
    <ScreenMap screens={state.screens} onPick={(screen) => void pick(screen)} label={t("Welcher Bildschirm?")} />
  </QuietLayer>;
}

/** A picture that could not be saved is still there for a while: once more, into another folder, or not at all. */
function Unsaved({ state, onClose }: { state: CaptureState; onClose: () => void }) {
  const { cause, left, working, sure, retry, elsewhere, discard } = useUnsaved(state);
  if (!state.waiting) return null; // the card closes the layer now
  return <QuietLayer icon={<TriangleAlert size={24} />} title={t("Noch nicht gespeichert")} onClose={onClose} actions={<>
    <button type="button" disabled={working} onClick={discard}>{sure ? t("Wirklich?") : t("Verwerfen")}</button>
    <button type="button" disabled={working} onClick={retry}>{t("Nochmal")}</button>
    <button type="button" className="main" disabled={working} onClick={elsewhere}>{t("Anderer Ordner")}{state.game && <small>{t("verlässt das Spiel")}</small>}</button></>}>
    <p>{cause}</p>
    <p role="status">{left}</p>
  </QuietLayer>;
}
