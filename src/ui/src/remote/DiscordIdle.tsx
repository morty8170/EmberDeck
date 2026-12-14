// Discord on a phone or tablet outside a call (RemoteWidgets.tsx shows the call itself): read-only and honest – who is
// signed in to Discord on the PC, whether its microphone and sound are on, and that the people in a call appear here
// once the PC joins a voice channel. No switches: muting and joining stay on the PC (the host refuses "discord.action"
// from any device, whatever its rights – it could switch the PC's microphone on). Without a link to Discord it says so.
import { HeadphoneOff, Headphones, Mic, MicOff } from "lucide-react";
import { DiscordLogo } from "../DeckIcons";
import { t } from "../i18n";
import type { DiscordState } from "../types";

export function DiscordIdle({ discord }: { discord: DiscordState | undefined }) {
  const ready = !!discord?.ready;
  const user = ready ? discord?.user : undefined;
  const name = user?.global_name || user?.username || "Discord";
  const audio = ready ? discord?.audio : undefined;
  return <div className="remote-discord discord-idle" data-ready={ready || undefined}>
    <div className="discord-idle-who">
      <span className="discord-idle-avatar">{user?.avatarData ? <img src={user.avatarData} alt="" draggable={false} /> : <DiscordLogo size={20} />}</span>
      <span><strong>{name}</strong><small>{ready ? t("Mit Discord verbunden") : t("Nicht verbunden")}</small></span>
    </div>
    <div className="discord-idle-main" role="note">
      <Headphones size={30} strokeWidth={1.4} aria-hidden="true" />
      <strong>{ready ? t("Kein Gespräch aktiv") : t("Discord ist am PC nicht verbunden.")}</strong>
      <span>{ready ? t("Tritt am PC in Discord einem Sprachkanal bei – dann siehst du hier, wer im Gespräch ist.")
        : discord?.message ? t(discord.message) : t("Die Verbindung richtest du am PC ein.")}</span>
    </div>
    {audio && <ul className="discord-idle-state" aria-label={t("Discord am PC")}>
      <li data-off={audio.mute || undefined}>{audio.mute ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}<span>{audio.mute ? t("Mikro: stumm") : t("Mikro: an")}</span></li>
      <li data-off={audio.deaf || undefined}>{audio.deaf ? <HeadphoneOff aria-hidden="true" /> : <Headphones aria-hidden="true" />}<span>{audio.deaf ? t("Ton: aus") : t("Ton: an")}</span></li>
    </ul>}
  </div>;
}
