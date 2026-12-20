// The device centre's side panel (decision A5): everything about the chosen device, stored on the PC. The layout part
// (hidden widgets, text size, orientation, „Bedienung“, automatic views, start page, standby) goes into the profile, the device's own
// part (name, layout used, rights, data areas) into the device list (remote.device.set); see deviceLayoutEdit.ts. With
// a preview size instead of a device it says what the preview shows and offers the pairing. "Rechte" ("Was darf dieses
// Gerät?" as one list of switches, RightsPart.tsx) and "Datenbereiche" are sections of their own that a jump bar at the
// top reaches directly: a phone names them as the way to a refused widget ("Geräte & Layouts → <Gerät> → Rechte",
// R43). After the update that lifted every paired device once (F2), a card says so until it is closed.
import "../locales/en-remote-pc";
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { QrCode, Smartphone, Tablet, Trash2 } from "lucide-react";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import { ConfirmDialog } from "../ConfirmDialog";
import { useDeckActions, useProfile } from "../DeckContext";
import { deviceFontScale, maxDeviceLayouts, maxFontScale, minFontScale, resolveDeviceLayout, shownDeviceLayout } from "../deviceLayouts";
import { ChoiceChips, Stepper, Toggle } from "../dialogs/controls";
import { t } from "../i18n";
import { deviceSizeLabel, type DeviceSize, type DeviceSizeId } from "../preview/deviceSizes";
import { useRadioGroup } from "../radioGroup";
import { defaultStandby } from "../remote/Standby";
import type { DeviceLayout, Orientation } from "../types";
import { ControlModeChoice } from "./ControlModeChoice";
import { IslandChoice } from "./IslandChoice";
import { CustomLayoutPart } from "./CustomLayoutPart";
import { devicesUsing, withHidden, type DeviceEdit } from "./deviceLayoutEdit";
import { formLabel } from "./labels";
import { HiddenWidgets } from "./HiddenWidgets";
import { openPairing } from "./openDeviceCenter";
import { rightOn, RightsList, rightsSummary, ScopesList } from "./RightsPart";
import { SaverOptions } from "./SaverOptions";
import { connectionLabel } from "./UsbSection";
import type { DeviceEditor } from "./useDeviceLayoutEditor";

const saverMinutes = [1, 5, 10, 15, 30, 60];

/** `tour`: a data-tour name for the tour's chapter "Handy & Tablet" (onboarding/tourChapters.ts) and the what's-new tour
 * (onboarding/newsTour.ts); `anchor`: the heading the jump bar goes to. */
function Section({ title, tour, children, anchor }: { title: string; tour?: string; children: ReactNode; anchor?: RefObject<HTMLHeadingElement | null> }) {
  const id = useId();
  return <section className="device-section" aria-labelledby={id} data-tour={tour}>
    <h3 id={id} ref={anchor} tabIndex={anchor ? -1 : undefined}>{title}</h3>
    {children}
  </section>;
}

/** Scrolls to a section and moves the focus to its heading. */
const go = (target: RefObject<HTMLHeadingElement | null>) => {
  target.current?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  target.current?.focus({ preventScroll: true });
};

/** The sections of the panel, one tap away: the way a phone names ("→ Rechte", "→ Datenbereiche") is found at once. */
function JumpBar({ targets }: { targets: readonly [string, RefObject<HTMLHeadingElement | null>][] }) {
  return <nav className="device-jump" aria-label={t("Abschnitte")}>
    {targets.map(([label, target]) => <button key={label} className="device-size" onClick={() => go(target)}>{label}</button>)}
  </nav>;
}

/** The one-time raise of the update (F2): every paired device may now do everything. Shown until it is closed
 * (remote.defaults noticeSeen: the host keeps that), with the way to this device's rights. */
function RaisedNotice({ count, onRights }: { count: number; onRights: () => void }) {
  const { run } = useDeckActions();
  const [closed, setClosed] = useState(false);
  if (closed) return null;
  return <div className="info-box remote-hint device-raised" role="note">
    <strong>{t("Handys und Tablets dürfen jetzt alles")}</strong>
    <p>{count === 1 ? t("Mit diesem Update darf 1 gekoppeltes Gerät alles.") : t("Mit diesem Update dürfen {n} gekoppelte Geräte alles.", { n: count })}{" "}
      {t("Einschränken: unter „Rechte“ des Geräts. Standard für neue Geräte: Einstellungen → Handy & Tablet.")}</p>
    <div className="help-actions">
      <button className="secondary-button" onClick={onRights}>{t("Zu den Rechten")}</button>
      <button className="text-button" onClick={() => { setClosed(true); void run("remote.defaults", { noticeSeen: true }); }}>{t("Schließen")}</button>
    </div>
  </div>;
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
function LayoutPart({ device, devices, layout, edit, editor, anchor }: {
  device: RemoteDeviceInfo; devices: readonly RemoteDeviceInfo[]; layout: DeviceLayout | null; edit: DeviceEdit; editor: DeviceEditor;
  anchor?: RefObject<HTMLHeadingElement | null>;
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
  return <Section title={t("Layout")} tour="device-layout" anchor={anchor}>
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
  const setStandby = (change: Partial<typeof standby>) => changeLayout((l) => {
    const next = { ...(l.standby ?? defaultStandby), ...change };
    // The saver's design and lines (0.34) are written only when chosen: "Nur Uhrzeit" and lines off leave no field.
    for (const key of ["clockDesign", "infoDate", "infoWeather", "infoCalendar"] as const) if (next[key] === undefined || next[key] === false) delete next[key];
    l.standby = next;
  });
  const minutes = saverMinutes.includes(standby.saverMinutes) ? saverMinutes : [...saverMinutes, standby.saverMinutes].sort((a, b) => a - b);
  const grants = { launch: rightOn(device, "launch"), pcActions: rightOn(device, "pcActions"), pcControl: rightOn(device, "pcControl"),
    discordControl: rightOn(device, "discordControl"), agentApprovals: rightOn(device, "agentApprovals") };
  const anchors = { layout: useRef<HTMLHeadingElement>(null), display: useRef<HTMLHeadingElement>(null), standby: useRef<HTMLHeadingElement>(null),
    rights: useRef<HTMLHeadingElement>(null), scopes: useRef<HTMLHeadingElement>(null) };
  return <div className="device-panel">
    <header className="device-panel-head">
      <span className={`device-chip-icon dot${device.connected && !paused ? " connected" : ""}`} aria-hidden="true"><Icon size={22} /></span>
      <div>
        <h2>{device.name}</h2>
        <p>{[formLabel(device.form), state, connectionLabel(device), rightsSummary(device)].filter(Boolean).join(" · ")}</p>
      </div>
    </header>
    {!!status.grantsRaised && <RaisedNotice count={status.grantsRaised} onRights={() => go(anchors.rights)} />}
    <JumpBar targets={[[t("Rechte"), anchors.rights], [t("Datenbereiche"), anchors.scopes], [t("Layout"), anchors.layout],
      [t("Anzeige"), anchors.display], [t("Standby"), anchors.standby]]} />
    <NameField name={device.name} onSave={(name) => void setDevice({ name })} />

    <LayoutPart device={device} devices={status.devices} layout={layout} edit={edit} editor={editor} anchor={anchors.layout} />
    {shown.mode === "auto"
      ? <HiddenWidgets pages={profile.layouts.standard} hidden={shown.hidden} scopes={device.scopes} grants={grants}
        onToggle={(id, hide) => changeLayout((l) => { l.hidden = withHidden(l.hidden, id, hide); })} />
      : <p className="muted">{t("Dieses Layout hat eigene Seiten. Ausblenden gilt nur für automatische Layouts.")}</p>}

    <Section title={t("Anzeige")} anchor={anchors.display}>
      <Stepper label={t("Textgröße")} value={Math.round(deviceFontScale(shown) * 100)} min={Math.round(minFontScale * 100)} max={Math.round(maxFontScale * 100)} step={10} unit="%"
        onChange={(value) => { if (value !== undefined) changeLayout((l) => { l.fontScale = value / 100; }); }} />
      <ChoiceChips<Orientation> label={t("Ausrichtung")} value={shown.orientation ?? "auto"}
        options={[["auto", t("Automatisch")], ["portrait", t("Hochformat")], ["landscape", t("Querformat")]]}
        onChange={(orientation) => changeLayout((l) => { l.orientation = orientation; })} />
      {/* data-tour: the what's-new tour 0.31 (onboarding/newsTour.ts) points at just these two choices, not the whole
          section (taller than the side panel, its heading would scroll out of sight). */}
      <div className="device-controls" data-tour="device-controls">
        <ControlModeChoice layout={shown} onChange={(mode) => changeLayout((l) => { l.controlMode = mode; })} />
        <IslandChoice layout={shown} audioIsland={profile.settings.audioIsland} onChange={(island) => changeLayout((l) => { l.island = island; })} />
      </div>
      <Toggle label={t("Automatische Ansichten")} detail={t("Wechselt wie am PC zu Spiel, Medien oder Standby. Aus: immer Start.")}
        checked={shown.autoViews !== false} onChange={(autoViews) => changeLayout((l) => { l.autoViews = autoViews; })} />
      {pages.length > 1 && <ChoiceChips<number> label={t("Startseite")} value={Math.min(shown.startPage ?? 0, pages.length - 1)}
        options={pages.map((page, index) => [index, page.name || t("Seite {v}", { v: index + 1 })] as const)}
        onChange={(startPage) => changeLayout((l) => { l.startPage = startPage; })} />}
    </Section>

    <Section title={t("Standby")} anchor={anchors.standby}>
      <Toggle label={t("Nacht abdunkeln")} detail={t("Von 22 bis 7 Uhr dunkler.")} checked={standby.dimNight} onChange={(dimNight) => setStandby({ dimNight })} />
      <ChoiceChips<"off" | "clock" | "black"> label={t("Bildschirmschoner")} value={standby.saver}
        options={[["off", t("Aus")], ["clock", t("Uhr")], ["black", t("Schwarz")]]} onChange={(saver) => setStandby({ saver })} />
      {standby.saver !== "off" && <ChoiceChips<number> label={t("Bildschirmschoner nach")} value={standby.saverMinutes}
        options={minutes.map((n) => [n, t("{n} min", { n })] as const)} onChange={(value) => setStandby({ saverMinutes: value })} />}
      {standby.saver === "clock" && <SaverOptions standby={standby} scopes={device.scopes} onChange={setStandby}
        screen={device.viewport ?? (device.form === "tablet" ? { w: 820, h: 1180 } : { w: 390, h: 844 })} />}
      <Toggle label={t("Pixelverschiebung")} detail={t("Verschiebt den Inhalt jede Minute um wenige Pixel, gegen Einbrennen.")}
        checked={standby.shift} onChange={(shift) => setStandby({ shift })} />
    </Section>

    <Section title={t("Rechte")} tour="device-rights" anchor={anchors.rights}>
      {/* Every switch is always there, so the way a phone names ("Rechte → PC-Aktionen") leads here (R43); a right of its
          own brings "Bedienen" with it, so none is greyed out. The Wi-Fi note comes with every right that acts on the PC. */}
      <RightsList rights={device} title={t("Was darf dieses Gerät?")} onChange={(change) => void setDevice(change)} />
    </Section>

    <Section title={t("Datenbereiche")} anchor={anchors.scopes}>
      <p className="muted">{t("Was ausgeschaltet ist, verlässt den PC nicht. Das Gerät zeigt dort eine ruhige Fläche.")}</p>
      <ScopesList scopes={device.scopes} onChange={(scopes) => void setDevice({ scopes })} />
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
