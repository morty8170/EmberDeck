// Drives, wireless batteries and Windows power plans. The host reads them only while one of these widgets is shown
// (useDemand); every value comes from Windows or the device itself, a missing one is shown as missing.
import { useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties } from "react";
import {
  BatteryCharging, BatteryFull, BatteryLow, BatteryMedium, Battery, Bluetooth, Gamepad2, Gauge, HardDrive, Headphones, Keyboard, Laptop, Leaf,
  LoaderCircle, Mouse, Rocket, Scale, Settings2, Smartphone, Speaker, Thermometer, Zap, HeartPulse, CircleHelp,
} from "lucide-react";
import { useDeckActions, useSnapshot, useSnapshotOf } from "./DeckContext";
import { Dialog } from "./dialogs";
import { DeckTile } from "./widgets";
import type { Widget } from "./types";
import { batteryBand, bytes, usedPercent, type BatteryDevice, type Drive, type PowerPlan, type StorageDetail } from "./featureConfig";
import { nameWidth } from "./evenRow";
import { cardTextScale, useCardSize, useDemand, useElementSize } from "./featureHooks";
import { language, percentSign, t } from "./i18n";
import { num, percent } from "./numberFormat";
import { hostRole } from "./transport";
import { useWidgetArgs } from "./widgetContext";
import { useControlStyle } from "./widgets/direct/controlStyle";
import { powerPlanNormalSize } from "./widgets/pcDirect";
import { inCard, lazyPart } from "./lazyPart";

/** The power plans' card on a phone or tablet (loaded only there). */
const PlanCard = lazyPart(() => import("./widgets/PowerPlanDevice").then((m) => m.PlanCard), inCard);
/** The PC's (loaded with the first one). */
const PanelPlans = lazyPart(() => import("./widgets/PowerPlanPanel").then((m) => m.PanelPlans));
import { Nothing } from "./widgets/Nothing";
import { BatteriesDirect, infoNormalSize, StorageDirect } from "./widgets/readOnlyDirectParts";

/* ===================================== Drives ===================================== */
export const mediaLabel = (media: string) => ({ nvme: "NVMe", ssd: "SSD", hdd: "HDD", usb: "USB", network: t("Netzwerk") } as Record<string, string>)[media] ?? t("Laufwerk");
export const rate = (value: number | null | undefined) => value == null ? "—" : value >= 1e9 ? `${num(value / 1e9, 1)} GB/s` : value >= 1e6 ? `${num(value / 1e6, value >= 1e8 ? 0 : 1)} MB/s` : `${Math.round(value / 1e3)} KB/s`;
export const healthLabel = (health?: string | null) => health === "healthy" ? t("Gesund") : health === "warning" ? t("Warnung") : health === "unhealthy" ? t("Fehlerhaft") : null;
export const defaultStorageDetails: StorageDetail[] = ["type", "speed", "temp"];
const driveName = (drive: Drive) => drive.label || drive.model || mediaLabel(drive.media);
const driveHeat = (drive: Drive, details: readonly StorageDetail[]) => details.includes("temp") && drive.temperature != null ? `${Math.round(drive.temperature)} °C` : "";
/** Why these drives show no temperature, where the host knows the reason. */
export function temperatureHint(drives: readonly Drive[]): string {
  const issues = drives.map((d) => d.temperature == null && d.temperatureIssue);
  return issues.includes("windows10") ? t("Windows 10 gibt die Temperatur von SATA-Laufwerken nur mit Administratorrechten heraus.")
    : issues.includes("asleep") ? t("Ruhende Laufwerke weckt EmberDeck für die Temperatur nicht auf.")
    : issues.includes("silent") ? t("Windows meldet hier keine Temperatur.") : "";
}

/** `heat`: the temperature closes the first line; its place there stays empty for a drive without one. */
function DriveRow({ drive, warn, details, line = false, heat }: { drive: Drive; warn: number; details: StorageDetail[]; line?: boolean; heat: boolean }) {
  const used = usedPercent(drive);
  const lang = language();
  const level = used >= warn ? "critical" : used >= warn - 10 ? "high" : "";
  const name = driveName(drive);
  // What the line under the bar says, the most useful first: lines that do not fit are left out whole (.drive-meta in
  // design/widgetFit.css), the title keeps all of it. A warning always comes first.
  const parts: string[] = [];
  if (details.includes("type")) parts.push(mediaLabel(drive.media));
  if (details.includes("speed") && (drive.read != null || drive.write != null)) parts.push(`↓ ${rate(drive.read)}`, `↑ ${rate(drive.write)}`);
  const temperature = driveHeat(drive, details), warm = drive.temperature != null && drive.temperature >= 60 ? " warm" : "";
  const closing = heat && <span className={`drive-temp${warm}`}>{temperature}</span>;
  const health = details.includes("health") ? [healthLabel(drive.health), drive.life != null ? t("Lebensdauer {n}\u00a0%", { n: Math.round(drive.life) }) : null].filter((v) => v != null) : [];
  const spoken = t("Laufwerk {letter}: {used} % belegt, {free} frei", { letter: drive.letter, used: Math.round(used), free: bytes(drive.free, lang) });
  // The lowest cards: letter, bar and percent in one line, so every drive is there and says which one it is.
  if (line) return <div className={`drive-row line ${level}`} role="group" aria-label={spoken} title={[name, spoken, temperature].filter(Boolean).join(" · ")}>
    <span className="drive-letter">{drive.letter}</span><span className="drive-name">{name}</span>
    <div className="drive-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, used)}%` }} /></div>
    <span className="drive-used">{percent(used, 0)}{closing}</span>
  </div>;
  return <div className={`drive-row ${level}`} role="group" aria-label={spoken} title={[name, spoken, ...parts, temperature, ...health].filter(Boolean).join(" · ")}>
    <div className="drive-head">
      <span className="drive-letter">{drive.letter}</span>
      <span className="drive-name">{name}</span>
      <span className="drive-free"><strong>{bytes(drive.free, lang)}</strong> {" "}{t("frei")}{closing}</span>
    </div>
    <div className="drive-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, used)}%` }} /></div>
    <div className="drive-meta">
      <span>{percent(used, 0)}{" "}{t("von {total}", { total: bytes(drive.total, lang) })}</span>
      {!heat && temperature && <span className={warm}><Thermometer size={13} />{temperature}</span>}
      {parts.map((p) => <span key={p}>{p}</span>)}
      {health.map((value, i) => <span key={value} className={drive.health === "warning" || drive.health === "unhealthy" ? "warm" : ""}>{i === 0 && <HeartPulse size={13} />}{value}</span>)}
    </div>
  </div>;
}

export function StorageWidget({ widget }: { widget: Widget }) {
  const snapshot = useSnapshotOf("storage");
  useDemand("storage");
  const root = useRef<HTMLDivElement>(null);
  const size = useElementSize(root), card = useCardSize(root);
  const [granted, setGranted] = useState(1);
  // Read again with every new reading of the drives as well: the font size can change without the card's size.
  useLayoutEffect(() => { if (root.current) setGranted(cardTextScale(root.current)); }, [size, snapshot.storage]);
  // On a phone or tablet every drive is a cell that opens its details, at every size (widgets/direct/LevelCells.tsx).
  const direct = useControlStyle("storage", root, infoNormalSize.storage) === "direct";
  const state = snapshot.storage;
  const warn = widget.config.storageWarn ?? 90;
  const details = widget.config.storageDetails ?? defaultStorageDetails;
  const chosen = widget.config.storageDrives;
  const drives = (state?.drives ?? []).filter((d) => d.ready && d.total > 0 && (!chosen?.length || chosen.includes(d.letter)));
  if (!state) return <div ref={root} className={direct ? "info-direct-root" : "storage-widget"}><Nothing icon={LoaderCircle} title={t("Laufwerke werden gelesen …")} /></div>;
  if (!drives.length) return <div ref={root} className={direct ? "info-direct-root" : "storage-widget"}><Nothing icon={HardDrive} title={t("Keine Laufwerke")} detail={chosen?.length ? t("Die gewählten Laufwerke sind nicht angeschlossen.") : state.error ? t(state.error) : undefined} /></div>;
  if (direct) return <div ref={root} className="info-direct-root"><StorageDirect drives={drives} warn={warn} details={details} error={state.error} /></div>;
  // The temperature closes the first line of every row or of none: where all of them have room for it beside a name (a long
  // one counts 8 em) and the free space, up to the text size `fits`. The card's width alone decides (less the widest edges a
  // card has), so a higher card never loses it.
  const hot = drives.some((d) => driveHeat(d, details));
  const fits = Math.min(size.width, card.width - 32) / Math.min(20, Math.max(13, card.width * .042))
    / Math.max(...drives.map((d) => Math.min(8, nameWidth(driveName(d), 1)) + nameWidth(`${d.letter} ${bytes(d.free, language())} ${t("frei")}`, 1) + 4.6));
  // Wide, flat cards: one column per drive (letter, bar, free space).
  if (size.width >= 420 && size.height > 0 && size.height < 110 && (drives.length !== 2 || size.height < 76)) {
    const fit = Math.max(1, Math.floor(size.width / 170)), shown = drives.length > fit ? drives.slice(0, Math.max(1, Math.floor((size.width - 36) / 170))) : drives;
    return <div ref={root} className="storage-widget strip">
      {shown.map((d) => {
        const used = usedPercent(d);
        return <div key={d.letter} className={`drive-cell ${used >= warn ? "critical" : used >= warn - 10 ? "high" : ""}`}
          aria-label={t("Laufwerk {letter}: {used} % belegt, {free} frei", { letter: d.letter, used: Math.round(used), free: bytes(d.free, language()) })}>
          <span className="drive-head"><span className="drive-letter">{d.letter}</span><span className="drive-name">{d.label || mediaLabel(d.media)}</span></span>
          <span className="drive-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, used)}%` }} /></span>
          <small>{[`${bytes(d.free, language())} ${t("frei")}`, driveHeat(d, details)].filter(Boolean).join(" · ")}</small>
        </div>;
      })}
      {drives.length > shown.length && <small className="muted storage-more" title={t("+{n} weitere", { n: drives.length - shown.length })}>+{drives.length - shown.length}</small>}
    </div>;
  }
  const notes = [state.error ? t(state.error) : "", details.includes("temp") && !hot ? temperatureHint(drives) : ""].filter(Boolean)
    .map((note) => <small key={note} className="muted storage-note">{note}</small>);
  // Every drive's share of the height beside the hints. From 62 px on there is room for its details as well: name, bar and
  // the line below it, with letters of 14 px (design/widgetFit.css).
  const share = (size.height + 10 - notes.length * 54) / drives.length;
  // Without that line large letters make room for the temperature; with it, they stay and the temperature stands there.
  const heat = hot && fits >= (share < 62 ? Math.min(1, granted) : granted), text = heat ? Math.min(granted, fits) : granted;
  const letterSize = text < granted ? { "--card-text": Math.floor(text * 100) / 100 } as CSSProperties : undefined;
  // A pair still fits as two full-width rows in a shallow card. Keep both names and free values.
  if (drives.length === 2 && size.width >= 180 && size.height >= 76 && share < 62) {
    return <div ref={root} className="storage-widget compact pair">
      <div className="drive-list" style={letterSize}>{drives.map((d) => <DriveRow key={d.letter} drive={d} warn={warn} details={details} heat={heat} />)}</div>
    </div>;
  }
  const tiny = size.width > 0 && ((size.width < 250 && size.height < 180) || size.height < 90 || (size.height < 110 && size.width < 420));
  // Every drive is there without scrolling. Room for details: rows that leave out what does not fit (CSS); less: rows with
  // letter, bar and free space, then lines with letter, bar and percent. A single one on a small card is a ring.
  const roomy = !size.height || share >= 62 || size.height >= Math.min(drives.length, 3) * 64;
  // The height of a row without details, as design/widgetFit.css sets it: name, bar and the space around them.
  // Its letters are a little smaller where that makes room for the line of details (large text too: words before size).
  const letters = text * Math.min(22, Math.max(14, size.width * .046)), lower = (share - 28) / 2.4, fitted = lower >= 14 && lower < letters;
  const row = roomy ? 28 + 1.25 * (fitted ? lower : letters) : 42;
  const rows = !size.height ? drives.length : Math.max(1, Math.floor((size.height + 10 - (roomy ? notes.length * 54 : 4)) / row));
  if (drives.length > 1 && size.height >= 44 && (rows < drives.length || size.width < (roomy ? 130 : 150))) {
    // As design/widgetFit.css sets them: a line per drive, and with its gap the one that says how many more there are.
    const line = Math.max(23, 1.25 * text * Math.min(17, Math.max(13, card.width * .046)));
    const more = 4 + 1.28 * Math.max(12, granted * Math.min(16, Math.max(12, card.width * .0325))), room = size.height - (roomy ? notes.length * 54 : 0);
    const shown = drives.length > Math.floor(room / line) ? drives.slice(0, Math.max(1, Math.floor((room - more) / line))) : drives;
    return <div ref={root} className="storage-widget compact lines">
      <div className="drive-list" style={letterSize}>{shown.map((d) => <DriveRow key={d.letter} drive={d} warn={warn} details={details} line heat={heat} />)}</div>
      {drives.length > shown.length && <small className="muted storage-more">{t("+{n} weitere", { n: drives.length - shown.length })}</small>}
      {roomy && notes}
    </div>;
  }
  if (tiny && (drives.length === 1 || size.height < 44)) {
    const d = drives[0], used = usedPercent(d);
    return <div ref={root} className={`storage-widget tiny ${used >= warn ? "critical" : ""}`}>
      <div className="storage-ring" style={{ ["--used" as string]: `${Math.round(used * 3.6)}deg` }} aria-label={t("Laufwerk {letter}: {used} % belegt, {free} frei", { letter: d.letter, used: Math.round(used), free: bytes(d.free, language()) })}>
        <strong>{Math.round(used)}<small>{percentSign()}</small></strong>
      </div>
      <span className="storage-tiny-text"><span><strong>{d.letter}</strong> <small>{driveHeat(d, details)}</small></span><small>{bytes(d.free, language())} {" "}{t("frei")}</small></span>
    </div>;
  }
  // Full rows (with type, speed, temperature) need about 64 px each; where they do not fit, compact rows (letter,
  // bar, free space, about 40 px) show as many drives as fit, and how many more there are.
  if (!roomy) {
    const shown = drives.length > rows ? drives.slice(0, Math.max(1, rows - 1)) : drives;
    return <div ref={root} className="storage-widget compact">
      <div className="drive-list" style={letterSize}>{shown.map((d) => <DriveRow key={d.letter} drive={d} warn={warn} details={details} heat={heat} />)}</div>
      {drives.length > shown.length && <small className="muted storage-more">{t("+{n} weitere", { n: drives.length - shown.length })}</small>}
    </div>;
  }
  return <div ref={root} className="storage-widget">
    <div className="drive-list" style={{ ...letterSize, "--drives": drives.length, "--drive-text": fitted ? `${lower.toFixed(1)}px` : undefined } as CSSProperties}>{drives.map((d) => <DriveRow key={d.letter} drive={d} warn={warn} details={details} heat={heat} />)}</div>
    {notes}
  </div>;
}

/* ===================================== Batteries ===================================== */
export const typeIcons: Record<string, ComponentType<{ size?: number; strokeWidth?: number }>> = {
  mouse: Mouse, keyboard: Keyboard, headset: Headphones, controller: Gamepad2, speaker: Speaker, phone: Smartphone, pc: Laptop, other: Bluetooth,
};
export const typeLabel = (type: string) => ({ mouse: t("Maus"), keyboard: t("Tastatur"), headset: t("Headset"), controller: t("Controller"), speaker: t("Lautsprecher"), phone: t("Telefon"), pc: t("Dieser PC") } as Record<string, string>)[type] ?? t("Gerät");
/** A battery device's name; a phone or tablet gets none (ruling R46: often a Bluetooth name a person gave it) and shows
 * the kind in its own language instead. */
export const batteryName = (device: { name: string; type?: string }) => device.name ? t(device.name) : typeLabel(device.type ?? "other");
/** Readable names of the battery sources a widget may report as failed. */
export const providerLabel = (p: string) => ({ "Windows.Gaming.Input": t("Controller"), "Logitech HID++": "Logitech", Windows: t("Dieser PC") } as Record<string, string>)[p] ?? p;
export const connectionLabel = (c: string) => ({ bluetooth: "Bluetooth", receiver: t("Funkempfänger"), usb: t("Kabel"), wireless: t("Kabellos"), system: t("Eingebaut") } as Record<string, string>)[c] ?? c;
function BatteryIcon({ level, charging }: { level: number | null; charging: boolean | null }) {
  if (charging) return <BatteryCharging size={18} />;
  if (level == null) return <Battery size={18} />;
  return level <= 20 ? <BatteryLow size={18} /> : level < 70 ? <BatteryMedium size={18} /> : <BatteryFull size={18} />;
}
function BatteryRow({ device, warn }: { device: BatteryDevice; warn: number }) {
  const Icon = typeIcons[device.type] ?? Bluetooth;
  const band = batteryBand(device.level, warn);
  const state = device.level == null ? t("Kein Akkuwert") : !device.connected ? t("Zuletzt {n} %", { n: device.level }) : device.charging ? t("Lädt · {n} %", { n: device.level }) : `${device.approximate ? "≈ " : ""}${percent(device.level)}`;
  return <div className={`battery-row band-${band}${device.connected ? "" : " offline"}${device.charging ? " charging" : ""}`} role="group" title={`${batteryName(device)}: ${state}`} aria-label={`${batteryName(device)}: ${state}`}>
    <span className="battery-device-icon"><Icon size={22} strokeWidth={1.7} /></span>
    <span className="battery-text">
      <strong>{batteryName(device)}</strong>
      {/* Without a name the kind is the title already. */}
      <small>{[device.name ? typeLabel(device.type) : null, connectionLabel(device.connection), !device.connected ? t("nicht verbunden") : null].filter(Boolean).join(" · ")}</small>
      {device.level != null && <span className="battery-bar" aria-hidden="true"><i style={{ width: `${device.level}%` }} /></span>}
    </span>
    <span className="battery-value"><BatteryIcon level={device.level} charging={device.charging} /><strong>{device.level == null ? "—" : `${device.approximate ? "≈" : ""}${device.level}`}</strong>{device.level != null && <small>{percentSign()}</small>}</span>
  </div>;
}
export function BatteriesWidget({ widget }: { widget: Widget }) {
  const snapshot = useSnapshotOf("batteries");
  useDemand("batteries");
  const root = useRef<HTMLDivElement>(null);
  const size = useElementSize(root);
  // On a phone or tablet every device is a cell that opens its details, at every size (widgets/direct/LevelCells.tsx).
  const direct = useControlStyle("batteries", root, infoNormalSize.batteries) === "direct";
  const [help, setHelp] = useState(false);
  const state = snapshot.batteries;
  const warn = widget.config.batteryWarn ?? 20;
  const chosen = widget.config.batteryDevices;
  const devices = (state?.devices ?? []).filter((d) => !chosen?.length || chosen.includes(d.id));
  const failed = state?.failedProviders?.length ? t("Nicht lesbar: {names}", { names: state.failedProviders.map(providerLabel).join(", ") }) : "";
  const unread = state?.unsupported.length ?? 0;
  const notes = [unread ? unread === 1 ? t("Ein weiteres Gerät nicht lesbar") : t("{n} weitere Geräte nicht lesbar", { n: unread }) : "", failed].filter(Boolean);
  const helpDialog = help && <Dialog title={t("Welche Akkus EmberDeck lesen kann")} icon={<Battery size={22} />} onClose={() => setHelp(false)}>
    <ul className="battery-help">
      <li>{t("Bluetooth-Geräte, deren Akkustand auch Windows in den Bluetooth-Einstellungen zeigt (Headsets, viele Mäuse und Tastaturen).")}</li>
      <li>{t("Xbox-Controller und andere Controller, die Windows einen Akkustand melden.")}</li>
      <li>{t("Logitech-Geräte über LIGHTSPEED-, Unifying- oder Bolt-Empfänger und per Kabel (HID++).")}</li>
      <li>{t("Der Akku dieses PCs (Laptop, Tablet).")}</li>
    </ul>
    {failed && <p className="muted">{failed}</p>}
    <p className="muted">{t("EmberDeck unterstützt auch ausgewählte Razer-Mäuse. Manche Geräte melden ihren Akkustand nur an die Software des Herstellers.")}</p>
    {!!state?.unsupported.length && <><h3>{t("Gefunden, aber nicht lesbar")}</h3>
      <ul className="battery-help">{state.unsupported.map((u, index) => <li key={`${index}-${u.name}`}><strong>{u.name || t("Gerät")}</strong> · {t(u.reason)}</li>)}</ul></>}
  </Dialog>;
  if (!state) return <div ref={root} className={direct ? "info-direct-root" : "batteries-widget"}><Nothing icon={LoaderCircle} title={t("Akkus werden gesucht …")} /></div>;
  if (!devices.length) {
    const says = { icon: Battery, title: chosen?.length ? t("Gewählte Geräte nicht gefunden") : t("Keine Akkus gefunden"),
      detail: state.error ? t(state.error) : unread === 1 ? t("Ein Gerät gefunden, dessen Akku nicht lesbar ist.") : unread ? t("{n} Geräte gefunden, deren Akku nicht lesbar ist.", { n: unread }) : t("Kabellose Geräte einschalten und verbinden.") };
    const help = t("Welche Geräte gehen?"), open = () => setHelp(true);
    return <div ref={root} className={direct ? "info-direct-root" : "batteries-widget"}>
      <Nothing {...says} help={help} onHelp={open} />
      {helpDialog}
    </div>;
  }
  if (direct) return <div ref={root} className="info-direct-root"><BatteriesDirect devices={devices} warn={warn} state={state} /></div>;
  // The charge leads: one large reading, a list with bars, lines with the names, or a grid of symbols where names no longer
  // fit (design/widgetFit.css). What could not be read is a quiet last row, on a small card a small question mark.
  if (size.width === 0 || size.height >= 48) {
    const room = size.height / devices.length;
    const roomy = !size.height || size.height >= Math.max(140, devices.length * 44 + 44);
    // On the narrowest cards the question mark's column would leave a list no room for the names.
    const bare = !roomy && !!notes.length && size.width < 134;
    const view = devices.length === 1 ? "one" : !size.height || (room >= 44 && !bare) ? "list" : room >= 22 && size.width >= 150 ? "lines" : "grid";
    // The question mark has a column of its own; only the narrowest grid gives it a cell, so two values stay side by side.
    const cell = view === "grid" && size.width < 134;
    const hint = !roomy && !!notes.length && <button className="battery-help-icon" aria-label={notes.join(" · ")} title={notes.join(" · ")} onClick={() => setHelp(true)}><CircleHelp size={18} /></button>;
    return <div ref={root} className="batteries-widget r2-batteries" data-view={view} data-notes={notes.length ? roomy ? "row" : cell ? "cell" : "icon" : undefined}>
      <div className="battery-list" tabIndex={0} role="region" aria-label={t("Akkus")} style={{ "--devices": devices.length } as CSSProperties}>
        {devices.map((d) => <BatteryRow key={d.id} device={d} warn={warn} />)}
        {roomy && !!notes.length && <button className="text-button battery-help-link" onClick={() => setHelp(true)}><CircleHelp size={15} /><span>{notes.join(" · ")}</span></button>}
        {cell && hint}
      </div>
      {!cell && hint}
      {helpDialog}
    </div>;
  }
  // In a strip shorter than a single row, lead with the lowest charge or show compact values.
  if (size.width < 320 || devices.length === 1) {
    const first = [...devices].filter((d) => d.level != null).sort((a, b) => (a.level ?? 101) - (b.level ?? 101))[0] ?? devices[0];
    const Icon = typeIcons[first.type] ?? Bluetooth;
    return <div ref={root} className="batteries-widget tiny" title={[batteryName(first), ...notes].join(" · ")}>
      <span className={`battery-tiny band-${batteryBand(first.level, warn)}`} aria-label={`${batteryName(first)}: ${first.level == null ? t("Kein Akkuwert") : percent(first.level)}`}>
        <Icon size={24} strokeWidth={1.7} /><strong>{first.level == null ? "—" : first.level}</strong>{first.level != null && <small>{percentSign()}</small>}{first.charging && <Zap size={14} />}
      </span>
      {devices.length > 1 && <small className="battery-more" title={t("+{n} weitere", { n: devices.length - 1 })}>+{devices.length - 1}</small>}
    </div>;
  }
  // As many as stand whole on the line; of more devices those with the least charge.
  const most = Math.max(2, Math.floor((size.width + 6) / 84)), byCharge = [...devices].sort((a, b) => (a.level ?? 101) - (b.level ?? 101));
  const shown = devices.length <= most ? devices : devices.filter((d) => byCharge.indexOf(d) < most - 1), more = devices.length - shown.length;
  return <div ref={root} className="batteries-widget compact">
    <div className="battery-chips">{shown.map((d) => {
      const Icon = typeIcons[d.type] ?? Bluetooth;
      return <span key={d.id} className={`battery-chip band-${batteryBand(d.level, warn)} ${d.connected ? "" : "offline"}`} title={batteryName(d)} aria-label={`${batteryName(d)}: ${d.level == null ? t("Kein Akkuwert") : percent(d.level)}`}>
        <Icon size={20} strokeWidth={1.7} /><strong>{d.level == null ? "—" : `${d.level}`}</strong>{d.charging && <Zap size={13} />}
      </span>;
    })}{more > 0 && <small className="battery-more" title={t("+{n} weitere", { n: more })}>+{more}</small>}</div>
    {failed && <small className="muted battery-failed" role="status">{failed}</small>}
  </div>;
}

/* ===================================== Power plans ===================================== */
/** Windows' own plans by their id. A phone or tablet gets a handle instead and goes by the name Windows gives them. */
const windowsPlans = {
  balanced: { id: "381b4222-f694-41f0-9685-ff5bb260df2e", name: /balanc/i, icon: Scale },
  saver: { id: "a1841308-3541-4fab-bc81-f71556f20b4a", name: /saver|energiespar/i, icon: Leaf },
  ultimate: { id: "e9a42b02-d5df-448d-aa00-03f14749eb61", name: /ultimat/i, icon: Rocket },
  high: { id: "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c", name: /^high |höchstleistung/i, icon: Gauge },
};
export const planKind = (plan: PowerPlan) => (Object.keys(windowsPlans) as (keyof typeof windowsPlans)[])
  .find((kind) => plan.id.toLowerCase() === windowsPlans[kind].id || (plan.builtIn && windowsPlans[kind].name.test(plan.name)));
export const planIcon = (plan: PowerPlan): ComponentType<{ size?: number; strokeWidth?: number }> => {
  const kind = planKind(plan);
  return kind ? windowsPlans[kind].icon : Settings2;
};
/** The power plans of the state and the switch between them. A phone or tablet (right "PC-Steuerung", data area System)
 * names its widget and the plan's handle; the answer comes with handles as well. */
export function usePowerPlans() {
  const { run, patchSnapshot } = useDeckActions();
  const args = useWidgetArgs();
  useDemand("power");
  const [busy, setBusy] = useState("");
  const state = useSnapshot((s) => s.powerPlan);
  const choose = async (id: string) => {
    setBusy(id);
    try {
      const next = await run("power.setPlan", args({ id }, ["id"]));
      if (next) patchSnapshot({ powerPlan: next });
    } finally { setBusy(""); }
  };
  return { state, busy, choose };
}
export function PlanList({ plans, active, busy, onChoose }: { plans: PowerPlan[]; active: string | null; busy: string; onChoose: (id: string) => void }) {
  return <div className="plan-list" role="radiogroup" aria-label={t("Energiesparplan")}>
    {plans.map((plan) => {
      const Icon = planIcon(plan);
      const on = plan.id === active;
      return <button key={plan.id} role="radio" aria-checked={on} className={on ? "active" : ""} disabled={!!busy} onClick={() => onChoose(plan.id)}>
        {busy === plan.id ? <LoaderCircle className="spin" size={20} /> : <Icon size={20} strokeWidth={1.8} />}<span>{plan.name}</span>
      </button>;
    })}
  </div>;
}
export function PowerPlanWidget({ widget }: { widget: Widget }) {
  const { state, busy, choose } = usePowerPlans();
  const root = useRef<HTMLDivElement>(null);
  const chosen = widget.config.powerPlans;
  // A phone or tablet has a card of its own (PowerPlanDevice.tsx), the panel its list (PowerPlanPanel.tsx).
  const device = hostRole() !== "panel", direct = useControlStyle("powerplan", root, powerPlanNormalSize) === "direct";
  if (!state) return <div ref={root} className="powerplan-widget"><Nothing icon={LoaderCircle} title={t("Energiepläne werden gelesen …")} /></div>;
  if (state.error || !state.plans.length) return <div ref={root} className="powerplan-widget"><Nothing icon={Zap} title={t("Keine Energiepläne")} detail={state.error ? t(state.error) : undefined} /></div>;
  if (device) return <div ref={root} className="powerplan-widget"><PlanCard state={state} chosen={chosen} busy={busy} next={direct} onChoose={(id) => void choose(id)} /></div>;
  return <div ref={root} className="powerplan-widget"><PanelPlans state={state} chosen={chosen} busy={busy} onChoose={(id) => void choose(id)} /></div>;
}
/** Tile in the PC controls: the active plan; a tap opens the choice. */
export function PowerPlanTile({ solo = false }: { solo?: boolean }) {
  const { state, busy, choose } = usePowerPlans();
  const [sheet, setSheet] = useState(false);
  const active = state?.plans.find((p) => p.id === state.active);
  return <>
    <DeckTile icon={Zap} title={t("Energieplan")} state={active?.name ?? (state ? t("Unbekannt") : "…")} solo={solo} disabled={!state?.plans.length}
      label={t("Energieplan: {name}. Wechseln", { name: active?.name ?? t("Unbekannt") })} onClick={() => setSheet(true)} />
    {sheet && state && <Dialog title={t("Energiesparplan")} icon={<Zap size={22} />} onClose={() => setSheet(false)}>
      <PlanList plans={state.plans} active={state.active} busy={busy} onChoose={(id) => { void choose(id); setSheet(false); }} />
      <p className="muted">{t("Eigene Pläne aus der Windows-Systemsteuerung erscheinen hier automatisch.")}</p>
    </Dialog>}
  </>;
}
