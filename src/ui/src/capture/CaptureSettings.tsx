// Settings, section "Aufnahme": what holds for every capture on this PC. It stands only in capture.json here, never in the profile, so an
// imported, shared or restored one can neither change where files go nor take a key. No path is shown or typed: the folder comes from
// Windows' own dialog.
import { useEffect, useState } from "react";
import { FolderOpen, Images } from "lucide-react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { Toggle } from "../dialogs/controls";
import { Dialog } from "../dialogs/Dialog";
import { t } from "../i18n";
import "../locales/en-capture-pc";
import "../locales/en-settings35";
import { CaptureHotkeyField, useCaptureSettings } from "./CaptureHotkey";
import "./captureSettings.css";
import { captureState, type CaptureFolder, type CaptureState } from "./captureTypes";
import { ClipSettings } from "./ClipSettings";
import { CaptureBrowser } from "./CaptureView";
import { captureWords } from "./captureWords";
import { ClipLengths } from "./ClipLengths";
import { useUnsaved } from "./useUnsaved";

/** A capture that could not be saved is still there: here too, for whoever took it with a key and has no card on the page. */
function Unsaved({ state }: { state: CaptureState }) {
  const { cause, left, working, sure, retry, elsewhere, discard } = useUnsaved(state);
  return <div className="cap-folder cap-unsaved">
    <span role="status"><strong>{t("Noch nicht gespeichert")}</strong><small>{cause} {left}</small></span>
    <button type="button" className="secondary-button" disabled={working} onClick={discard}>{sure ? t("Wirklich?") : t("Verwerfen")}</button>
    <button type="button" className="secondary-button" disabled={working} onClick={retry}>{t("Nochmal")}</button>
    <button type="button" className="secondary-button" disabled={working} onClick={elsewhere}>{t("Anderer Ordner")}</button>
  </div>;
}

/** Where one kind of captures goes: only a short name of the folder, never its path. */
function Place({ name, folder, busy, onOpen, onChange, onReset }: { name: string; folder: CaptureFolder | undefined; busy: boolean; onOpen: () => void; onChange: () => void; onReset: () => void }) {
  return <div className="cap-folder" role="group" aria-label={name}>
    <span><strong>{name}</strong><small>{folder?.label ?? t("Wird gelesen …")}</small>
      {folder && !folder.ok && <small className="cap-folder-gone">{t("Dieser Ordner ist gerade nicht erreichbar.")}</small>}</span>
    <button type="button" className="secondary-button" disabled={!folder} onClick={onOpen}>{t("Öffnen")}</button>
    <button type="button" className="secondary-button" disabled={!folder || busy} onClick={onChange}>{t("Ändern")}</button>
    {folder?.own && <button type="button" className="secondary-button" disabled={busy} onClick={onReset}>{t("Zurücksetzen")}</button>}
  </div>;
}

export function CaptureSettings() {
  const { run } = useDeckActions(), { settings, set } = useCaptureSettings(), state = captureState(useSnapshot((s) => s.capture)), [viewing, setViewing] = useState(false), [choosing, setChoosing] = useState(false);
  const since = state?.since, cloud = settings?.shotFolder.cloud || settings?.clipFolder.cloud;
  // Windows was locked meanwhile: no picture lies open afterwards.
  useEffect(() => setViewing(false), [since]);
  const choose = async (kind: "shot" | "clip", reset?: true) => { setChoosing(true); await set(Promise.resolve(run("capture.folder", reset ? { kind, reset } : { kind }))); setChoosing(false); };
  const length = (clipLength: number | null) => void set(Promise.resolve(run("capture.configure", { clipLength })));
  const place = (kind: "shot" | "clip", name: string) => <Place name={name} folder={kind === "shot" ? settings?.shotFolder : settings?.clipFolder} busy={choosing}
    onOpen={() => void run("capture.openFolder", { kind })} onChange={() => void choose(kind)} onReset={() => void choose(kind, true)} />;
  return <div className="cap-settings">
    {state?.waiting && <Unsaved state={state} />}
    <h3>{t("Screenshots")}</h3>
    <Toggle label={t("Gleich kopieren")} detail={t("Danach mit Strg + V einfügen.")} checked={settings?.copy ?? true} disabled={!settings} onChange={(copy) => void set(Promise.resolve(run("capture.configure", { copy })))} />
    {state && <ClipSettings state={state} settings={settings} set={set} />}
    <h3>{t("Speicherort")}</h3>
    {place("shot", t("Screenshots"))}{place("clip", t("Clips"))}
    <p className="muted">{t("Screenshots sind PNG-Dateien in voller Größe, Clips MP4. Ein anderer Ordner verschiebt keine vorhandenen.")}{cloud ? ` ${t("Ein Ordner wird mit OneDrive abgeglichen.")}` : ""}</p>
    <h3>{t("Tastenkürzel")}</h3>
    <div className="hotkey-list">{(["shot", "clip"] as const).map((what) => <CaptureHotkeyField key={what} what={what} settings={settings} onSet={(answer) => void set(answer)} />)}</div>
    <p className="muted">{t("Der Screenshot nimmt den Bildschirm, an dem du gerade arbeitest. Beide gehen auch im Spiel.")}</p>
    {settings?.hotkeys.clip && <div className="field cap-key-length"><span className="field-label">{t("So viel speichert das Kürzel")}</span>
      <ClipLengths label={t("So viel speichert das Kürzel")} chosen={settings.clipLength ? [settings.clipLength] : []} onPick={length} onAll={() => length(null)} />
      <p className="muted">{t("„Alles“ nimmt, was gerade bereitliegt.")}</p></div>}
    <button type="button" className="secondary-button cap-recent" disabled={!state} onClick={() => setViewing(true)}><Images size={18} aria-hidden="true" />{t("Letzte Aufnahmen ansehen")}</button>
    {viewing && state && <Dialog icon={<FolderOpen size={24} />} title={captureWords.older()[0]} className="cap-view-dialog" onClose={() => setViewing(false)}><CaptureBrowser state={state} scale={1} /></Dialog>}
  </div>;
}
