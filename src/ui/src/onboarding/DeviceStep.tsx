// Setup steps of the phone and tablet part before the pairing: "Welches Gerät?" (Android, iPhone, iPad) and, for
// Android, "Wie verbinden?" (Wi-Fi, USB cable or both). The kind decides the way (onboarding/state.ts stepsFor) and the
// platform in the later steps (setupRemote.ts devicePlatform), instead of guessing it from the name after pairing.
// iPhone and iPad connect over the Wi-Fi only: Safari pages get no cable connection (there is no adb on iOS). The step
// "Per USB-Kabel verbinden" embeds the USB assistant of the settings (dialogs/RemoteUsb.tsx: the switch, which is the
// person's consent to loading adb from Google, and the live checklist); a device it pairs counts as the one of this run.
// "Es klappt nicht?" opens the PC's troubleshooting (dialogs/RemoteTroubleshoot.tsx, loaded when first opened) above
// the setup.
import "../locales/en-remote-pc";
import "../locales/en-setup-device";
import { createContext, useContext, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { LifeBuoy, LoaderCircle, Smartphone, Tablet, Usb, Wifi, type LucideIcon } from "lucide-react";
import type { RemoteStatus } from "../commands";
import { Dialog } from "../dialogs";
import type { RemoteTroubleshoot } from "../dialogs/RemoteTroubleshoot";
import { RemoteUsb } from "../dialogs/RemoteUsb";
import { msg, t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import { useRadioGroup } from "../radioGroup";
import { setupDeviceKinds, setupVias, type SetupDeviceKind, type SetupVia } from "../types";

/** Name, short name (summary), description and symbol of each kind. */
export const deviceKindLabels: Record<SetupDeviceKind, [string, string, string, LucideIcon]> = {
  android: [msg("Android-Handy oder -Tablet"), msg("Android"), msg("Zum Beispiel Samsung Galaxy, Google Pixel oder Xiaomi. Per WLAN oder USB-Kabel."), Smartphone],
  iphone: [msg("iPhone"), msg("iPhone"), msg("Verbindet sich über das WLAN."), Smartphone],
  ipad: [msg("iPad"), msg("iPad"), msg("Mit iPadOS. Verbindet sich über das WLAN."), Tablet],
};
/** Name, description and symbols of each way to connect. */
export const viaLabels: Record<SetupVia, [string, string, LucideIcon[]]> = {
  wlan: [msg("WLAN"), msg("Kabellos. Handy und PC müssen im selben WLAN sein."), [Wifi]],
  usb: [msg("USB-Kabel"), msg("Geht auch ohne gemeinsames WLAN, etwa im Gäste-Netz. Braucht USB-Debugging am Handy."), [Usb]],
  both: [msg("Beides"), msg("Erst per WLAN koppeln, dann zusätzlich das Kabel einrichten."), [Wifi, Usb]],
};
/** The way as the summary shows it. */
export const viaSummary: Record<SetupVia, string> = { wlan: msg("WLAN"), usb: msg("USB-Kabel"), both: msg("WLAN und USB-Kabel") };

/** An elided compound ("Android-Handy oder -Tablet") keeps its hyphen with its word: it never breaks as "… -" / "Tablet".
 * The text (and so the accessible name) stays the same. */
function keepElided(text: string): ReactNode {
  const parts = text.split(/(?<=\s)(-\p{L}+)/u);
  return parts.length === 1 ? text : parts.map((part, i) => i % 2 ? <span key={i} className="keep-together">{part}</span> : part);
}

export function DeviceStep({ kind, onChange }: { kind: SetupDeviceKind | undefined; onChange: (kind: SetupDeviceKind) => void }) {
  // One Tab stop, arrow keys choose (radioGroup.ts).
  const radios = useRadioGroup(setupDeviceKinds, kind);
  return <div className="usage-step device-step">
    <div className="usage-choices" role="radiogroup" aria-label={t("Welches Gerät?")} onKeyDown={radios.onKeyDown}>
      {setupDeviceKinds.map((id, index) => {
        const [name, , detail, Icon] = deviceKindLabels[id];
        return <button key={id} role="radio" aria-checked={kind === id} tabIndex={radios.tabIndex(index)} className={kind === id ? "active" : ""} onClick={() => onChange(id)}>
          <Icon size={30} aria-hidden="true" /><strong>{keepElided(t(name))}</strong><small>{t(detail)}</small>
        </button>;
      })}
    </div>
    {kind && kind !== "android" && <p className="setup-note" role="note"><Wifi size={18} aria-hidden="true" />
      {t("iPhone und iPad verbinden sich nur über das WLAN: Apple erlaubt Webseiten wie dieser keine Verbindung über das USB-Kabel (es gibt dort kein adb).")}</p>}
    {!kind && <p className="setup-note">{t("Ohne Auswahl geht es mit dem WLAN weiter.")}</p>}
  </div>;
}

export function ConnectStep({ via, onChange }: { via: SetupVia; onChange: (via: SetupVia) => void }) {
  const radios = useRadioGroup(setupVias, via);
  return <div className="usage-step connect-step">
    <div className="usage-choices" role="radiogroup" aria-label={t("Wie verbinden?")} onKeyDown={radios.onKeyDown}>
      {setupVias.map((id, index) => {
        const [name, detail, icons] = viaLabels[id];
        return <button key={id} role="radio" aria-checked={via === id} tabIndex={radios.tabIndex(index)} className={via === id ? "active" : ""} onClick={() => onChange(id)}>
          <span className="connect-icons" aria-hidden="true">{icons.map((Icon, i) => <Icon key={i} size={30} />)}</span>
          <strong>{t(name)}{id === "wlan" && <em>{t("Empfohlen")}</em>}</strong><small>{t(detail)}</small>
        </button>;
      })}
    </div>
    <p className="setup-note">{t("Empfohlen ist das WLAN: Es braucht kein Kabel und keine Entwickleroptionen. Das Kabel hilft, wenn Handy und PC nicht im selben WLAN sind.")}</p>
  </div>;
}

/** "Per USB-Kabel verbinden": the USB assistant; a device that was not there when the step opened is the one it paired
 * (unless the Wi-Fi already paired one in this run: then that one stays the device of the setup). */
export function UsbStep({ status, onStatus, pairedId, onPaired }: {
  status: RemoteStatus | null;
  onStatus: (status: RemoteStatus) => void;
  pairedId: string | null;
  onPaired: (id: string) => void;
}) {
  const known = useRef<Set<string> | null>(null);
  if (status && !known.current) known.current = new Set(status.devices.map((d) => d.id));
  useEffect(() => {
    if (pairedId || !known.current || !status) return;
    const added = status.devices.find((d) => !known.current!.has(d.id));
    if (added) onPaired(added.id);
  }, [status, pairedId, onPaired]);
  if (!status) return <div className="usb-setup-step"><p className="setup-note" role="status"><LoaderCircle className="spin" size={18} aria-hidden="true" />{t("Der Stand von Handy & Tablet wird gelesen …")}</p></div>;
  return <div className="usb-setup-step">
    <RemoteUsb status={status} take={(next) => { if (next) onStatus(next); }} />
  </div>;
}

/** What the troubleshooting takes (dialogs/RemoteTroubleshoot.tsx); `backdropClassName` puts it above the setup. */
type TroubleshootProps = ComponentProps<typeof RemoteTroubleshoot>;
// A slow load or a missing file shows in a frame of the same name above the setup, which can be closed.
const FrameClose = createContext<() => void>(() => undefined);
function TroubleshootFrame({ children }: { children: ReactNode }) {
  const close = useContext(FrameClose);
  return <Dialog title={t("Es klappt nicht?")} backdropClassName="setup-backdrop" onClose={close}>{children}</Dialog>;
}
const Troubleshoot = lazyPart<TroubleshootProps>(notOnPhone("dialogs/RemoteTroubleshoot.tsx", () => import("../dialogs/RemoteTroubleshoot").then((m) => m.RemoteTroubleshoot)), {
  frame: (content, state) => (state === "waiting" ? null : <TroubleshootFrame>{content}</TroubleshootFrame>),
});

/** "Es klappt nicht?" on a step that does not get on: the PC's troubleshooting for this device and way. `onShowUsb`: the
 * way to the setup's own cable step (the help offers no way into the settings, which would lie behind the setup). */
export function TroubleshootButton({ device, via, onShowUsb }: { device?: SetupDeviceKind; via: "wlan" | "usb"; onShowUsb?: () => void }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <>
    <button className="secondary-button setup-trouble" onClick={() => setOpen(true)}><LifeBuoy size={18} aria-hidden="true" />{t("Es klappt nicht?")}</button>
    {open && <FrameClose.Provider value={close}><Troubleshoot onClose={close} device={device} via={via} backdropClassName="setup-backdrop"
      place="setup" onShowUsb={onShowUsb} /></FrameClose.Provider>}
  </>;
}
