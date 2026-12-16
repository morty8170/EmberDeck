// Discord on a phone or tablet outside a call (RemoteWidgets.tsx shows the call itself): read-only and honest – who is
// signed in to Discord on the PC, whether its microphone and sound are on, and that the people in a call appear here
// once the PC joins a voice channel. No switches of its own: the device's Discord buttons, where the device may use
// them, come in through `controls` (in place of the read-only lines). Without a link to Discord it says so. It fits its
// card like everything on the phone page (fitLevel.ts): a smaller card drops the long hint, then the state in the middle,
// then the lines at the bottom and the line under the name – the name and the device's buttons always stay.
import { useRef, type ReactNode, type Ref } from "react";
import { HeadphoneOff, Headphones, Mic, MicOff } from "lucide-react";
import { DiscordLogo } from "../DeckIcons";
import { t } from "../i18n";
import type { DiscordState } from "../types";
import { useFitLevel } from "./fitLevel";

/** Levels (remote.css): everything; the state without its symbol and hint; the bottom lines; the name alone (with the
 * device's buttons, which never go). */
const idleLevels = ["full", "short", "state", "who"] as const;

/** `anchor`: an element of the card for the caller's measurement (DiscordCall's useControlStyle; the name line, always
 * there). */
export function DiscordIdle({ discord, controls, anchor }: { discord: DiscordState | undefined; controls?: ReactNode; anchor?: Ref<HTMLDivElement> }) {
  const box = useRef<HTMLDivElement>(null);
  const ready = !!discord?.ready;
  const user = ready ? discord?.user : undefined;
  const name = user?.global_name || user?.username || "Discord";
  const audio = ready ? discord?.audio : undefined;
  const title = ready ? t("Kein Gespräch aktiv") : t("Discord ist am PC nicht verbunden.");
  const hint = ready ? t("Tritt am PC in Discord einem Sprachkanal bei – dann siehst du hier, wer im Gespräch ist.")
    : discord?.message ? t(discord.message) : t("Die Verbindung richtest du am PC ein.");
  useFitLevel(box, idleLevels, `${name}|${title}|${hint}|${audio?.mute}|${audio?.deaf}|${!!controls}`);
  return <div ref={box} className="remote-discord discord-idle" data-ready={ready || undefined}>
    <div ref={anchor} className="discord-idle-who">
      <span className="discord-idle-avatar">{user?.avatarData ? <img src={user.avatarData} alt="" draggable={false} /> : <DiscordLogo size={20} />}</span>
      <span><strong title={name}>{name}</strong><small>{ready ? t("Mit Discord verbunden") : t("Nicht verbunden")}</small></span>
    </div>
    <div className="discord-idle-main" role="note" title={`${title} ${hint}`}>
      <Headphones size={30} strokeWidth={1.4} aria-hidden="true" />
      <strong>{title}</strong>
      <span>{hint}</span>
    </div>
    {controls ? <div className="remote-call-controls">{controls}</div>
      : audio && <ul className="discord-idle-state" aria-label={t("Discord am PC")}>
        <li data-off={audio.mute || undefined}>{audio.mute ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}<span>{audio.mute ? t("Mikro: stumm") : t("Mikro: an")}</span></li>
        <li data-off={audio.deaf || undefined}>{audio.deaf ? <HeadphoneOff aria-hidden="true" /> : <Headphones aria-hidden="true" />}<span>{audio.deaf ? t("Ton: aus") : t("Ton: an")}</span></li>
      </ul>}
  </div>;
}
