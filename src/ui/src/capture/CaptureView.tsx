// The last captures, one at a time: the picture, when it was and how large, and four things to do with it. Over the card in a quiet
// layer (CaptureLayers.tsx), so nothing here takes a game out of the foreground, except the two buttons that say so; from the settings
// in an ordinary window.
import { useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Image } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { locale, t } from "../i18n";
import "../locales/en-capture-pc";
import { QuietLayer } from "../shell/QuietLayer";
import { CaptureActions, CapturePicture, captureSize, captureTitle, leavesGame, useCaptureList, useCaptureTime, useRemoveCapture } from "./CaptureParts";
import { canKeep } from "./captureSaid";
import type { CaptureState } from "./captureTypes";
import { captureWords } from "./captureWords";

/** "Heute", "Gestern", else the date. */
function day(at: number): string {
  const midnight = new Date().setHours(0, 0, 0, 0), days = Math.round((midnight - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? t("Heute") : days === 1 ? t("Gestern") : new Date(at).toLocaleDateString(locale(), { day: "numeric", month: "short" });
}

/** `start`: the capture to begin with, else the newest. `ask`: begin with the question whether to delete it for good. */
interface Browse { state: CaptureState; start?: string; ask?: boolean; scale: number }

/** What the view shows and does, without a frame. `answers`: the two answers while it asks something. */
function useBrowser({ state, start, ask = false, scale }: Browse): { title: string; empty: boolean; body: ReactNode; answers?: ReactNode; onKey: (key: string) => boolean } {
  const { run } = useDeckActions(), time = useCaptureTime(), listed = useCaptureList(true, state), items = listed ?? (state.last ? [state.last] : null);
  const [id, setId] = useState(start), [asking, setAsking] = useState(ask ? start : undefined), place = useRef(0), remove = useRemoveCapture((item) => setAsking(item.id));
  // One that was deleted makes room for the next older one.
  const found = items?.findIndex((item) => item.id === id) ?? -1, index = found >= 0 ? found : Math.max(0, Math.min(place.current, (items?.length ?? 1) - 1)), item = items?.[index];
  if (found >= 0) place.current = index;
  if (!item) return { title: captureWords.older()[0], empty: true, onKey: () => false, body: <p className="cap-view-none" role="status">{items ? <><Image aria-hidden="true" />{captureWords.nothing()[0]}</> : t("Wird geladen …")}</p> };
  const go = (step: number) => { const next = items![index + step]; if (next) { setAsking(undefined); setId(next.id); } return true; };
  const question = asking === item.id, last = items!.length - 1;
  return {
    title: captureTitle(item), empty: false,
    onKey: (key) => key === "ArrowLeft" ? go(-1) : key === "ArrowRight" ? go(1) : key === "Delete" && !question && !item.away ? (remove(item), true) : false,
    // The lit one harms nothing.
    answers: question ? <><button type="button" onClick={() => { setAsking(undefined); void run("capture.delete", { id: item.id, permanent: true }); }}>{t("Löschen")}</button>
      <button type="button" className="main" onClick={() => setAsking(undefined)}>{t("Behalten")}</button></> : undefined,
    body: <>
      <div className="cap-view-stage">
        <button type="button" className="cap-view-go" aria-label={t("Neuere Aufnahme")} disabled={index === 0} onClick={() => go(-1)}><ChevronLeft aria-hidden="true" /></button>
        <CapturePicture id={item.id} large alt={`${captureTitle(item)}, ${day(item.at)} ${time(item.at)}`} />
        <button type="button" className="cap-view-go" aria-label={t("Ältere Aufnahme")} disabled={index >= last} onClick={() => go(1)}><ChevronRight aria-hidden="true" /></button>
      </div>
      <p className="cap-view-info"><span>{item.away ? t("Ordner nicht erreichbar") : `${day(item.at)} ${time(item.at)} · ${captureSize(item.bytes)}`}</span>{last > 0 && <span>{t("{n} von {count}", { n: index + 1, count: last + 1 })}</span>}</p>
      {item.black && <p className="cap-view-note">{t("Das Bild ist schwarz. Geschützte Inhalte lassen sich nicht aufnehmen.")}</p>}
      {question ? <p className="cap-view-note" role="alert">{t("Hier gibt es keinen Papierkorb. Endgültig löschen?")}</p>
        : <><div className="cap-view-acts"><CaptureActions item={item} game={state.game} scale={scale} onAsk={(one) => setAsking(one.id)} /></div>
          {state.game && <p className="cap-view-note cap-view-leaves">{leavesGame(item)[0]}</p>}</>}
    </>,
  };
}

/** The way out of keeping the last seconds without leaving a game, and back in. `onQuestion`: nobody has said yes yet, so it is asked first. */
function KeepSwitch({ replay, onQuestion }: { replay: CaptureState["replay"]; onQuestion: () => void }) {
  const { run } = useDeckActions(), on = replay.mode !== "off";
  return <button type="button" role="switch" aria-checked={on} className="cap-view-keep" onClick={() => { if (!on && !replay.asked) onQuestion(); else void run("capture.replay", { mode: on ? "off" : "last" }); }}>
    <span>{t("Letzte Sekunden bereithalten")}</span><i aria-hidden="true" /></button>;
}

export function CaptureView({ onClose, onQuestion, ...browse }: Browse & { onClose: () => void; onQuestion: () => void }) {
  const { title, empty, body, answers, onKey } = useBrowser(browse), { replay } = browse.state;
  // Nothing stands between a question and its answers.
  const keeps = canKeep(browse.state) && !answers;
  return <QuietLayer icon={<Image size={24} />} title={title} className={`cap-view${keeps ? " cap-view-keeps" : ""}`} onClose={onClose} onKey={({ key }) => onKey(key)} actions={empty ? <button type="button" onClick={onClose}>{t("Schließen")}</button> : answers}>
    {body}{keeps && <KeepSwitch replay={replay} onQuestion={onQuestion} />}</QuietLayer>;
}

/** The same in a window that somebody opened from the settings. */
export function CaptureBrowser(browse: Browse) {
  const { body, answers, onKey } = useBrowser(browse);
  return <div className="cap-browser" onKeyDown={(event) => { if (onKey(event.key)) event.preventDefault(); }}>{body}{answers && <div className="quiet-actions">{answers}</div>}</div>;
}
