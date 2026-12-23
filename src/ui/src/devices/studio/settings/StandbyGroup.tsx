// "Standby" of a device: what it shows while nobody uses it, after how long, and which clock.
import "../../../locales/en-devices35";
import "../../../locales/en-remote-pc";
import { Toggle } from "../../../dialogs/controls";
import { t } from "../../../i18n";
import { defaultStandby } from "../../../remote/Standby";
import type { DeviceLayout } from "../../../types";
import { SaverClockPicker, SaverLines, SaverPreview } from "../../SaverOptions";
import { Choice } from "./choices";
import { More, SharedNote } from "./parts";
import type { GroupProps } from "./shared";

type Standby = NonNullable<DeviceLayout["standby"]>;
const choices = [1, 5, 10, 15, 30, 60];

/** "Uhr nach 10 Minuten". */
export function standbyValue(shown: DeviceLayout): string {
  const { saver, saverMinutes: n } = shown.standby ?? defaultStandby;
  if (saver === "off") return t("Dashboard bleibt an");
  if (saver === "clock") return n === 1 ? t("Uhr nach 1 Minute") : t("Uhr nach {n} Minuten", { n });
  return n === 1 ? t("Schwarz nach 1 Minute") : t("Schwarz nach {n} Minuten", { n });
}

/** `stageShowsSaver`: the picture of the device beside the settings shows the saver itself, so none is needed here. */
export function StandbyGroup({ device, shown, others, edit, stageShowsSaver }: GroupProps & { stageShowsSaver: boolean }) {
  const standby = shown.standby ?? defaultStandby, clock = standby.saver === "clock";
  const change = (next: Partial<Standby>) => edit.changeLayout((l) => {
    const all: Standby = { ...(l.standby ?? defaultStandby), ...next };
    // The clock's design and lines are written only when chosen: "Nur Uhrzeit" and lines that are off leave no field.
    for (const key of ["clockDesign", "infoDate", "infoWeather", "infoCalendar"] as const) if (all[key] === undefined || all[key] === false) delete all[key];
    l.standby = all;
  });
  // A time set another way stays among the choices.
  const minutes = choices.includes(standby.saverMinutes) ? choices : [...choices, standby.saverMinutes].sort((a, b) => a - b);
  const care = <>
    <Toggle label={t("Nacht abdunkeln")} detail={t("Von 22 bis 7 Uhr dunkler.")} checked={standby.dimNight} onChange={(dimNight) => change({ dimNight })} />
    <Toggle label={t("Pixelverschiebung")} detail={t("Verschiebt den Inhalt jede Minute um wenige Pixel, gegen Einbrennen.")} checked={standby.shift} onChange={(shift) => change({ shift })} />
  </>;
  return <>
    <SharedNote others={others} edit={edit} />
    <Choice<Standby["saver"]> label={t("Wenn es gerade niemand benutzt")} value={standby.saver}
      options={[["off", t("Dashboard")], ["clock", t("Uhr")], ["black", t("Schwarz")]]} onChange={(saver) => change({ saver })} />
    {standby.saver !== "off" && <Choice<number> label={t("Nach so vielen Minuten")} value={standby.saverMinutes} columns={minutes.length}
      options={minutes.map((n) => [n, `${n}`] as const)} onChange={(saverMinutes) => change({ saverMinutes })} />}
    {clock ? <>
      <SaverClockPicker value={standby.clockDesign} title={t("Uhr")} onChange={(clockDesign) => change({ clockDesign })} />
      {!stageShowsSaver && <SaverPreview standby={standby} scopes={device.scopes} screen={device.viewport ?? (device.form === "tablet" ? { w: 820, h: 1180 } : { w: 390, h: 844 })} />}
      <More><div className="device-settings-lines"><SaverLines standby={standby} scopes={device.scopes} onChange={change} /></div>{care}</More>
    </> : <div className="device-settings-lines">{care}</div>}
  </>;
}
