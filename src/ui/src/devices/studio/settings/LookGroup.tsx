// "Aussehen" of a device: its design, how large its texts are and what turning it does; the rarer choices behind "Mehr
// anzeigen". The design and the side shown first on the PC belong to the device, everything else to its layout.
import "../../../locales/en-devices35";
import "../../../locales/en-remote-pc";
import type { ReactNode } from "react";
import { useProfile } from "../../../DeckContext";
import { GlassStrengthChoice } from "../../../GlassStrength";
import { controlModes, defaultFontScale, deviceFontScale, deviceIslandOn, islandModes, maxFontScale, minFontScale } from "../../../deviceLayouts";
import { ChoiceChips, Stepper, Toggle } from "../../../dialogs/controls";
import { t, tIn } from "../../../i18n";
import type { ControlMode, DeviceLayout, InterfaceDesign, IslandMode, Orientation, Page } from "../../../types";
import { Choice, Rows } from "./choices";
import { More, Noted, SharedNote } from "./parts";
import type { GroupProps } from "./shared";

const percent = (scale: number) => Math.round(scale * 100);
/** The text size in words, from the normal size of this form. */
function textWord(value: number, form: DeviceLayout["form"]): string {
  const more = value - percent(defaultFontScale[form]);
  return more === 0 ? t("Normal") : more > 0 ? t("{n} % größer", { n: more }) : t("{n} % kleiner", { n: -more });
}
const designNames = (pcShows: boolean) => ({ auto: pcShows ? t("Wie am PC") : t("Standard"), classic: "Classic", glass: "Glass" });

/** "Wie am PC · Text normal". */
export function lookValue({ device, shown, pcShows }: Pick<GroupProps, "device" | "shown" | "pcShows">): string {
  const value = percent(deviceFontScale(shown)), normal = value === percent(defaultFontScale[device.form]);
  return [designNames(pcShows)[device.interfaceDesign ?? "auto"], normal ? t("Text normal") : t("Text {size}", { size: textWord(value, device.form) })].join(" · ");
}

const known = <T extends string>(value: T | undefined, all: readonly T[]): T => (value !== undefined && all.includes(value) ? value : all[0]);

export function LookGroup({ device, shown, pages, pcShows, others, edit }: GroupProps & { pages: readonly Page[] }) {
  const { settings } = useProfile();
  const tablet = device.form === "tablet", names = designNames(pcShows);
  const turning = shown.orientation ?? "auto", control = known<ControlMode>(shown.controlMode, controlModes), island = known<IslandMode>(shown.island, islandModes);
  const { changeLayout, setDevice } = edit;
  const first = { design: tIn("device", "Design"), text: t("Textgröße"), turning: t("Beim Drehen") };
  const designs = [["auto", names.auto], ["classic", names.classic], ["glass", names.glass]] as const;
  const turns = [["auto", t("Automatisch")], ["portrait", t("Hochformat")], ["landscape", t("Querformat")]] as const;
  return <>
    <SharedNote others={others} edit={edit} />
    <Rows names={Object.values(first)} answers={[...designs, ...turns].map(([, answer]) => answer)}>
      <Only shared={others.length > 0}><ChoiceChips<InterfaceDesign | "auto"> label={first.design} value={device.interfaceDesign ?? "auto"} options={designs}
        onChange={(design) => void setDevice({ interfaceDesign: design === "auto" ? null : design })} /></Only>
      <Stepper label={first.text} value={percent(deviceFontScale(shown))} min={percent(minFontScale)} max={percent(maxFontScale)} step={10} format={(value) => textWord(value, device.form)}
        onChange={(value) => { if (value !== undefined) changeLayout((l) => { l.fontScale = value / 100; }); }} />
      <ChoiceChips<Orientation> label={first.turning} value={turning} options={turns} onChange={(orientation) => changeLayout((l) => { l.orientation = orientation; })} />
    </Rows>
    {(device.interfaceDesign ?? settings.interfaceDesign) === "glass" && <GlassStrengthChoice />}
    <More>
      {/* The other half of the same question: which side the PC shows first. Without a choice while the device is locked. */}
      {turning === "auto" && <Only shared={others.length > 0}><Choice<Orientation> label={t("Hier am PC zuerst zeigen")} value={device.preferredOrientation ?? "auto"}
        options={[["auto", t("Wie das Gerät")], ["portrait", t("Hochformat")], ["landscape", t("Querformat")]]}
        onChange={(side) => void setDevice({ preferredOrientation: side === "auto" ? null : side })} /></Only>}
      <Noted note={control === "direct" ? t("Du tippst und ziehst direkt auf Cover, Lampe oder Regler.") : control === "buttons" ? t("Karten zeigen Knöpfe, solange sie hineinpassen.")
        : tablet ? t("Am Tablet zeigen die Karten Knöpfe.") : t("Am Handy tippst und ziehst du direkt auf den Karten.")}>
        <Choice<ControlMode> label={tIn("device", "Bedienung")} value={control} options={[["auto", t("Automatisch")], ["direct", t("Direkt")], ["buttons", t("Knöpfe")]]}
          onChange={(mode) => changeLayout((l) => { l.controlMode = mode; })} />
      </Noted>
      {tablet && <Noted note={deviceIslandOn(shown, settings.audioIsland) ? t("Zeigt oben in der Mitte, was am PC läuft.") : t("Keine Insel: Die Karten beginnen weiter oben.")}>
        <Choice<IslandMode> label={t("Audio-Insel")} value={island} options={[["auto", names.auto], ["on", t("An")], ["off", t("Aus")]]}
          onChange={(next) => changeLayout((l) => { l.island = next; })} />
      </Noted>}
      <Toggle label={t("Automatische Ansichten")} detail={t("Wechselt von selbst zu Spiel, Medien oder Standby. Aus: immer deine Seiten.")}
        checked={shown.autoViews !== false} onChange={(autoViews) => changeLayout((l) => { l.autoViews = autoViews; })} />
      {shown.autoViews !== false && <Choice label={t("Hardware in der Gaming-Ansicht")} value={shown.gamingHardware ?? "numbers"}
        options={[["graph", t("Verlauf")], ["bars", t("Werte & Balken")], ["numbers", t("Zahlenwerte")]] as const}
        onChange={(choice) => changeLayout((l) => { l.gamingHardware = choice; })} />}
      {pages.length > 1 && <Choice<number> label={t("Startseite")} value={Math.min(shown.startPage ?? 0, pages.length - 1)}
        options={pages.map((page, index) => [index, page.name || t("Seite {v}", { v: index + 1 })] as const)}
        onChange={(startPage) => changeLayout((l) => { l.startPage = startPage; })} />}
    </More>
  </>;
}
/** Among settings several devices share: this one belongs to the device alone. */
const Only = ({ shared, children }: { shared: boolean; children: ReactNode }) => (shared ? <Noted note={t("Gilt nur für dieses Gerät.")}>{children}</Noted> : <>{children}</>);
