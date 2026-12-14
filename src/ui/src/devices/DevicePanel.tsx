// The device centre's side panel (decision A5): everything about the chosen device, stored on the PC. The layout part
// (hidden widgets, text size, orientation, automatic views, start page, standby) goes into the profile, the device's own
// part (name, layout used, rights, data areas) into the device list (remote.device.set); see deviceLayoutEdit.ts. With
// a preview size instead of a device it says what the preview shows and offers the pairing.
import { useEffect, useId, useState, type ReactNode } from "react";
import { QrCode, Smartphone, Tablet, Trash2 } from "lucide-react";
import type { RemoteDeviceInfo, RemoteScopeName, RemoteStatus, RemoteTierName } from "../commands";
import { ConfirmDialog } from "../ConfirmDialog";
import { useDeckActions, useProfile } from "../DeckContext";
import { deviceFontScale, maxDeviceLayouts, maxFontScale, minFontScale, resolveDeviceLayout, shownDeviceLayout } from "../deviceLayouts";
import { ChoiceChips, ChoiceList, Stepper, Toggle } from "../dialogs/controls";
import { msg, t } from "../i18n";
import { deviceSizeLabel, type DeviceSize, type DeviceSizeId } from "../preview/deviceSizes";
import { useRadioGroup } from "../radioGroup";
import { defaultStandby } from "../remote/Standby";
import { scopeNames } from "../remote/scopes";
import type { DeviceLayout, Orientation } from "../types";
import { CustomLayoutPart } from "./CustomLayoutPart";
import { devicesUsing, withHidden, type DeviceEdit } from "./deviceLayoutEdit";
import { formLabel } from "./labels";
import { HiddenWidgets } from "./HiddenWidgets";
import { openPairing } from "./openDeviceCenter";
import { connectionLabel, LaunchNote } from "./UsbSection";
import type { DeviceEditor } from "./useDeviceLayoutEditor";

const tierNames: Record<RemoteTierName, string> = { view: msg("Nur ansehen"), control: msg("Bedienen"), launch: msg("Programme starten") };
const tierDetails: Record<RemoteTierName, string> = {
  view: msg("Zeigt das Dashboard und bedient nichts."),
  control: msg("Musik, Lautstärke und Smart Home lassen sich auch vom Gerät aus bedienen."),
  launch: msg("Startet nur gespeicherte Kacheln, die der PC ohne Rückfrage startet; nicht bei gesperrtem PC. Am PC erscheint eine Mitteilung."),
};
const scopeLabels: Record<RemoteScopeName, string> = {
  system: msg("System"), media: msg("Medien"), weather: msg("Wetter"), games: msg("Spiele"), homeAssistant: msg("Smart Home"),
  agents: msg("KI-Agenten"), calendar: msg("Kalender"), notes: msg("Notizen"), photos: msg("Fotos"), notifications: msg("Mitteilungen"),
  discordVoice: msg("Discord-Sprachkanal"),
};
const saverMinutes = [1, 5, 10, 15, 30, 60];

/** `tour`: a data-tour name for the tour's chapter "Handy & Tablet" (onboarding/tourChapters.ts). */
function Section({ title, tour, children }: { title: string; tour?: string; children: ReactNode }) {
  const id = useId();
  return <section className="device-section" aria-labelledby={id} data-tour={tour}>
    <h3 id={id}>{title}</h3>
    {children}
  </section>;
}

/** The name, saved when the field is left or Enter is pressed (the host keeps at most 40 characters). */
function NameField({ name, onSave }: { name: string; onSave: (name: string) => void }) {
  const [value, setValue] = useState(name);
  useEffect(() => setValue(name), [name]);
  const save = () => {
    const next = value.trim();
    if (!next) { setValue(name); return; }
    if (next !== name) onSave(next);
  };
  return <label className="field">{t("Name")}
    <input type="text" maxLength={40} autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} onBlur={save}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }} />
  </label>;
}

interface LayoutOption { value: string; label: string; detail: string; deletable: boolean }

/** "Layout verwenden": one row per layout of the device's form (and none); a layout no device uses has "Layout löschen"
 * beside it (outside the radio button, so it is its own control). Same look and keys as ChoiceList (dialogs/controls). */
function LayoutChoice({ options, value, onChange, onDelete }: {
  options: readonly LayoutOption[]; value: string; onChange: (value: string) => void; onDelete: (option: LayoutOption) => void;
}) {
  const radios = useRadioGroup(options.map((option) => option.value), value);
  return <div className="field">
    <span className="field-label">{t("Layout verwenden")}</span>
    {/* The arrow keys move between the radios only while one of them has the focus; on a delete button they do nothing. */}
    <div className="device-layout-list" role="radiogroup" aria-label={t("Layout verwenden")}
      onKeyDown={(event) => { if ((event.target as HTMLElement).getAttribute("role") === "radio") radios.onKeyDown(event); }}>
      {options.map((option, index) => <div key={option.value} className="device-layout-row">
        <button role="radio" aria-checked={option.value === value} tabIndex={radios.tabIndex(index)} className={option.value === value ? "active" : ""}
          onClick={() => onChange(option.value)}>
          <span className="choice-dot" aria-hidden="true" />
          <span><strong>{option.label}</strong><small>{option.detail}</small></span>
        </button>
        {option.deletable && <button className="icon-button device-layout-delete" aria-label={t("Layout „{name}“ löschen", { name: option.label })}
          title={t("Layout löschen")} onClick={() => onDelete(option)}><Trash2 size={18} aria-hidden="true" /></button>}
      </div>)}
    </div>
  </div>;
}

/** "Layout": automatic or customised (with "Anpassen", editing in the preview, "Wieder automatisch", "Neu vom PC" and
 * "Layout übernehmen von …", CustomLayoutPart.tsx), shared with other devices ("gilt für 2 Geräte") with the way to an
 * own one, which layout the device uses, and deleting a layout no device uses (asked first, then "Rückgängig"). */
function LayoutPart({ device, devices, layout, edit, editor }: {
  device: RemoteDeviceInfo; devices: readonly RemoteDeviceInfo[]; layout: DeviceLayout | null; edit: DeviceEdit; editor: DeviceEditor;
}) {
  const profile = useProfile();
  const [deleting, setDeleting] = useState<LayoutOption | null>(null);
  const shared = layout ? devicesUsing(devices, layout.id) : 0;
  const usedBy = (id: string) => { const n = devicesUsing(devices, id); return n === 0 ? t("keinem Gerät zugeordnet") : n === 1 ? t("gilt für 1 Gerät") : t("gilt für {n} Geräte", { n }); };
  const others = (profile.deviceLayouts ?? []).filter((l) => l.form === device.form);
  const options: LayoutOption[] = [
    { value: "", label: t("Ohne eigenes Layout"), detail: t("Start-Dashboard mit den Standardwerten"), deletable: false },
    ...others.map((l) => ({ value: l.id, label: l.name, detail: `${l.mode === "custom" ? t("Angepasst") : t("Automatisch")} · ${usedBy(l.id)}`,
      deletable: !edit.inUse(l.id) })),
  ];
  const full = (profile.deviceLayouts?.length ?? 0) >= maxDeviceLayouts;
  const unusedElsewhere: LayoutOption[] = (profile.deviceLayouts ?? []).filter((l) => l.form !== device.form && !edit.inUse(l.id))
    .map((l) => ({ value: l.id, label: l.name, detail: "", deletable: true }));
  return <Section title={t("Layout")} tour="device-layout">
    <p className="device-layout-mode">
      <strong>{layout?.mode === "custom" ? t("Angepasst") : t("Automatisch (wie PC)")}</strong>
      <small>{layout?.mode === "custom" ? t("Eigene Seiten für dieses Layout.") : t("Zeigt das Start-Dashboard des PCs. Neue Widgets erscheinen von selbst.")}</small>
    </p>
    <CustomLayoutPart device={device} layout={layout} edit={edit} editor={editor} />
    {shared >= 2 && <div className="device-shared">
      <span className="device-shared-chip">{t("gilt für {n} Geräte", { n: shared })}</span>
      <button className="secondary-button" onClick={edit.ownCopy}>{t("Eigenes Layout für dieses Gerät")}</button>
    </div>}
    {/* Another layout to choose, or the device's own to give up again ("Ohne eigenes Layout"). */}
    {(layout || others.length > 0) && <LayoutChoice options={options} value={layout?.id ?? ""}
      onChange={(id) => void edit.chooseLayout(id || null)} onDelete={setDeleting} />}
    {/* At the limit of 8: every unused layout can go from here, also those of the other form (a tablet's layouts from a
        phone's panel), so the way out never needs a device of that form. */}
    {full && unusedElsewhere.length > 0 && <div className="field device-layout-unused">
      <span className="field-label">{device.form === "tablet" ? t("Ungenutzte Layouts für Handys") : t("Ungenutzte Layouts für Tablets")}</span>
      <ul className="device-layout-list">
        {unusedElsewhere.map((option) => <li key={option.value} className="device-layout-row">
          <span><strong>{option.label}</strong></span>
          <button className="icon-button device-layout-delete" aria-label={t("Layout „{name}“ löschen", { name: option.label })}
            title={t("Layout löschen")} onClick={() => setDeleting(option)}><Trash2 size={18} aria-hidden="true" /></button>
        </li>)}
      </ul>
    </div>}
    {full && <p className="muted">{t("Höchstens 8 Geräte-Layouts sind möglich. Ein ungenutztes Layout lässt sich hier löschen.")}</p>}
    {deleting && <ConfirmDialog title={t("Layout „{name}“ löschen?", { name: deleting.label })} label={t("Löschen")}
      detail={t("Kein Gerät nutzt dieses Layout. Gleich danach lässt es sich noch zurückholen.")}
      onCancel={() => setDeleting(null)} onConfirm={() => { const id = deleting.value; setDeleting(null); edit.deleteLayout(id); }} />}
  </Section>;
}

/** Render with `key={device.id}`: a started name or an open "entfernen?" belongs to this device only. */
export function DevicePanel({ device, status, take, edit, editor }: {
  device: RemoteDeviceInfo;
  status: RemoteStatus;
  take: (status: RemoteStatus | undefined) => unknown;
  /** The device center's changes for this device (deviceLayoutEdit.ts). */
  edit: DeviceEdit;
  /** Editing its own layout in the preview (useDeviceLayoutEditor.ts). */
  editor: DeviceEditor;
}) {
  const profile = useProfile();
  const { run } = useDeckActions();
  const { layout, setDevice, changeLayout } = edit;
  const [removing, setRemoving] = useState(false);
  // A device without a layout shows the defaults of its form; its first change creates its layout.
  const shown = layout ?? shownDeviceLayout({ ...profile, deviceLayouts: [] }, device.form);
  const pages = resolveDeviceLayout(profile, shown);
  const paused = status.usage === "panel" || !status.enabled;
  const Icon = device.form === "tablet" ? Tablet : Smartphone;
  const state = paused ? t("pausiert") : device.connected ? t("verbunden") : t("getrennt");
  const standby = shown.standby ?? defaultStandby;
  const setStandby = (change: Partial<typeof standby>) => changeLayout((l) => { l.standby = { ...(l.standby ?? defaultStandby), ...change }; });
  const tiers: RemoteTierName[] = ["view", "control", "launch"];
  const minutes = saverMinutes.includes(standby.saverMinutes) ? saverMinutes : [...saverMinutes, standby.saverMinutes].sort((a, b) => a - b);
  return <div className="device-panel">
    <header className="device-panel-head">
      <span className={`device-chip-icon dot${device.connected && !paused ? " connected" : ""}`} aria-hidden="true"><Icon size={22} /></span>
      <div>
        <h2>{device.name}</h2>
        <p>{[formLabel(device.form), state, connectionLabel(device), t(tierNames[device.tier] ?? tierNames.view)].filter(Boolean).join(" · ")}</p>
      </div>
    </header>
    <NameField name={device.name} onSave={(name) => void setDevice({ name })} />

    <LayoutPart device={device} devices={status.devices} layout={layout} edit={edit} editor={editor} />
    {shown.mode === "auto"
      ? <HiddenWidgets pages={profile.layouts.standard} hidden={shown.hidden} scopes={device.scopes}
        onToggle={(id, hide) => changeLayout((l) => { l.hidden = withHidden(l.hidden, id, hide); })} />
      : <p className="muted">{t("Dieses Layout hat eigene Seiten. Ausblenden gilt nur für automatische Layouts.")}</p>}

    <Section title={t("Anzeige")}>
      <Stepper label={t("Textgröße")} value={Math.round(deviceFontScale(shown) * 100)} min={Math.round(minFontScale * 100)} max={Math.round(maxFontScale * 100)} step={10} unit="%"
        onChange={(value) => { if (value !== undefined) changeLayout((l) => { l.fontScale = value / 100; }); }} />
      <ChoiceChips<Orientation> label={t("Ausrichtung")} value={shown.orientation ?? "auto"}
        options={[["auto", t("Automatisch")], ["portrait", t("Hochformat")], ["landscape", t("Querformat")]]}
        onChange={(orientation) => changeLayout((l) => { l.orientation = orientation; })} />
      <Toggle label={t("Automatische Ansichten")} detail={t("Wechselt wie am PC zu Spiel, Medien oder Standby. Aus: immer Start.")}
        checked={shown.autoViews !== false} onChange={(autoViews) => changeLayout((l) => { l.autoViews = autoViews; })} />
      {pages.length > 1 && <ChoiceChips<number> label={t("Startseite")} value={Math.min(shown.startPage ?? 0, pages.length - 1)}
        options={pages.map((page, index) => [index, page.name || t("Seite {v}", { v: index + 1 })] as const)}
        onChange={(startPage) => changeLayout((l) => { l.startPage = startPage; })} />}
    </Section>

    <Section title={t("Standby")}>
      <Toggle label={t("Nacht abdunkeln")} detail={t("Von 22 bis 7 Uhr dunkler.")} checked={standby.dimNight} onChange={(dimNight) => setStandby({ dimNight })} />
      <ChoiceChips<"off" | "clock" | "black"> label={t("Bildschirmschoner")} value={standby.saver}
        options={[["off", t("Aus")], ["clock", t("Uhr")], ["black", t("Schwarz")]]} onChange={(saver) => setStandby({ saver })} />
      {standby.saver !== "off" && <ChoiceChips<number> label={t("Bildschirmschoner nach")} value={standby.saverMinutes}
        options={minutes.map((n) => [n, t("{n} min", { n })] as const)} onChange={(value) => setStandby({ saverMinutes: value })} />}
      <Toggle label={t("Pixelverschiebung")} detail={t("Verschiebt den Inhalt jede Minute um wenige Pixel, gegen Einbrennen.")}
        checked={standby.shift} onChange={(shift) => setStandby({ shift })} />
    </Section>

    <Section title={t("Rechte")} tour="device-rights">
      {/* Rights change only on a deliberate choice: arrows move without choosing and never go round. */}
      <ChoiceList<RemoteTierName> label={t("Was das Gerät darf")} value={device.tier} careful
        options={tiers.map((tier) => ({ value: tier, label: tier === "launch" ? t("Programme starten (nur per USB)") : t(tierNames[tier]), detail: t(tierDetails[tier]) }))}
        onChange={(tier) => { if (tier !== device.tier) void setDevice({ tier }); }} />
      <LaunchNote device={device} />
      {device.tier !== "view" && <Toggle label={t("Home-Assistant-Skripte")} detail={t("Erlaubt Skripte und Szenen aus den Smart-Home-Kacheln.")}
        checked={device.haScripts} onChange={(haScripts) => void setDevice({ haScripts })} />}
    </Section>

    <Section title={t("Datenbereiche")}>
      <p className="muted">{t("Was ausgeschaltet ist, verlässt den PC nicht. Das Gerät zeigt dort eine ruhige Fläche.")}</p>
      {scopeNames.map((scope) => <Toggle key={scope} label={t(scopeLabels[scope])} checked={device.scopes.includes(scope)}
        onChange={(on) => void setDevice({ scopes: scopeNames.filter((s) => s === scope ? on : device.scopes.includes(s)) })} />)}
    </Section>

    <button className="secondary-button device-remove" onClick={() => setRemoving(true)}><Trash2 size={18} aria-hidden="true" />{t("Gerät entfernen")}</button>
    {removing && <ConfirmDialog title={t("„{name}“ entfernen?", { name: device.name })} label={t("Entfernen")}
      detail={t("Das Gerät wird sofort getrennt. Zum erneuten Verbinden muss es neu gekoppelt werden; Geräte-Layouts im Profil bleiben erhalten.")}
      onCancel={() => setRemoving(false)} onConfirm={() => { setRemoving(false); void run("remote.device.remove", { id: device.id }).then(take); }} />}
  </div>;
}

/** The side panel while the preview shows a typical device without one being paired. */
export function PreviewOnlyPanel({ sizeId, size, layoutId, onLayout }: {
  sizeId: DeviceSizeId; size: DeviceSize; layoutId: string | null; onLayout: (layoutId: string | null) => void;
}) {
  const profile = useProfile();
  const layouts = (profile.deviceLayouts ?? []).filter((l) => l.form === size.form);
  return <div className="device-panel">
    <header className="device-panel-head">
      <span className="device-chip-icon" aria-hidden="true">{size.form === "tablet" ? <Tablet size={22} /> : <Smartphone size={22} />}</span>
      <div>
        <h2>{t("Vorschau ohne Gerät")}</h2>
        <p>{`${deviceSizeLabel(sizeId)} · ${size.width} × ${size.height}`}</p>
      </div>
    </header>
    <p className="muted">{t("So sieht dein Dashboard auf einem typischen Gerät dieser Größe aus. Einstellungen gibt es für jedes gekoppelte Gerät.")}</p>
    {layouts.length > 0 && <ChoiceChips<string> label={t("Layout")} value={layoutId ?? ""}
      options={[["", t("Automatisch (wie PC)")], ...layouts.map((l) => [l.id, l.name] as const)]} onChange={(id) => onLayout(id || null)} />}
    <button className="primary-button" onClick={openPairing}><QrCode size={18} aria-hidden="true" />{t("Gerät koppeln")}</button>
  </div>;
}
