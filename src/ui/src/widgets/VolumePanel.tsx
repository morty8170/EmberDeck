// The volume card of the PC and the volume tile of its PC controls: the fader (VolumeFader.tsx), whose button opens the large mixer.
import { Volume2, VolumeX } from "lucide-react";
import { t } from "../i18n";
import { DeckTile } from "./Controls";
import { noAudioState, useFirstAudio } from "./firstAudio";
import { useOutput, VolumeFader } from "./VolumeFader";

/** `held`: the person gave the card's long press something of its own to do (Grid.tsx). */
export function VolumePanel({ onOpen, tile, held }: { onOpen?: () => void; tile?: boolean; held?: boolean }) {
  const output = useOutput(), wait = useFirstAudio();
  // Nothing to set, as every other tile says it; the mixer behind it has the devices.
  if (!output && wait !== "quiet") return <DeckTile solo={!tile} icon={wait ? Volume2 : VolumeX} title={t("Lautstärke")} short={[t("Audio")]} state={wait ? noAudioState(wait)[0] : t("Kein Gerät")} disabled={!onOpen} onClick={() => onOpen?.()} />;
  return <VolumeFader tile={tile} onMixer={() => onOpen?.()} onHold={held ? undefined : onOpen} />;
}
