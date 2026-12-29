// The way of an iPhone or iPad, without a cable: scan the QR code, put EmberDeck on the Home Screen, photograph the same code
// there (or type the short one), compare the number in the Windows dialog. The codes belong to one pairing window (usePairWindow.ts).
import "../../locales/en-pair35";
import "../../locales/en-remote-pc";
import "../../locales/en-webapp";
import { LockOpen, RefreshCw, Settings2, ShieldCheck, Wifi, WifiOff } from "lucide-react";
import type { RemoteStatus } from "../../commands";
import { locale, t } from "../../i18n";
import { HomeStepRows } from "../../remote/homeSteps";
import { PairingQr } from "../../remote/PairingQr";
import type { DeviceKind } from "../deviceKind";
import { firewallHint, notListeningReason, portTaken, switchedOff } from "../statusLine";
import { PairScene } from "./PairScene";
import { offStep, type TurnOn } from "./turnOn";
import type { PairWindow } from "./usePairWindow";
import { Note, Wait, type Repair, type StepView } from "./view";

export type AppleStep = "scan" | "home" | "code";
export interface AppleContext {
  status: RemoteStatus; device: string; look: DeviceKind; win: PairWindow;
  next: () => void; repair: Repair;
  /** Switches "Handy & Tablet" on; null: the frame has a way of its own for it. */
  turnOn: TurnOn | null;
  /** Allows EmberDeck in the Windows firewall (Windows asks for administrator rights); `allowing`: it is asking. */
  allow: () => void; allowing: boolean;
}

/** The number on both screens. Also the last step of an Android device, whose app starts the pairing itself. */
export function compareView({ device, look, again, againLabel }: { device: string; look: DeviceKind; again: () => void; againLabel: string }): StepView {
  return {
    id: "compare", title: t("Zahlen vergleichen"), symptom: "pairing",
    lead: t("Steht im Fenster am PC dieselbe Zahl wie auf deinem {device}?", { device }),
    picture: <PairScene name="compare" kind={look} />,
    more: <>
      <p className="pairing-say">{t("Dann wähle dort „Zulassen“. Ist die Zahl anders, brich ab.")}</p>
      <Wait>{t("Warte auf deine Antwort …")}</Wait>
      <p className="pairing-note"><span>{t("Kein Fenster zu sehen?")}{" "}<button className="text-button link-button" onClick={again}>{againLabel}</button></span></p>
    </>,
    next: { label: t("Weiter"), run: () => undefined, ready: false },
  };
}

/** The question on the PC is over and the device was not allowed (`declined`), or nobody answered it: nothing was saved. */
export function refusedView({ device, look, declined, next }: { device: string; look: DeviceKind; declined: boolean; next: StepView["next"] }): StepView {
  return {
    id: declined ? "declined" : "dropped", title: t("Nicht gekoppelt"), symptom: "pairing", alert: true,
    lead: declined ? t("Dein {device} wurde am PC nicht zugelassen.", { device }) : t("Das Koppeln wurde unterbrochen."),
    picture: <PairScene name="compare" kind={look} problem />,
    more: <p className="pairing-say">{t("Es wurde nichts gespeichert. Du kannst es gleich noch einmal versuchen.")}</p>,
    next,
  };
}

/** The PC cannot be reached over the network: why, and the way out. */
function notReadyView(context: AppleContext): StepView {
  const { status, repair, allow, allowing } = context;
  const frame = { title: t("Dein PC ist noch nicht bereit"), picture: <PairScene name="offline" /> };
  if (switchedOff(status)) return { ...frame, ...offStep(context) };
  // The rule is for one port: nobody is asked to allow one EmberDeck cannot have.
  const firewall = !portTaken(status) && (status.reason === "noFirewallRule" || status.firewall === "missing");
  // Just switched on, or the PC just started: it goes on by itself.
  if (!firewall && (status.reason === null || status.reason === "off")) return {
    ...frame, id: "starting", lead: t("Der Zugang startet gerade."),
    more: <Wait>{t("Einen Moment …")}</Wait>, next: { label: t("Weiter"), run: () => undefined, ready: false },
  };
  const says = notListeningReason(status), where = repair.settings && t("Mehr dazu steht in den Einstellungen unter „Handy & Tablet“.");
  return {
    ...frame, id: "not-ready", alert: true,
    lead: firewall ? t("Die Windows-Firewall lässt noch keine Geräte zu EmberDeck.") : t("Dein PC ist im Heimnetz gerade nicht erreichbar."),
    more: firewall ? <>
      <Note>{firewallHint(status)}</Note>
      <button className="text-button pairing-aside" onClick={repair.run}><Settings2 size={17} aria-hidden="true" />{repair.label}</button>
    </> : (says || where) && <Note icon={<WifiOff size={18} />}>{[says, where].filter(Boolean).join(" ")}</Note>,
    next: firewall ? { label: t("Freigeben"), run: allow, busy: allowing, ready: !allowing } : { label: repair.label, run: repair.run },
  };
}

const validUntil = (at: string) => t("Der Code gilt bis {time}.", { time: new Date(at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) });
/** The QR code and until when it holds; the same place offers a new one when it is over. `photo`: it is photographed, so a frame
 * shows what belongs on the photo – this square, not the short code beside it (the phone shows the same, remote/PhotoPicture.tsx).
 * Its line takes the place of the time, which the step before said; a code that is over says so by itself. */
function QrPicture({ win, photo = false }: { win: PairWindow; photo?: boolean }) {
  const { state, pairing, qrLeft, start } = win;
  if (pairing && state === "open" && qrLeft > 0) return <div className="pairing-qr-box" data-photo={photo || undefined}>
    <PairingQr value={pairing.url} size={208} label={t("QR-Code zum Koppeln")} />
    {photo ? <strong>{t("Dieses Feld fotografieren")}</strong> : <small>{validUntil(pairing.expires)}</small>}
  </div>;
  return <div className="pairing-qr-box"><div className="pairing-qr-empty">
    {state === "starting" || state === "closed" ? <Wait>{t("Der Code kommt …")}</Wait> : <>
      <p>{state === "failed" ? t("Das hat nicht geklappt.") : state === "open" || state === "ended" ? t("Der QR-Code ist abgelaufen.") : t("Der Code wurde schon benutzt.")}</p>
      <button className="secondary-button" onClick={start}><RefreshCw size={16} aria-hidden="true" />{t("Neuen Code zeigen")}</button>
    </>}
  </div></div>;
}

/** The address, which breaks before its port where it has to. */
function AddressText({ origin }: { origin: string }) {
  const port = /:\d+$/.exec(origin)?.[0] ?? "";
  return <p className="device-pair-address">{origin.slice(0, origin.length - port.length)}{port && <><wbr />{port}</>}</p>;
}

/** The short code in one line; where that is too narrow, in two halves. */
function CodeText({ code }: { code: string }) {
  const groups = code.split("-"), half = Math.ceil(groups.length / 2), rest = groups.slice(half).join("-");
  return <p className="device-pair-code">{groups.slice(0, half).join("-")}{rest && <>-<wbr />{rest}</>}</p>;
}

export function appleView(step: AppleStep, context: AppleContext): StepView {
  const { status, device, look, win, next } = context;
  if (!status.listening && status.vpn?.listening !== true) return notReadyView(context);
  const onward = { label: t("Weiter"), run: next };
  if (step === "scan") {
    // The address as the pairing link has it (an IPv6 address keeps its brackets).
    let origin: string | null = null;
    try { origin = win.pairing ? new URL(win.pairing.url).origin : null; } catch { origin = null; }
    return {
      id: "scan", title: t("Code scannen"),
      lead: t("Halte die Kamera deines {device}s auf den Code und tippe auf den Link.", { device }),
      picture: <QrPicture win={win} />,
      more: <>
        {status.listening ? <>
          <Note icon={<Wifi size={18} />}>{t("PC und {device} brauchen dasselbe WLAN.", { device })}</Note>
          <Note icon={<LockOpen size={18} />}>{t("Unverschlüsselt im WLAN – nur im eigenen Heimnetz nutzen")}</Note>
        </> : <Note icon={<ShieldCheck size={18} />}>{t("Dein {device} muss dafür mit Tailscale verbunden sein.", { device })}</Note>}
        {origin && <div className="pairing-typed"><p>{t("Oder tippe diese Adresse in Safari ein:")}</p><AddressText origin={origin} /></div>}
      </>,
      next: onward,
    };
  }
  if (step === "home") return {
    id: "home", title: t("Zum Home-Bildschirm"),
    lead: t("So startet EmberDeck wie eine App."),
    picture: <PairScene name="home" kind={look} />,
    more: <ol className="pairing-rows"><HomeStepRows browser={{ way: look === "ipad" ? "top" : "menu", webApp: true }} /></ol>,
    next: onward,
  };
  if (win.state === "used") return compareView({ device, look, again: win.start, againLabel: t("Neuen Code zeigen") });
  if (win.state === "declined" || win.state === "dropped") return refusedView({ device, look, declined: win.state === "declined", next: { label: t("Neuen Code zeigen"), run: win.start } });
  const valid = win.state === "open" && win.codeLeft > 0 && win.pairing, coming = win.state === "starting" || win.state === "closed";
  if (!valid && !coming) return {
    id: "code-over", title: t("QR-Code fotografieren"), symptom: "pairing", alert: true,
    lead: win.state === "failed" ? t("Das hat nicht geklappt.") : t("Der Code ist abgelaufen."),
    picture: <PairScene name="photo" kind={look} problem />,
    more: <p className="pairing-say">{t("Mit einem neuen Code geht es weiter.")}</p>,
    next: { label: t("Neuen Code zeigen"), run: win.start },
  };
  return {
    id: "code", title: t("QR-Code fotografieren"), symptom: "pairing",
    lead: t("Tippe in EmberDeck auf deinem {device} auf „QR-Code fotografieren“.", { device }),
    picture: <QrPicture win={win} photo />,
    more: valid ? <>
      <div className="pairing-code-box">
        <small>{t("Oder tippe dort diesen Code ein:")}</small>
        <CodeText code={valid.code} />
      </div>
      <Wait>{t("Warte auf dein {device} …", { device })}</Wait>
      <Note icon={<ShieldCheck size={18} />}>{t("Zum Schluss öffnet sich am PC ein Fenster. Dort lässt du das Gerät zu.")}</Note>
    </> : <Wait>{t("Der Code kommt …")}</Wait>,
    next: { ...onward, run: () => undefined, ready: false },
  };
}
