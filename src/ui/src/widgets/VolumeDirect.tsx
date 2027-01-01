// The volume card of a phone or tablet and the volume tile of its PC controls: the fader (VolumeFader.tsx) from the smallest size to
// the whole page. Pull on it for the volume, tap it to mute, hold it for the mixer – which also has a button of its own wherever
// there is room for one, and is always there for keyboards and screen readers. Only who asked for buttons („Knöpfe wie am PC“)
// has visible ones instead of the tap: −, mute, + and the mixer.
import { useRef, useState } from "react";
import { LockKeyhole, Volume2, VolumeX } from "lucide-react";
import { useProfile } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { t } from "../i18n";
import { mixerSelection } from "../mixer";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import { hostRole } from "../transport";
import { useLevelStyle } from "./audioLevel";
import { DeckTile } from "./Controls";
import { DeviceEmpty } from "./direct/DeviceEmpty";
import { dismissHint, HintChip, useOnceHint } from "./direct/OnceHint";
import { noAudioState, noAudioYet, useFirstAudio } from "./firstAudio";
import { MixerSheet } from "./MixerDirect";
import { useDirectGuard } from "./pcDirect";
import { useInSheet } from "./sheet/WidgetSheet";
import { useOutput, VolumeFader } from "./VolumeFader";

/** The one-time hint of the card. */
export const VOLUME_HINT = "volume-card";
/** The card with its buttons: symbol and name and a row of three (CSS px at text size 1). */
const normalSize = { width: 172, height: 120 };
/** A small card keeps its tap for the sound: the mixer's button stands in its corner only from this size on (px). */
const CORNER = 150;

function useMixerSheet(onOpen?: () => void) {
  const profile = useProfile(), mixer = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false);
  return { mixer, show: onOpen ?? (() => setOpen(true)),
    sheet: open && <MixerSheet selection={mixerSelection(allPages(profile).flatMap((page) => page.widgets), [], null)} returnFocus={mixer} onClose={() => setOpen(false)} /> };
}

export function VolumeCard() {
  const root = useRef<HTMLDivElement>(null), style = useLevelStyle("volume", root, normalSize), buttons = style.buttons && style.asked, output = useOutput(), wait = useFirstAudio(), mayControl = useMayControl();
  const { mixer, show, sheet } = useMixerSheet(), hint = useOnceHint(VOLUME_HINT, !!output && mayControl && !buttons);
  return <>
    {output || wait === "quiet" ? <VolumeFader root={root} onMixer={show} mixer={mixer} asked={buttons} corner={CORNER} onHold={show} onChanged={() => dismissHint(VOLUME_HINT)}
      hint={hint.visible && <HintChip short={t("Ziehen oder tippen")} text={t("Ziehen stellt die Lautstärke ein, Tippen schaltet stumm, Halten öffnet den Mixer.")} onDismiss={hint.dismiss} />}>
      {output && !mayControl && <LockKeyhole className="level-lock" role="img" aria-label={t("Nur ansehen")} />}
    </VolumeFader> : <DeviceEmpty icon={wait ? Volume2 : VolumeX} title={wait ? noAudioYet() : t("Kein Gerät")} detail={wait ? undefined : t("Kein aktives Ausgabegerät.")} />}
    {sheet}
  </>;
}

/** One of the tiles of the PC controls. In a sheet it lies: the sheet itself scrolls up and down. */
export function VolumeDeviceTile({ onOpen }: { onOpen?: () => void }) {
  const output = useOutput(), wait = useFirstAudio(), lying = useInSheet(), { mixer, show, sheet } = useMixerSheet(onOpen);
  const [first, ...shorter] = noAudioState(wait), guard = useDirectGuard(), hint = useControlHint();
  // As every tile of this card: a device whose rights are not known yet has none.
  const refusal = hostRole() === "remote" && !guard.may("control") ? hint : undefined;
  return <>
    {output || wait === "quiet" ? <VolumeFader tile lying={lying} onMixer={show} mixer={mixer} onHold={show} refusal={refusal} />
      : <DeckTile icon={wait ? Volume2 : VolumeX} title={t("Lautstärke")} short={[t("Audio")]} state={wait ? first : t("Kein Gerät")} shortState={wait ? shorter : [t("Fehlt")]} onClick={show} />}
    {sheet}
  </>;
}
