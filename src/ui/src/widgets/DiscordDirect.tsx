// Reference of the direct controls (lane L9a, "Das Ding selbst ist der Knopf"): on a phone or tablet whose Discord card
// uses the direct controls (widgets/direct/controlStyle.ts), the own avatar is the microphone switch of the PC's Discord –
// tap: muted, tap again: on. It is a real toggle button over the avatar (44 px at least, aria-pressed, its name says
// whose microphone), flips at once and the pushed Discord state confirms or corrects it, like the buttons of
// remote/DiscordControls.tsx. It needs the right "Discord bedienen" (and "Bedienen"); without it a tap says where on the
// PC that right is switched on, instead of sending (RefusalTextContext, ruling R43). The preview shows it but never
// sends. The first time, a one-time hint takes the place of the head line's member count (DiscordSelfHint) – never over
// the people – until the own avatar or the hint is tapped. Loaded only where it is used (VoiceGrid in Discord.tsx loads
// it lazily; the device's card head imports DiscordSelfHint), so the PC's panel never loads this file.
//
// The rest of the Discord card's direct controls (tapping another person, "+N" with the sheet, the red leave button,
// the sound switch, favourites as chips) is lane L9's Discord part; widgets/direct/README.md shows how they build on this.
import { useContext, useEffect, useState, type ReactNode } from "react";
import { HeadphoneOff, MicOff } from "lucide-react";
import { useDeckActions, useSnapshotOf } from "../DeckContext";
import { t } from "../i18n";
import type { LinkState } from "../remote/remoteLink";
import { useLinkState } from "../remote/useLink";
import { hostRole } from "../transport";
import { RefusalTextContext } from "../widgetContext";
import { dismissHint, HintChip, useOnceHint } from "./direct/OnceHint";
import { useDirectGesture } from "./direct/useDirectGesture";
import "./discordDirect.css";

/** The one-time hint of this control. */
export const DISCORD_SELF_HINT = "discord-self";

/** Whether this device may switch the PC's Discord: the right "Discord bedienen" with "Bedienen" or more. */
const mayControlDiscord = (link: LinkState | null) => link?.discordControl === true && (link.tier === "control" || link.tier === "launch");

/** The PC's own Discord microphone from a device: whether the device may switch it, its state (flipped at once) and the
 * switch. */
export function useDiscordSelfMute() {
  const link = useLinkState();
  const allowed = mayControlDiscord(link);
  const { discord } = useSnapshotOf("discord");
  const { run, toast } = useDeckActions();
  const refusal = useContext(RefusalTextContext);
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const pushed = discord?.audio?.mute;
  useEffect(() => { setOptimistic(null); }, [pushed]);
  const muted = optimistic ?? pushed ?? false;
  const toggle = async () => {
    // Without the right: the way to it, never a command the host would refuse.
    if (!allowed) { toast(refusal?.("discord.action") ?? t("Für dieses Gerät nicht freigegeben.")); return; }
    dismissHint(DISCORD_SELF_HINT);
    // The device centre's preview shows the control but never acts on the PC.
    if (hostRole() !== "remote") return;
    setOptimistic(!muted);
    if ((await run("discord.action", { action: "mute" })) === undefined) setOptimistic(null);
  };
  return { allowed, muted, deaf: discord?.audio?.deaf === true, toggle };
}

/** The toggle over the own avatar (rendered inside VoiceGrid's .voice-avatar; it draws the state badge itself). */
export function SelfMuteButton({ name }: { name: string }) {
  const self = useDiscordSelfMute();
  const g = useDirectGesture({ onTap: () => void self.toggle(), label: t("Mikro stumm – {name} (du)", { name }) });
  return <button className="direct-self" aria-pressed={self.muted} data-muted={self.muted || undefined} title={t("Mikro stumm – {name} (du)", { name })}
    {...g.surface} {...g.button}>
    {(self.muted || self.deaf) && <span className="voice-badge" aria-hidden="true">{self.deaf ? <HeadphoneOff size={13} /> : <MicOff size={13} />}</span>}
  </button>;
}

/** The slot of the card's head line that says how many are in the call (`children`, e.g. "· 8"): while the one-time
 * hint is due – direct controls (`direct`, from useControlStyle) and the right "Discord bedienen" – the hint chip
 * stands there instead, until it or the own avatar is tapped. It never lies over the people. */
export function DiscordSelfHint({ direct, children }: { direct: boolean; children: ReactNode }) {
  const link = useLinkState();
  const hint = useOnceHint(DISCORD_SELF_HINT, direct && mayControlDiscord(link));
  return hint.visible ? <HintChip text={t("Tippe auf dich, um dein Mikrofon stummzuschalten.")} onDismiss={hint.dismiss} /> : <>{children}</>;
}
