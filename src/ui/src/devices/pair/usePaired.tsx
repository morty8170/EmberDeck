// The last step of the pairing dialog: the new device is in the list. It gets its name and what it starts with – the pages
// of a device that has its own (taken over as a copy, devices/useArrangement.ts), or a fresh start, which is what the PC
// shows. The choice counts once, when the person goes on to design the device or closes the dialog.
import "../../locales/en-app-pc";
import "../../locales/en-pair35";
import "../../locales/en-remote-pc";
import "../../locales/en-devices35";
import { useEffect, useRef, useState } from "react";
import { Monitor, Router, Sparkles, Unplug } from "lucide-react";
import type { RemoteDeviceInfo, RemoteStatus } from "../../commands";
import { useProfile } from "../../DeckContext";
import { evenRow } from "../../evenRow";
import { t } from "../../i18n";
import { useRadioGroup } from "../../radioGroup";
import type { DeviceLayout } from "../../types";
import { deviceKind, type DeviceKind } from "../deviceKind";
import { layoutOfDevice, useDeviceEdit } from "../deviceLayoutEdit";
import { DeviceSign } from "../DeviceSign";
import { NameField } from "../NameField";
import { rightsSummary } from "../RightsPart";
import { useArrangement } from "../useArrangement";
import { recognisedName } from "./kinds";
import { PairScene } from "./PairScene";
import { Note, Whole, type StepView } from "./view";

/** How long the way into the new device waits for the host to give it the pages just taken over. */
const ASSIGN_MS = 1500;
const FRESH = "";
/** Names stay in one piece ("Küchen-Tablet"); one that is too long for that breaks at its hyphens: counted as words. */
const breakable = (name: string) => name.replace(/\S{23,}/g, (word) => word.replace(/-(?=\S)/g, "- "));
interface Source { layout: DeviceLayout; form: RemoteDeviceInfo["form"]; kind: DeviceKind; name: string }

export function usePaired({ device, status, take, android, onSetUp, finish }: {
  /** Null while no new device has come. */
  device: RemoteDeviceInfo | null;
  status: RemoteStatus | null; take: (status: RemoteStatus | undefined) => unknown;
  /** Paired over the cable. */
  android: boolean;
  onSetUp: (id: string) => void;
  /** The frame goes on with steps of its own and asks there what the device starts with: what the main button says. */
  finish?: string;
}) {
  const profile = useProfile();
  const devices = status?.devices ?? [];
  const edit = useDeviceEdit(device, devices, take);
  const pcShows = status?.usage !== "devices";
  const { copyFrom } = useArrangement({ form: device?.form ?? "phone", layout: edit.layout, edit, pcShows });
  // The pages the person chose for it in the Windows dialog, before it came here: they stay.
  const [given, setGiven] = useState<{ id: string; layout: DeviceLayout | null } | null>(null);
  if (device && given?.id !== device.id) setGiven({ id: device.id, layout: layoutOfDevice(profile, device) });

  // Devices with pages of their own; several that share them are one choice.
  const sources = new Map<string, Source>();
  if (device && !given?.layout && !finish) for (const other of devices) {
    const own = other.id === device.id ? null : layoutOfDevice(profile, other);
    if (own?.mode === "custom" && !sources.has(own.id)) sources.set(own.id, { layout: own, form: other.form, kind: deviceKind(other), name: other.name });
  }
  const [choice, setChoice] = useState(FRESH);
  const chosen = sources.get(choice);
  const options = [FRESH, ...sources.keys()];
  const radios = useRadioGroup(options, chosen ? choice : FRESH);

  const applied = useRef(false);
  const apply = () => {
    if (applied.current || !chosen) return;
    applied.current = true;
    copyFrom(chosen.layout, chosen.name);
  };
  // On to the new device once it has its pages, so the window that opens shows them at once.
  const [leaving, setLeaving] = useState<string | null>(null);
  const settled = !!device && (!chosen || device.layoutId !== (given?.layout?.id ?? null));
  const go = useRef(onSetUp);
  go.current = onSetUp;
  useEffect(() => {
    if (!leaving) return;
    if (settled) { go.current(leaving); return; }
    const timer = window.setTimeout(() => go.current(leaving), ASSIGN_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, settled]);
  const design = () => { if (!device || leaving) return; apply(); setLeaving(device.id); };

  if (!device) return { view: null, apply };
  const fresh = pcShows ? t("Wie am PC") : t("Standardseiten");
  const names = [fresh, ...[...sources.values()].map(({ name }) => t("Wie {name}", { name }))];
  const view: StepView = {
    id: "done", title: t("Verbunden"),
    lead: t("„{name}“ ist gekoppelt.", { name: device.name }),
    picture: <PairScene name="done" kind={deviceKind(device)} tight />,
    more: <div className="device-pair-done">
      <p className="pairing-note"><span>{t("Erkannt: {form}", { form: recognisedName(device) })} · {rightsSummary(device)}</span></p>
      <NameField key={device.id} name={device.name} onSave={(name) => void edit.setDevice({ name })} />
      {finish ? null : given?.layout ? <Note icon={<Sparkles size={18} />}>{t("Es startet mit den Seiten aus „{name}“.", { name: given.layout.name })}</Note>
        : sources.size ? <div className="field">
          <span className="field-label">{t("Womit soll es anfangen?")}</span>
          <div className="pairing-start even-row" role="radiogroup" aria-label={t("Womit soll es anfangen?")} style={evenRow(names.map(breakable))} onKeyDown={radios.onKeyDown}>
            {options.map((id, i) => {
              const source = sources.get(id), active = (chosen ? choice : FRESH) === id;
              return <button key={id} role="radio" aria-checked={active} className={active ? "active" : ""} tabIndex={radios.tabIndex(i)} onClick={() => setChoice(id)}>
                <span className="pairing-start-in"><span aria-hidden="true">{source ? <DeviceSign form={source.form} kind={source.kind} size={28} /> : <Monitor size={26} />}</span><span><Whole text={names[i]} /></span></span></button>;
            })}
          </div>
        </div>
        : <Note icon={<Sparkles size={18} />}>{pcShows ? t("Es zeigt zuerst dasselbe wie dein PC. Danach gestaltest du es, wie du magst.") : t("Es startet mit den Standardseiten. Danach gestaltest du es, wie du magst.")}</Note>}
      {android && <Note icon={<Unplug size={18} />}>{status?.listening && !device.appAddressOld ? t("Du kannst das Kabel abziehen und USB-Debugging ausschalten.")
        : t("Ohne Kabel läuft die App, sobald das Heimnetz bereit ist.")}</Note>}
      {!android && !finish && <Note icon={<Router size={18} />}>{t("Tipp: Gib dem PC im Router eine feste Adresse. Dann findet ihn das Gerät immer.")}</Note>}
    </div>,
    next: { label: finish ?? t("Jetzt gestalten"), run: design, busy: !!leaving, ready: !leaving },
  };
  return { view, apply };
}
