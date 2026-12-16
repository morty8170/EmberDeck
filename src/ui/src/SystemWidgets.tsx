// Drives, wireless batteries and Windows power plans. The host reads them only while one of these widgets is shown
// (useDemand); every value comes from Windows or the device itself, a missing one is shown as missing.
import { useRef, useState, type ComponentType } from "react";
import {
  BatteryCharging, BatteryFull, BatteryLow, BatteryMedium, Battery, Bluetooth, Gamepad2, Gauge, HardDrive, Headphones, Keyboard, Laptop, Leaf,
  LoaderCircle, Mouse, Rocket, Scale, Settings2, Smartphone, Speaker, Thermometer, Zap, HeartPulse, CircleHelp,
} from "lucide-react";
import { useDeckActions, useSnapshot, useSnapshotOf } from "./DeckContext";
import { Dialog } from "./dialogs";
import { DeckTile, Empty } from "./widgets";
import type { Widget } from "./types";
import { batteryBand, bytes, usedPercent, type BatteryDevice, type Drive, type PowerPlan, type StorageDetail } from "./featureConfig";
import { useDemand, useElementSize } from "./featureHooks";
import { language, t } from "./i18n";
import { num } from "./numberFormat";
import { useWidgetArgs } from "./widgetContext";
import { useControlStyle } from "./widgets/direct/controlStyle";
import { powerPlanNormalSize } from "./widgets/pcDirect";
import { lazyPart } from "./lazyPart";

/** The power plan as one direct control on a phone or tablet (loaded only there). */
const DirectPlan = lazyPart(() => import("./widgets/PcControlDirect").then((m) => m.DirectPlan), { frame: () => null });
import { BatteriesDirect, infoNormalSize, StorageDirect } from "./widgets/readOnlyDirectParts";

/* ===================================== Drives ===================================== */
export const mediaLabel = (media: string) => ({ nvme: "NVMe", ssd: "SSD", hdd: "HDD", usb: "USB", network: t("Netzwerk") } as Record<string, string>)[media] ?? t("Laufwerk");
export const rate = (value: number | null | undefined) => value == null ? "—" : value >= 1e9 ? `${num(value / 1e9, 1)} GB/s` : value >= 1e6 ? `${num(value / 1e6, value >= 1e8 ? 0 : 1)} MB/s` : `${Math.round(value / 1e3)} KB/s`;
export const healthLabel = (health?: string | null) => health === "healthy" ? t("Gesund") : health === "warning" ? t("Warnung") : health === "unhealthy" ? t("Fehlerhaft") : null;
export const defaultStorageDetails: StorageDetail[] = ["type", "speed", "temp"];

function DriveRow({ drive, warn, details }: { drive: Drive; warn: number; details: StorageDetail[] }) {
  const used = usedPercent(drive);
  const lang = language();
  const level = used >= warn ? "critical" : used >= warn - 10 ? "high" : "";
  const name = drive.label || drive.model || mediaLabel(drive.media);
  const parts: string[] = [];
  if (details.includes("type")) parts.push(mediaLabel(drive.media));
  if (details.includes("speed") && (drive.read != null || drive.write != null)) parts.push(`↓ ${rate(drive.read)} · ↑ ${rate(drive.write)}`);
  return <div className={`drive-row ${level}`} role="group" aria-label={t("Laufwerk {letter}: {used} % belegt, {free} frei", { letter: drive.letter, used: Math.round(used), free: bytes(drive.free, lang) })}>
    <div className="drive-head">
      <span className="drive-letter">{drive.letter}</span>
      <span className="drive-name">{name}</span>
      <span className="drive-free"><strong>{bytes(drive.free, lang)}</strong> {" "}{t("frei")}</span>
    </div>
    <div className="drive-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, used)}%` }} /></div>
    <div className="drive-meta">
      <span>{Math.round(used)} % {" "}{t("von {total}", { total: bytes(drive.total, lang) })}</span>
      {parts.map((p) => <span key={p}>{p}</span>)}
      {details.includes("temp") && drive.temperature != null && <span className={drive.temperature >= 60 ? "warm" : ""}><Thermometer size={13} />{Math.round(drive.temperature)} °C</span>}
      {details.includes("health") && (healthLabel(drive.health) || drive.life != null) && <span className={drive.health === "warning" || drive.health === "unhealthy" ? "warm" : ""}>
        <HeartPulse size={13} />{[healthLabel(drive.health), drive.life != null ? t("Lebensdauer {n} %", { n: Math.round(drive.life) }) : null].filter(Boolean).join(" · ")}</span>}
    </div>
  </div>;
}

export function StorageWidget({ widget }: { widget: Widget }) {
  const snapshot = useSnapshotOf("storage");
  useDemand("storage");
  const root = useRef<HTMLDivElement>(null);
  const size = useElementSize(root);
  // On a phone (or a tablet card too small for the rows) every drive is a tile with its details on a tap (lane L9i1).
  const direct = useControlStyle("storage", root, infoNormalSize.storage) === "direct";
  const state = snapshot.storage;
  const warn = widget.config.storageWarn ?? 90;
  const details = widget.config.storageDetails ?? defaultStorageDetails;
  const chosen = widget.config.storageDrives;
  const drives = (state?.drives ?? []).filter((d) => d.ready && d.total > 0 && (!chosen?.length || chosen.includes(d.letter)));
  if (!state) return <div ref={root} className="storage-widget"><Empty icon={LoaderCircle} title={t("Laufwerke werden gelesen …")} /></div>;
  if (!drives.length) return <div ref={root} className="storage-widget"><Empty icon={HardDrive} title={t("Keine Laufwerke")} detail={chosen?.length ? t("Die gewählten Laufwerke sind nicht angeschlossen.") : state.error ? t(state.error) : undefined} /></div>;
  if (direct) return <div ref={root} className="info-direct-root"><StorageDirect drives={drives} warn={warn}
    notes={[state.error ? t(state.error) : "", (details.includes("temp") || details.includes("health")) && drives.every((d) => d.temperature == null && d.life == null)
      ? t("Temperatur und Lebensdauer liest EmberDeck derzeit nur, wenn es als Administrator gestartet ist.") : ""].filter(Boolean)} /></div>;
  // Wide, flat cards: one column per drive (letter, bar, free space).
  if (size.width >= 420 && size.height > 0 && size.height < 110) {
    return <div ref={root} className="storage-widget strip">
      {drives.slice(0, Math.max(1, Math.floor(size.width / 170))).map((d) => {
        const used = usedPercent(d);
        return <div key={d.letter} className={`drive-cell ${used >= warn ? "critical" : used >= warn - 10 ? "high" : ""}`}
          aria-label={t("Laufwerk {letter}: {used} % belegt, {free} frei", { letter: d.letter, used: Math.round(used), free: bytes(d.free, language()) })}>
          <span className="drive-head"><span className="drive-letter">{d.letter}</span><span className="drive-name">{d.label || mediaLabel(d.media)}</span></span>
          <span className="drive-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, used)}%` }} /></span>
          <small>{bytes(d.free, language())} {t("frei")}{d.temperature != null && details.includes("temp") ? ` · ${Math.round(d.temperature)} °C` : ""}</small>
        </div>;
      })}
    </div>;
  }
  // Small cards: the first drive as a ring with what matters most (narrow and low, or flat and narrow).
  const tiny = size.width > 0 && ((size.width < 250 && size.height < 180) || size.height < 90 || (size.height < 110 && size.width < 420));
  if (tiny) {
    const d = drives[0], used = usedPercent(d);
    return <div ref={root} className={`storage-widget tiny ${used >= warn ? "critical" : ""}`}>
      <div className="storage-ring" style={{ ["--used" as string]: `${Math.round(used * 3.6)}deg` }} aria-label={t("Laufwerk {letter}: {used} % belegt, {free} frei", { letter: d.letter, used: Math.round(used), free: bytes(d.free, language()) })}>
        <strong>{Math.round(used)}<small>%</small></strong>
      </div>
      <span className="storage-tiny-text"><strong>{d.letter}</strong><small>{bytes(d.free, language())} {" "}{t("frei")}</small></span>
    </div>;
  }
  // Full rows (with type, speed, temperature) need about 64 px each; where they do not fit, compact rows (letter,
  // bar, free space, about 40 px) show as many drives as fit, and how many more there are.
  if (size.height > 0 && size.height < Math.min(drives.length, 3) * 64) {
    const rows = Math.max(1, Math.floor((size.height + 6) / 42));
    const shown = drives.length > rows ? drives.slice(0, rows - 1) : drives;
    return <div ref={root} className="storage-widget compact">
      <div className="drive-list">{shown.map((d) => <DriveRow key={d.letter} drive={d} warn={warn} details={[]} />)}</div>
      {drives.length > shown.length && <small className="muted storage-more">{t("+{n} weitere", { n: drives.length - shown.length })}</small>}
    </div>;
  }
  // Temperature and remaining life come from the sensor library, which reads drives only with administrator rights
  // (the service of the installation for all users does not read drives); say so instead of leaving them silently empty.
  const noDriveSensors = (details.includes("temp") || details.includes("health")) && drives.every((d) => d.temperature == null && d.life == null);
  return <div ref={root} className="storage-widget">
    <div className="drive-list">{drives.map((d) => <DriveRow key={d.letter} drive={d} warn={warn} details={details} />)}</div>
    {state.error && <small className="muted storage-note">{t(state.error)}</small>}
    {noDriveSensors && <small className="muted storage-note">{t("Temperatur und Lebensdauer liest EmberDeck derzeit nur, wenn es als Administrator gestartet ist.")}</small>}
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
  const state = device.level == null ? t("Kein Akkuwert") : !device.connected ? t("Zuletzt {n} %", { n: device.level }) : device.charging ? t("Lädt · {n} %", { n: device.level }) : `${device.approximate ? "≈ " : ""}${device.level} %`;
  return <div className={`battery-row band-${band} ${device.connected ? "" : "offline"}`} role="group" aria-label={`${batteryName(device)}: ${state}`}>
    <span className="battery-device-icon"><Icon size={22} strokeWidth={1.7} /></span>
    <span className="battery-text">
      <strong>{batteryName(device)}</strong>
      {/* Without a name the kind is the title already. */}
      <small>{[device.name ? typeLabel(device.type) : null, connectionLabel(device.connection), !device.connected ? t("nicht verbunden") : null].filter(Boolean).join(" · ")}</small>
      {device.level != null && <span className="battery-bar" aria-hidden="true"><i style={{ width: `${device.level}%` }} /></span>}
    </span>
    <span className="battery-value"><BatteryIcon level={device.level} charging={device.charging} /><strong>{device.level == null ? "—" : `${device.approximate ? "≈" : ""}${device.level}`}</strong>{device.level != null && <small>%</small>}</span>
  </div>;
}
export function BatteriesWidget({ widget }: { widget: Widget }) {
  const snapshot = useSnapshotOf("batteries");
  useDemand("batteries");
  const root = useRef<HTMLDivElement>(null);
  const size = useElementSize(root);
  // On a phone (or a tablet card too small for the rows) every device is a tile with its details on a tap (lane L9i1).
  const direct = useControlStyle("batteries", root, infoNormalSize.batteries) === "direct";
  const [help, setHelp] = useState(false);
  const state = snapshot.batteries;
  const warn = widget.config.batteryWarn ?? 20;
  const chosen = widget.config.batteryDevices;
  const devices = (state?.devices ?? []).filter((d) => !chosen?.length || chosen.includes(d.id));
  const helpDialog = help && <Dialog title={t("Welche Akkus EmberDeck lesen kann")} icon={<Battery size={22} />} onClose={() => setHelp(false)}>
    <ul className="battery-help">
      <li>{t("Bluetooth-Geräte, deren Akkustand auch Windows in den Bluetooth-Einstellungen zeigt (Headsets, viele Mäuse und Tastaturen).")}</li>
      <li>{t("Xbox-Controller und andere Controller, die Windows einen Akkustand melden.")}</li>
      <li>{t("Logitech-Geräte über LIGHTSPEED-, Unifying- oder Bolt-Empfänger und per Kabel (HID++).")}</li>
      <li>{t("Der Akku dieses PCs (Laptop, Tablet).")}</li>
    </ul>
    <p className="muted">{t("Andere Hersteller (z. B. Razer, Corsair, SteelSeries) nutzen eigene Protokolle; deren Akkustand zeigt EmberDeck nicht an, statt ihn zu schätzen.")}</p>
    {!!state?.unsupported.length && <><h3>{t("Gefunden, aber nicht lesbar")}</h3>
      <ul className="battery-help">{state.unsupported.map((u, index) => <li key={`${index}-${u.name}`}><strong>{u.name || t("Gerät")}</strong> · {t(u.reason)}</li>)}</ul></>}
  </Dialog>;
  if (!state) return <div ref={root} className="batteries-widget"><Empty icon={LoaderCircle} title={t("Akkus werden gesucht …")} /></div>;
  if (!devices.length) return <div ref={root} className="batteries-widget">
    <Empty icon={Battery} title={chosen?.length ? t("Gewählte Geräte nicht gefunden") : t("Keine Akkus gefunden")}
      detail={state.error ? t(state.error) : state.unsupported.length ? t("{n} Geräte gefunden, deren Akku nicht lesbar ist.", { n: state.unsupported.length }) : t("Kabellose Geräte einschalten und verbinden.")} />
    <button className="text-button battery-help-link" onClick={() => setHelp(true)}><CircleHelp size={15} />{t("Welche Geräte gehen?")}</button>
    {helpDialog}
  </div>;
  if (direct) return <div ref={root} className="info-direct-root"><BatteriesDirect devices={devices} warn={warn} state={state} /></div>;
  // Very small cards: the device that needs charging first, and how many more there are. Flat but wide cards show
  // every device as a chip instead (below).
  const flat = size.height < 110;
  if (size.width > 0 && ((flat && (size.width < 320 || devices.length === 1)) || (size.width < 220 && devices.length > 2))) {
    const first = [...devices].filter((d) => d.level != null).sort((a, b) => (a.level ?? 101) - (b.level ?? 101))[0] ?? devices[0];
    const Icon = typeIcons[first.type] ?? Bluetooth;
    return <div ref={root} className="batteries-widget tiny">
      <span className={`battery-tiny band-${batteryBand(first.level, warn)}`} aria-label={`${batteryName(first)}: ${first.level == null ? t("Kein Akkuwert") : first.level + " %"}`}>
        <Icon size={24} strokeWidth={1.7} /><strong>{first.level == null ? "—" : first.level}</strong>{first.level != null && <small>%</small>}{first.charging && <Zap size={14} />}
      </span>
      {devices.length > 1 && <small className="battery-more">{t("+{n} weitere", { n: devices.length - 1 })}</small>}
    </div>;
  }
  const compact = size.width > 0 && size.height < 150 && devices.length > 1;
  return <div ref={root} className={`batteries-widget ${compact ? "compact" : ""}`}>
    {compact ? <div className="battery-chips">{devices.map((d) => {
      const Icon = typeIcons[d.type] ?? Bluetooth;
      return <span key={d.id} className={`battery-chip band-${batteryBand(d.level, warn)} ${d.connected ? "" : "offline"}`} title={batteryName(d)} aria-label={`${batteryName(d)}: ${d.level == null ? t("Kein Akkuwert") : d.level + " %"}`}>
        <Icon size={20} strokeWidth={1.7} /><strong>{d.level == null ? "—" : `${d.level}`}</strong>{d.charging && <Zap size={13} />}
      </span>;
    })}</div>
      : <div className="battery-list">{devices.map((d) => <BatteryRow key={d.id} device={d} warn={warn} />)}</div>}
    {!!state.failedProviders?.length && <small className="muted battery-failed" role="status">{t("Nicht lesbar: {names}", { names: state.failedProviders.map(providerLabel).join(", ") })}</small>}
    {!compact && !!state.unsupported.length && <button className="text-button battery-help-link" onClick={() => setHelp(true)}><CircleHelp size={15} />{state.unsupported.length === 1 ? t("Ein weiteres Gerät nicht lesbar") : t("{n} weitere Geräte nicht lesbar", { n: state.unsupported.length })}</button>}
    {helpDialog}
  </div>;
}

/* ===================================== Power plans ===================================== */
export const planIcon = (plan: PowerPlan): ComponentType<{ size?: number; strokeWidth?: number }> => {
  const id = plan.id.toLowerCase();
  if (id === "381b4222-f694-41f0-9685-ff5bb260df2e") return Scale;
  if (id === "a1841308-3541-4fab-bc81-f71556f20b4a") return Leaf;
  if (id === "e9a42b02-d5df-448d-aa00-03f14749eb61") return Rocket;
  if (id === "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c") return Gauge;
  return Settings2;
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
  const size = useElementSize(root);
  const [sheet, setSheet] = useState(false);
  const chosen = widget.config.powerPlans;
  // On a phone or tablet whose card is too small for the list: a tap goes to the next plan, a long press lists them
  // (PcControlDirect.tsx, loaded only there). The panel always shows the list.
  const direct = useControlStyle("powerplan", root, powerPlanNormalSize) === "direct";
  if (!state) return <div ref={root} className="powerplan-widget"><Empty icon={LoaderCircle} title={t("Energiepläne werden gelesen …")} /></div>;
  if (state.error || !state.plans.length) return <div ref={root} className="powerplan-widget"><Empty icon={Zap} title={t("Keine Energiepläne")} detail={state.error ? t(state.error) : undefined} /></div>;
  if (direct) return <div ref={root} className="powerplan-widget direct"><DirectPlan chosen={chosen} solo /></div>;
  const plans = state.plans.filter((p) => !chosen?.length || chosen.includes(p.id) || p.id === state.active);
  const active = state.plans.find((p) => p.id === state.active);
  const small = size.width > 0 && (size.width < 260 || (size.height < 140 && plans.length > 2));
  if (small) {
    const Icon = active ? planIcon(active) : Zap;
    return <div ref={root} className="powerplan-widget small">
      <button className="plan-current" onClick={() => setSheet(true)} aria-label={t("Energiesparplan: {name}. Wechseln", { name: active?.name ?? t("Unbekannt") })}>
        <Icon size={26} strokeWidth={1.7} /><span><small>{t("Energieplan")}</small><strong>{active?.name ?? t("Unbekannt")}</strong></span>
      </button>
      {sheet && <Dialog title={t("Energiesparplan")} icon={<Zap size={22} />} onClose={() => setSheet(false)}>
        <PlanList plans={state.plans} active={state.active} busy={busy} onChoose={(id) => { void choose(id); setSheet(false); }} />
      </Dialog>}
    </div>;
  }
  return <div ref={root} className="powerplan-widget"><PlanList plans={plans} active={state.active} busy={busy} onChoose={(id) => void choose(id)} /></div>;
}
/** Tile in the PC controls: the active plan; a tap opens the choice. */
export function PowerPlanTile({ solo = false }: { solo?: boolean }) {
  const { state, busy, choose } = usePowerPlans();
  const [sheet, setSheet] = useState(false);
  const active = state?.plans.find((p) => p.id === state.active);
  return <>
    <DeckTile icon={Zap} title={t("Energieplan")} state={active?.name ?? (state ? t("Unbekannt") : "…")} solo={solo} disabled={!state?.plans.length}
      label={t("Energiesparplan: {name}. Wechseln", { name: active?.name ?? t("Unbekannt") })} onClick={() => setSheet(true)} />
    {sheet && state && <Dialog title={t("Energiesparplan")} icon={<Zap size={22} />} onClose={() => setSheet(false)}>
      <PlanList plans={state.plans} active={state.active} busy={busy} onChoose={(id) => { void choose(id); setSheet(false); }} />
      <p className="muted">{t("Eigene Pläne aus der Windows-Systemsteuerung erscheinen hier automatisch.")}</p>
    </Dialog>}
  </>;
}
