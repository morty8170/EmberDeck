// Pairing a phone or tablet, one step after the other: first the question which device it is, then its own way – an iPhone or
// iPad over the Wi-Fi (appleViews.tsx), an Android device through the app over the USB cable (androidViews.tsx) – and at
// the end its name and its first pages (usePaired.tsx). The hook knows where the person is and what the host says; PairPane
// draws it, in the pairing dialog (devices/PairDialog.tsx) or wherever a frame of its own is around it. A frame that asks
// for the device itself (the first setup) gives it here (`kind`): then its way starts at once.
// A step goes on by itself only when what it waits for comes true. Going back always works: inside a way nothing ends, back
// to the question ends an open pairing window.
import "../../locales/en-pair35";
import "../../locales/en-remote-pc";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { TabletSmartphone } from "lucide-react";
import type { RemoteDeviceInfo, RemoteStatus } from "../../commands";
import { useDeckActions } from "../../DeckContext";
import { RemoveAppQuestion, useUsbApp } from "../../dialogs/RemoteUsbApp";
import { deviceOnCable, useCable, type CableDevice } from "../../dialogs/usbAssistant";
import { t } from "../../i18n";
import { openSettingsTab } from "../../IntegrationGuide";
import { isAppClient } from "../appCodes";
import { deviceKind, type DeviceKind } from "../deviceKind";
import { DeviceSign } from "../DeviceSign";
import { switchedOff } from "../statusLine";
import { androidView, type AndroidStep } from "./androidViews";
import { appleView, type AppleStep } from "./appleViews";
import { KindStep } from "./KindStep";
import { isApple, kindForm, kindName, kindNoun, recognisedName, type Kind } from "./kinds";
import { useTurnOn } from "./turnOn";
import { usePaired } from "./usePaired";
import { usePairWindow } from "./usePairWindow";
import type { PairView, Repair, StepView } from "./view";

type Step = AppleStep | AndroidStep;
/** A phone's adb connection drops for a moment while Android switches the cable's mode: only longer than this it is off. */
const SLIPPED_MS = 2000;
const NONE: ReadonlySet<string> = new Set();
const place = (kind: Kind, n: number, count: number) => t("{device}, Schritt {n} von {count}", { device: kindName(kind), n, count });

/** The PC's status as the frame has it (devices/useRemoteStatus.ts, or the setup's own hook). */
export interface PairRemote {
  status: RemoteStatus | null;
  /** It could not be read. */
  failed?: boolean;
  /** Takes the status a command answered with. */
  take: (status: RemoteStatus | undefined) => unknown;
  /** Reads it again; without one the steps ask the host themselves. */
  read?: () => Promise<void>;
}
export interface Pairing extends PairView {
  /** Ends what is under way; a paired device keeps what was chosen for it. Not needed when the frame just goes away. */
  close: () => void;
  /** A question of the steps' own, over the frame. */
  question: ReactNode;
  /** The device just paired, once it is in the PC's list. */
  paired: RemoteDeviceInfo | null;
  /** Which device it is; null until that is said. */
  kind: Kind | null;
}

export function usePairing({ remote, onSetUp, onLeave, kind: given, pairedId, repair: ownRepair, finish }: {
  remote: PairRemote;
  /** Paired: on to designing this device. */
  onSetUp: (id: string) => void;
  /** The way out leads somewhere else (the settings): the frame closes. */
  onLeave?: () => void;
  /** Chosen by the frame itself: its way starts at once (Android: with USB debugging, or right at what is missing when it
   * hangs on the cable already). Going back from the first step is the frame's own then (`back` is null). */
  kind?: Kind;
  /** Paired already in this frame (gone back to it): the last step shows at once. */
  pairedId?: string | null;
  /** Where the frame puts the PC's network right, instead of the settings. */
  repair?: { label: string; run: () => void };
  /** The frame goes on after the pairing and asks itself what the device starts with: the last main button's name. */
  finish?: string;
}): Pairing {
  const { run } = useDeckActions();
  const { status, failed = false, take } = remote;
  const latest = useRef(remote);
  latest.current = remote;
  const read = useCallback(async () => {
    const { read: own, take: takeNow } = latest.current;
    if (own) await own(); else takeNow(await run("remote.status", {}, { quiet: true }));
  }, [run]);
  const leadId = useId();
  // The devices paired before: a new one in the list is the device just paired.
  const [known, setKnown] = useState<ReadonlySet<string> | null>(null);
  if (status && !known) setKnown(new Set(status.devices.map((d) => d.id)));
  const paired: RemoteDeviceInfo | null = (status && known && status.devices.find((d) => d.id === pairedId || !known.has(d.id))) || null;

  const [kind, setKind] = useState<Kind | null>(null);
  const [last, setLast] = useState<Kind | null>(null);
  const [step, setStep] = useState<Step>("scan");
  // Chosen as the phone on the cable: it has USB debugging on already, so that step is no part of its way.
  const [fromCable, setFromCable] = useState(false);
  const apple = !!kind && isApple(kind), android = !!kind && !apple;
  const win = usePairWindow({ status, take, wanted: apple && !!status && (status.listening || status.vpn?.listening === true), paired: !!paired });

  // ---- The cable: Google's tool, the phone, its app ----
  const usb = status?.usb;
  const cable = useCable(status, android && step === "cable");
  const toolOk = cable.running && cable.toolReady;
  // Switched off, the PC names no reason for the cable: it just does not look for a phone.
  const toolMissing = !!status && !!usb && (switchedOff(status) || !usb.enabled || (!usb.listening && usb.reason !== null) || (usb.adb !== "ok" && usb.adb !== "unknown"));
  // Once the PC needed something, that step stays part of the way (the count never shrinks).
  const [withTool, setWithTool] = useState(false);
  if (android && toolMissing && !withTool) setWithTool(true);
  // The phone the app goes on: the one picked, else the only one there. With several on the cable – also one that still has
  // to allow the PC – only the person knows which one is meant, so nothing goes on any of them before that is said.
  const [picked, setPicked] = useState<string | null>(null);
  const only = cable.onCable.length === 1 ? cable.ready[0] ?? null : null;
  const found = picked ? cable.ready.find((d) => d.serial === picked) ?? null : only;
  const [held, setHeld] = useState<CableDevice | null>(null);
  if (found && found !== held) setHeld(found);
  const phone = found ?? (step === "app" && held?.serial === picked ? held : null);
  const [slipped, setSlipped] = useState(false);
  // Every phone on the cable whose app is connected is paired: only one more than those is a new one.
  const { done: onCable, browser, apps } = deviceOnCable(status?.devices ?? [], known ?? NONE);
  const already = onCable && known?.has(onCable.id) && apps >= cable.onCable.length ? onCable : null;
  // Forgotten: a paired one, beside which another may be plugged in, and one taken off while the step asks for the cable.
  if (android && picked && (step === "app" ? already : step === "cable" && !found && !slipped)) setPicked(null);
  const app = useUsbApp({
    take, serial: android && step === "app" && !already && !paired ? phone?.serial ?? null : null, app: phone?.app, done: !!paired || !!already,
    browserDevice: browser?.name, opened: phone && usb?.opened?.serial === phone.serial ? usb.opened : null, onOpened: win.adopt,
  });
  const [askReplace, setAskReplace] = useState(false);

  /** On to the first step of the cable's way that still has something to do: to the app only with the phone that is meant.
   * From there on it is this one, whatever else hangs on the cable. */
  const goOn = (chosen = found) => {
    if (!toolMissing && chosen) { setPicked(chosen.serial); setSlipped(false); }
    setStep(toolMissing ? "tool" : chosen ? "app" : "cable");
  };
  // On by itself, when what a step waits for came true just now (going back to a finished step stays there).
  const facts = { toolOk, plugged: cable.onCable.length > 0, ready: cable.ready.map((d) => d.serial) };
  const before = useRef(facts);
  useEffect(() => {
    const was = before.current;
    before.current = facts;
    if (!android || paired) return;
    if (step === "debug" && facts.plugged && !was.plugged) goOn();
    else if (step === "tool" && facts.toolOk && !was.toolOk) goOn();
    else if (step === "cable" && found && !was.ready.includes(found.serial)) goOn();
    else if ((step === "cable" || step === "app") && toolMissing) setStep("tool");
    // Another phone came beside the paired one: which one is it?
    else if (step === "app" && !picked && !found && !already) setStep("cable");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [android, !!paired, step, toolMissing, facts.toolOk, facts.plugged, facts.ready.join(), found?.serial, picked, !!already]);
  const lost = android && step === "app" && !!picked && !found && !paired;
  useEffect(() => {
    if (!lost) return;
    const timer = window.setTimeout(() => { setSlipped(true); setStep("cable"); }, SLIPPED_MS);
    return () => window.clearTimeout(timer);
  }, [lost]);
  // A device used the code while the person was still reading an earlier step: on to the number.
  const used = win.state === "used" || win.state === "declined" || win.state === "dropped";
  useEffect(() => { if (used) setStep((now) => (now === "scan" || now === "home" ? "code" : now)); }, [used]);

  // The phone's own page says which screen it shows: on to the same one, once per word and never back.
  const phoneAt = apple && win.state === "open" ? status?.pairingStep ?? null : null;
  useEffect(() => {
    if (phoneAt === "home") setStep((now) => (now === "scan" ? "home" : now));
    else if (phoneAt === "code") setStep((now) => (now === "scan" || now === "home" ? "code" : now));
  }, [phoneAt]);

  const choose = (next: Kind, plugged = false) => {
    setKind(next); setLast(next); setFromCable(plugged); setWithTool(false); setSlipped(false); setPicked(null);
    // A phone on the cable has USB debugging on already.
    if (!isApple(next) && cable.onCable.length) goOn(only);
    else setStep(isApple(next) ? "scan" : "debug");
  };
  const [taken, setTaken] = useState<Kind | undefined>(undefined);
  if (given && given !== taken) { setTaken(given); choose(given); }
  // The frame turned from an iPhone to an Android device: the QR code's window is over.
  const { cancel } = win;
  const way = useRef(given);
  useEffect(() => {
    if (way.current && isApple(way.current) && !(given && isApple(given))) cancel();
    way.current = given;
  }, [given, cancel]);
  const path: Step[] = !kind ? [] : apple ? ["scan", "home", "code"]
    : [...(fromCable ? [] : ["debug" as const]), ...(withTool ? ["tool" as const] : []), "cable", "app"];
  const at = Math.max(0, path.indexOf(step));

  // A frame with a way of its own to put the PC right (the first setup) keeps it.
  const here = useTurnOn(status, take), turnOn = ownRepair ? null : here;
  const [allowing, setAllowing] = useState(false);
  const allow = () => { setAllowing(true); void run("remote.firewall", { action: "add" }).then((next) => { take(next); setAllowing(false); }); };

  // It has a cable to unplug only when it has the app: it says so itself, or it came just now on this way.
  const cabled = isAppClient(paired?.lastClient) || (android && !!paired && !known?.has(paired.id));
  const { view: done, apply } = usePaired({ device: paired, status, take, android: cabled, onSetUp, finish });
  const close = () => { apply(); win.cancel(); };
  const repair: Repair = ownRepair ? { ...ownRepair, settings: false }
    : { label: t("Einstellungen öffnen"), run: () => { openSettingsTab("remote"); close(); onLeave?.(); }, settings: true };
  const [brand, setBrand] = useState("samsung");
  const question = askReplace ? <RemoveAppQuestion onCancel={() => setAskReplace(false)} onConfirm={() => { setAskReplace(false); void app.remove(); }} /> : null;
  const shared = { close, question, paired, leadId, kind };

  // Which phone hangs on the cable without being connected through its app: the short way to it.
  const waitingPhones = cable.onCable.length > apps ? cable.onCable : [];
  if (done && paired) return {
    ...shared, ...done, icon: <DeviceSign form={paired.form} kind={deviceKind(paired)} size={28} />, back: null, help: null,
    subtitle: kind ? place(kind, path.length + 1, path.length + 1) : recognisedName(paired), progress: kind && { step: path.length + 1, of: path.length + 1 },
  };
  if (!kind) return {
    ...shared, id: "kind", icon: <TabletSmartphone size={24} />, title: t("Gerät koppeln"), subtitle: t("Welches Gerät möchtest du nutzen?"), lead: "", picture: null,
    progress: null, back: null, next: null, help: null,
    more: <KindStep last={last} onChoose={choose} unread={failed && !status} onRead={() => void read()} onPlugged={() => choose("android", true)} phone={waitingPhones.length ? (waitingPhones.length === 1 && waitingPhones[0].model) || "" : null} />,
  };

  const device = kindNoun(kind), form = kindForm(kind), look: DeviceKind = kind === "android" ? form : kind;
  let shown: StepView;
  if (!status) shown = {
    id: "unread", title: failed ? t("Dein PC ist noch nicht bereit") : t("Gerät koppeln"), picture: null, alert: failed,
    lead: failed ? t("Der Stand von Handy & Tablet ließ sich nicht lesen.") : t("Der Stand von Handy & Tablet wird gelesen …"),
    next: failed ? { label: t("Erneut lesen"), run: () => void read() } : { label: t("Weiter"), run: () => undefined, ready: false },
  };
  else if (apple) shown = appleView(step as AppleStep, { status, device, look, win, next: () => setStep(path[at + 1]), repair, turnOn, allow, allowing });
  else shown = androidView(step as AndroidStep, {
    status, device, look, tablet: form === "tablet", either: kind === "android", cable, app, phone, slipped, browserName: browser?.name, already, brand, repair, turnOn, onSetUp,
    onPick: setPicked, onBrand: setBrand, onReplace: () => setAskReplace(true),
    next: () => goOn(),
    usb: (enabled) => void run("remote.usb", { enabled }).then(take), tool: (command) => void run(command).then(take),
  });
  const of = path.length + 1;
  return {
    ...shared, ...shown, progress: { step: at + 1, of }, icon: <DeviceSign form={form} kind={look} size={28} />, subtitle: place(kind, at + 1, of),
    back: at > 0 ? () => setStep(path[at - 1]) : given ? null : () => { win.cancel(); setKind(null); },
    help: { symptom: shown.symptom, device: kind === "iphone" || kind === "ipad" ? kind : "android", via: apple ? "wlan" : "usb", onShowUsb: apple ? undefined : () => goOn() },
  };
}
