// Settings, section "Aufnahme": what holds for every capture on this PC. It stands only in capture.json here, never in the profile, so an
// imported, shared or restored one can neither change where files go nor take a key. No path is shown or typed: the folder comes from
// Windows' own dialog.
import { useEffect, useState } from "react";
import { FolderOpen, Images } from "lucide-react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { Toggle } from "../dialogs/controls";
import { Dialog } from "../dialogs/Dialog";
import { t } from "../i18n";
import "../locales/en-capture";
import "../locales/en-settings35";
import { CaptureHotkeyField, useCaptureSettings } from "./CaptureHotkey";
import "./captureSettings.css";
import { captureState, type CaptureState } from "./captureTypes";
import { CaptureBrowser } from "./CaptureView";
import { captureWords } from "./captureWords";
import { useUnsaved } from "./useUnsaved";

/** A capture that could not be saved is still there: here too, for whoever took it with a key and has no card on the page. */
function Unsaved({ state }: { state: CaptureState }) {
  const { cause, left, working, retry, elsewhere } = useUnsaved(state);
  return <div className="cap-folder cap-unsaved">
    <span role="status"><strong>{t("Noch nicht gespeichert")}</strong><small>{cause} {left}</small></span>
    <button type="button" className="secondary-button" disabled={working} onClick={retry}>{t("Nochmal")}</button>
    <button type="button" className="secondary-button" disabled={working} onClick={elsewhere}>{t("Anderer Ordner")}</button>
  </div>;
}

export function CaptureSettings() {
  const { run } = useDeckActions(), { settings, set } = useCaptureSettings(), state = captureState(useSnapshot((s) => s.capture)), [viewing, setViewing] = useState(false), [choosing, setChoosing] = useState(false);
  const folder = settings?.shotFolder, since = state?.since;
  // Windows was locked meanwhile: no picture lies open afterwards.
  useEffect(() => setViewing(false), [since]);
  const choose = async (reset?: true) => { setChoosing(true); await set(Promise.resolve(run("capture.folder", reset ? { kind: "shot", reset } : { kind: "shot" }))); setChoosing(false); };
  return <div className="cap-settings">
    {state?.waiting && <Unsaved state={state} />}
    <Toggle label={t("Gleich kopieren")} detail={t("Danach mit Strg + V einfügen.")} checked={settings?.copy ?? true} disabled={!settings} onChange={(copy) => void set(Promise.resolve(run("capture.configure", { copy })))} />
    <h3>{t("Speicherort")}</h3>
    <div className="cap-folder">
      <span><strong>{t("Screenshots")}</strong><small>{folder?.label ?? t("Wird gelesen …")}</small>
        {folder && !folder.ok && <small className="cap-folder-gone">{t("Dieser Ordner ist gerade nicht erreichbar.")}</small>}</span>
      <button type="button" className="secondary-button" disabled={!folder} onClick={() => void run("capture.openFolder", { kind: "shot" })}>{t("Öffnen")}</button>
      <button type="button" className="secondary-button" disabled={!folder || choosing} onClick={() => void choose()}>{t("Ändern")}</button>
      {folder?.own && <button type="button" className="secondary-button" disabled={choosing} onClick={() => void choose(true)}>{t("Zurücksetzen")}</button>}
    </div>
    <p className="muted">{t("Screenshots sind PNG-Dateien in voller Größe. Ein anderer Ordner verschiebt keine vorhandenen.")}{folder?.cloud ? ` ${t("Dieser Ordner wird mit OneDrive abgeglichen.")}` : ""}</p>
    <h3>{t("Tasten")}</h3>
    <div className="hotkey-list"><CaptureHotkeyField settings={settings} onSet={(answer) => void set(answer)} /></div>
    <p className="muted">{t("Nimmt den Bildschirm auf, an dem du gerade arbeitest, auch im Spiel.")}</p>
    <button type="button" className="secondary-button cap-recent" disabled={!state} onClick={() => setViewing(true)}><Images size={18} aria-hidden="true" />{t("Letzte Aufnahmen ansehen")}</button>
    {viewing && state && <Dialog icon={<FolderOpen size={24} />} title={captureWords.older()[0]} className="cap-view-dialog" onClose={() => setViewing(false)}><CaptureBrowser state={state} scale={1} /></Dialog>}
  </div>;
}
