// The device centre on the PC (decisions A5, E20): the device bar, the live preview of the chosen device in its real
// size (preview/PreviewFrame.tsx: the real phone page, fed by the panel; its widgets ask the host for their data with
// the lease holder "preview") and the settings of that device beside it. With the usage "devices" it is the PC window's
// main view, otherwise the content of a large dialog (lazy.tsx: LazyDeviceCenterDialog). Everything is stored on the PC:
// the layout in the profile, the device's own values in the device list (deviceLayoutEdit.ts); a connected device takes
// the change from the host within its next update. A device's own layout is edited right in the preview
// (useDeviceLayoutEditor.ts, DeviceEditTools.tsx, CustomLayoutPart.tsx). Only one device centre is shown at a time (one
// preview, one lease holder). Loaded when first needed (lazy.tsx).
import "../locales/en-remote-pc";
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { EyeOff, Maximize2, Radar, RotateCw, X } from "lucide-react";
import type { RemoteDeviceInfo } from "../commands";
import { useDeckActions, useProfile } from "../DeckContext";
import { allWidgets } from "../deviceLayouts";
import { t } from "../i18n";
import type { Raster } from "../layoutEdit";
import { resolveOrientation } from "../portrait";
import { deviceSizeLabel, deviceSizes, fromDevice, oriented, type DeviceSize, type DeviceSizeId, type PreviewOrientation } from "../preview/deviceSizes";
import { PreviewFrame } from "../preview/PreviewFrame";
import { defaultPreviewScopes } from "../preview/previewHost";
import { useRadioGroup } from "../radioGroup";
import { layoutOrientation } from "../remote/orientation";
import { CenterHints } from "./CenterHints";
import { DeviceBar, type CenterChoice } from "./DeviceBar";
import { DeviceEditTools } from "./DeviceEditTools";
import { editDeviceLayout } from "./CustomLayoutPart";
import { useDeviceEdit, withHidden } from "./deviceLayoutEdit";
import type { EditRequest } from "./useDeviceCenter";
import { DevicePanel, PreviewOnlyPanel } from "./DevicePanel";
import { useDeviceLayoutEditor } from "./useDeviceLayoutEditor";
import { widgetName } from "./HiddenWidgets";
import { widgetAtPoint } from "./previewPick";
import { useRemoteStatus } from "./useRemoteStatus";
import "./devices.css";

/** "wie Gerät" (the size the device reported) or one of the typical sizes. */
type SizeChoice = "device" | DeviceSizeId;
interface View { key: string; orientation: PreviewOrientation; size: SizeChoice }

const typicalSize = (form: "phone" | "tablet"): DeviceSizeId => (form === "tablet" ? "ipad" : "iphone");
const keyOf = (choice: CenterChoice) => `${choice.kind}:${choice.id}`;

/** How the preview starts for a choice: in the layout's fixed orientation (else portrait), a device in its reported
 * size when it sent one. */
function startView(choice: CenterChoice, device: RemoteDeviceInfo | undefined, fixed: string | undefined): View {
  const size: SizeChoice = choice.kind === "size" ? choice.id : fromDevice(device?.viewport) ? "device" : typicalSize(device?.form ?? "phone");
  return { key: keyOf(choice), orientation: fixed === "landscape" ? "landscape" : "portrait", size };
}

/** The first connected device, else the first device, else the typical phone. */
function firstChoice(devices: readonly RemoteDeviceInfo[]): CenterChoice {
  const device = devices.find((d) => d.connected) ?? devices[0];
  return device ? { kind: "device", id: device.id } : { kind: "size", id: "iphone" };
}

/** A tap on a widget of the preview: its name and "Auf diesem Gerät ausblenden", where the tap was. */
function PickMenu({ name, at, onHide, onClose }: { name: string; at: { x: number; y: number }; onHide: () => void; onClose: () => void }) {
  const hide = useRef<HTMLButtonElement>(null);
  useEffect(() => { hide.current?.focus(); }, [name]);
  return <div className="device-pick-menu" role="group" aria-label={name} style={{ left: at.x, top: at.y }}
    onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
    <strong>{name}</strong>
    <button ref={hide} className="secondary-button" onClick={onHide}><EyeOff size={18} aria-hidden="true" />{t("Auf diesem Gerät ausblenden")}</button>
    <button className="icon-button" aria-label={t("Schließen")} onClick={onClose}><X size={18} /></button>
  </div>;
}

/** "Größe": the size the device reported ("wie Gerät") or a typical one. */
function SizeChooser({ value, reported, onChange }: { value: SizeChoice; reported: DeviceSize | null; onChange: (size: SizeChoice) => void }) {
  const [open, setOpen] = useState(false);
  const options: SizeChoice[] = [...(reported ? ["device" as const] : []), ...(Object.keys(deviceSizes) as DeviceSizeId[])];
  const radios = useRadioGroup(options, value);
  const name = (size: SizeChoice) => size === "device" ? t("wie Gerät") : deviceSizeLabel(size);
  const listId = useId();
  // The list goes (a size chosen, Escape): the focus goes back to the button that opened it.
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); opener.current?.focus({ preventScroll: true }); };
  return <div className="device-size-chooser">
    <button ref={opener} className="secondary-button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
      <Maximize2 size={18} aria-hidden="true" />{t("Größe: {size}", { size: name(value) })}</button>
    {open && <div id={listId} className="device-size-list" role="radiogroup" aria-label={t("Größe")} onKeyDown={(event) => {
      if (event.key === "Escape") { event.stopPropagation(); close(); return; }
      radios.onKeyDown(event);
    }}>
      {options.map((size, index) => {
        const shown = size === "device" ? reported! : deviceSizes[size];
        return <button key={size} role="radio" aria-checked={size === value} tabIndex={radios.tabIndex(index)} className={size === value ? "active" : ""}
          aria-label={`${name(size)}, ${shown.width} × ${shown.height}`}
          onClick={() => { onChange(size); close(); }}>{name(size)}<small>{`${shown.width} × ${shown.height}`}</small></button>;
      })}
    </div>}
  </div>;
}

export function DeviceCenter({ prefer = null, openCount = 0, edit: editRequest = null, onEditStarted }: {
  /** A device to choose (after pairing): taken once it is in the device list. */
  prefer?: string | null;
  /** Changes with every "Geräte & Layouts öffnen": the centre takes the focus. */
  openCount?: number;
  /** "Layout anpassen": start editing this device's layout in the preview as soon as the centre shows it; `onEditStarted`
   * reports that the request is taken (also when the device is gone), so a later opening does not repeat it. */
  edit?: EditRequest | null;
  onEditStarted?: () => void;
}) {
  const remote = useRemoteStatus();
  const profile = useProfile();
  const { run, toast } = useDeckActions();
  const status = remote.status;
  const devices = status?.devices ?? null;
  // The choice, and whether the centre made it itself (no click): a typical size it fell back to without devices gives
  // way to the first device that appears (the first pairing), a size someone picked stays.
  const [chosen, setChosen] = useState<CenterChoice | null>(null);
  const [byCentre, setByCentre] = useState(false);
  const choose = (next: CenterChoice) => { setChosen(next); setByCentre(false); };
  const [wanted, setWanted] = useState<string | null>(prefer);
  const root = useRef<HTMLElement>(null);
  useEffect(() => { setWanted(prefer); if (openCount) root.current?.focus(); }, [prefer, openCount]);
  // A device asked for (after pairing) wins as soon as it is in the list, also on the centre's first render (the dialog
  // of "Beides" mounts with it): until then the centre's own choice stands in.
  const wantedListed = !!wanted && !!devices?.some((d) => d.id === wanted);
  const valid = !!chosen && (chosen.kind === "size" || !!devices?.some((d) => d.id === chosen.id));
  const choice: CenterChoice = wantedListed ? { kind: "device", id: wanted! } : valid ? chosen! : firstChoice(devices ?? []);
  // The first choice is kept once the devices are known: a device that connects or locks later never moves the preview
  // and the settings away. A chosen device that was removed gives way to the first one, which is then kept as well.
  const sizeFromEmpty = byCentre && chosen?.kind === "size" && !!devices?.length;
  // One effect for both: the wanted device first, so the centre's fallback never overwrites it in the same pass.
  useEffect(() => {
    if (!devices) return;
    if (wanted && devices.some((d) => d.id === wanted)) { setChosen({ kind: "device", id: wanted }); setByCentre(false); setWanted(null); return; }
    if (!valid || sizeFromEmpty) { setChosen(firstChoice(devices)); setByCentre(true); }
  }, [wanted, devices, valid, sizeFromEmpty]);
  const device = choice.kind === "device" ? devices?.find((d) => d.id === choice.id) : undefined;
  // One set of changes for the whole centre: it knows the assignments still on their way to the host.
  const edit = useDeviceEdit(device ?? null, devices ?? [], remote.take);
  const layout = edit.layout;

  const [view, setView] = useState<View | null>(null);
  const current = view?.key === keyOf(choice) ? view : startView(choice, device, layout?.orientation);
  // A fixed orientation just chosen ("Ausrichtung") turns the preview to it; turned the other way ("Drehen") it shows
  // the device's hint to turn it (remote/RotateHint.tsx).
  const fixed = layout?.orientation;
  useEffect(() => { if (fixed === "landscape" || fixed === "portrait") setView((v) => v && { ...v, orientation: fixed }); }, [fixed]);
  const [previewLayout, setPreviewLayout] = useState<string | null>(null);
  const reported = fromDevice(device?.viewport);
  const size: DeviceSize = current.size === "device" ? reported ?? deviceSizes[typicalSize(device?.form ?? "phone")] : deviceSizes[current.size];
  const sizeForm = choice.kind === "size" ? deviceSizes[choice.id].form : null;
  const previewLayoutId = device ? layout?.id ?? null
    : profile.deviceLayouts?.some((l) => l.id === previewLayout && l.form === sizeForm) ? previewLayout : null;
  const shown = oriented(size, current.orientation);
  // Editing the device's own layout in the preview, in the raster of the device size shown (as the page in the frame
  // computes it), never the window's. Another device ends the session (useDeviceLayoutEditor.ts).
  const raster: Raster = { portrait: resolveOrientation(layoutOrientation(layout), shown.width, shown.height) === "portrait",
    columns: layout?.columns ?? profile.settings.columns };
  const editor = useDeviceLayoutEditor(keyOf(choice), device ? layout : null, raster);
  // "Layout anpassen" in the settings: once the asked-for device is the chosen one, its own layout is edited right away,
  // an automatic one is copied first (customLayout). Taken once per request; a request for a device that is not in the
  // loaded list ends without editing anything.
  const handled = useRef(0);
  useEffect(() => {
    if (!editRequest || editRequest.seq === handled.current) return;
    // The device list is loaded and the device is not in it (removed meanwhile): the request ends, nothing is edited.
    if (devices && !devices.some((d) => d.id === editRequest.deviceId)) { handled.current = editRequest.seq; onEditStarted?.(); return; }
    if (!device || device.id !== editRequest.deviceId) return;
    handled.current = editRequest.seq;
    editDeviceLayout(profile, device, layout, edit, editor);
    onEditStarted?.();
  });

  // Tapping a widget in the preview: only for a device with an automatic layout (hiding is per device).
  const stage = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<{ id: string; x: number; y: number } | null>(null);
  const pickable = !!device && layout?.mode !== "custom";
  useEffect(() => setPicked(null), [choice.kind, choice.id]);
  const onPick = (event: MouseEvent<HTMLDivElement>) => {
    const id = widgetAtPoint(stage.current?.querySelector("iframe") ?? null, event.clientX, event.clientY);
    const box = stage.current?.getBoundingClientRect();
    // The menu opens under the tap, kept inside the stage (it is about 260 × 110 px, centred on the tap).
    const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, Math.max(low, high)));
    setPicked(id && box ? { id, x: clamp(event.clientX - box.left, 130, box.width - 130), y: clamp(event.clientY - box.top, 0, box.height - 120) } : null);
  };
  const pickedWidget = picked ? allWidgets(profile).find((w) => w.id === picked.id) : undefined;
  const hide = (id: string) => {
    const widget = allWidgets(profile).find((w) => w.id === id);
    setPicked(null);
    if (!device || !widget) return;
    const changed = edit.changeLayout((l) => { l.hidden = withHidden(l.hidden, id, true); });
    if (!changed) return;
    // "Rückgängig" changes exactly the layout the widget was hidden in (also one created for it just now).
    toast(t("„{widget}“ ist auf „{device}“ ausgeblendet.", { widget: widgetName(widget), device: device.name }),
      { label: t("Rückgängig"), run: () => edit.editLayout(changed, (l) => { l.hidden = withHidden(l.hidden, id, false); }) });
  };

  const note = status ? undefined : remote.failed
    ? <div className="device-bar-note" role="note"><span>{t("Der Stand von Handy & Tablet ließ sich nicht lesen.")}</span>
      <button className="secondary-button" onClick={() => void remote.read()}>{t("Erneut lesen")}</button></div>
    : <p className="device-bar-note">{t("Der Stand von Handy & Tablet wird gelesen …")}</p>;
  const paused = !!status && (status.usage === "panel" || !status.enabled);
  const identifyWhy = useId();
  // While a layout is edited the preview takes the room (lane FX6): the device bar folds away behind "Geräte" in the
  // tools (folded at the start of every session); the hints about the connection stay in sight. Another device chosen
  // from the opened bar ends the session as before.
  const [barOpen, setBarOpen] = useState(false);
  // Folded again as soon as a session ends, so the next one never starts with the bar open for a frame.
  useEffect(() => { if (!editor.editing) setBarOpen(false); }, [editor.editing]);
  const barId = useId();
  const hints = status && <CenterHints status={status} />;
  return <section ref={root} className={`device-center${editor.editing ? " editing" : ""}`} aria-label={t("Geräte & Layouts")} tabIndex={-1}>
    {!editor.editing || barOpen
      ? <DeviceBar id={barId} devices={devices} profile={profile} choice={choice} onChoose={choose} paused={paused} note={note} hint={hints} />
      : hints}
    <div className="device-center-body">
      {/* data-orientation: an upright preview has its tools beside it while editing, a turned one below (devices.css). */}
      <div className={`device-preview${editor.editing ? " editing" : ""}`} data-orientation={current.orientation}>
        {editor.editing && <DeviceEditTools editor={editor} devices={{ open: barOpen, controls: barId, onToggle: () => setBarOpen((open) => !open) }} />}
        {/* data-tour: the tour's chapter "Handy & Tablet" (onboarding/tourChapters.ts) highlights the preview (its card
            then goes beside it, not over the tools below) and the side. */}
        <div ref={stage} className="device-preview-stage" data-tour="device-preview">
          <PreviewFrame layoutId={previewLayoutId} size={size} orientation={current.orientation} scopes={device?.scopes ?? defaultPreviewScopes}
            rights={device ? { name: device.name, tier: device.tier, haScripts: device.haScripts, pcActions: device.pcActions, pcControl: device.pcControl === true,
              discordControl: device.discordControl === true, agentApprovals: device.agentApprovals === true } : undefined}
            editable={editor.editing} editPage={editor.pageRequest} onEdit={editor.onFrame} />
          {pickable && <div className="device-preview-pick" aria-hidden="true" title={t("Widget antippen, um es auf diesem Gerät auszublenden")} onClick={onPick} />}
          {picked && pickedWidget && <PickMenu name={widgetName(pickedWidget)} at={picked} onHide={() => hide(picked.id)} onClose={() => setPicked(null)} />}
        </div>
        <div className="device-preview-tools" role="toolbar" aria-label={t("Vorschau")}>
          <button className="secondary-button" onClick={() => setView({ ...current, orientation: current.orientation === "portrait" ? "landscape" : "portrait" })}>
            <RotateCw size={18} aria-hidden="true" />{t("Drehen")}</button>
          <SizeChooser value={current.size === "device" && !reported ? typicalSize(device?.form ?? "phone") : current.size} reported={reported}
            onChange={(next) => setView({ ...current, size: next })} />
          {device && <button className="secondary-button" disabled={!device.connected || paused}
            title={device.connected && !paused ? undefined : t("Nur wenn das Gerät verbunden ist.")}
            aria-describedby={device.connected && !paused ? undefined : identifyWhy}
            onClick={() => void run("remote.device.identify", { id: device.id }).then((done) => {
              if (done) toast(t("„{name}“ zeigt jetzt 5 Sekunden lang seinen Namen.", { name: device.name }));
            })}>
            <Radar size={18} aria-hidden="true" />{t("Identifizieren")}</button>}
          {/* Why it is off, for screen readers too (a title alone is read by few). */}
          {device && !(device.connected && !paused) && <span id={identifyWhy} className="sr-only">{t("Nur wenn das Gerät verbunden ist.")}</span>}
          <span className="device-preview-size" aria-hidden="true">{`${shown.width} × ${shown.height}`}</span>
        </div>
      </div>
      <div className="device-center-side" data-tour="device-settings">
        {device && status
          ? <DevicePanel key={device.id} device={device} status={status} take={remote.take} edit={edit} editor={editor} />
          : choice.kind === "size" && <PreviewOnlyPanel sizeId={choice.id} size={deviceSizes[choice.id]} layoutId={previewLayoutId} onLayout={setPreviewLayout} />}
      </div>
    </div>
  </section>;
}
