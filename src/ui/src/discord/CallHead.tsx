// The call's own line, the same on the page and in the window: the server's logo, the channel, the server and how many are there, and
// since when. And what stands there without a connection.
import { useEffect, useState, type ReactNode } from "react";
import { DiscordLogo } from "../DeckIcons";
import { hostNow } from "../hostClock";
import { t } from "../i18n";
import { clock } from "../SleepTimer";
import type { DiscordState } from "../types";
import { GuildBadge } from "../widgets/Discord";
import { callName } from "./calls";
import "../locales/en-discord37";
import "./discord.css";

/** Since when the call goes on, counted on the PC's clock; only this line is drawn every second. */
export function CallTime({ since }: { since?: string }) {
  const at = Date.parse(since ?? ""), [, tick] = useState(0);
  useEffect(() => { if (Number.isNaN(at)) return; const timer = window.setInterval(() => tick((n) => n + 1), 1000); return () => window.clearInterval(timer); }, [at]);
  return Number.isNaN(at) ? null : <time className="dc-time" aria-label={t("Dauer des Gesprächs")}>{clock(Math.max(0, Math.floor((hostNow() - at) / 1000)))}</time>;
}
/** A call without a known server has no logo: Discord's own would look like one. */
export const CallLogo = ({ guild }: { guild?: { name: string; icon?: string | null } | null }) => guild ? <span className="dc-server" aria-hidden="true"><GuildBadge name={guild.name} icon={guild.icon} large /></span> : null;
export function CallHead({ call, children }: { call: NonNullable<DiscordState["voice"]>; children?: ReactNode }) {
  const count = t("{n} im Kanal", { n: call.voice_states?.length ?? 0 }), { guild } = call;
  return <header className="dc-head">
    <CallLogo guild={guild} />
    <span className="dc-words"><strong title={callName(call)}>{callName(call)}</strong><small>{guild && <span className="dc-guild">{guild.name}, </span>}{count}</small></span>
    <CallTime since={call.since} />{children}
  </header>;
}
export const Connect = ({ message, ways }: { message?: string; ways?: ReactNode }) => <div className="dc-connect">
  <span className="dc-brand" aria-hidden="true"><DiscordLogo size={44} /></span>
  <h2>{t("Discord nicht verbunden")}</h2>
  <p>{ways ? t("Einmal einrichten, dann siehst du hier, wer spricht, und schaltest Mikro und Ton mit einem Tipp.") : t("Die Verbindung richtest du am PC ein.")}</p>
  {message && <p className="dc-reason">{message}</p>}
  {ways}
</div>;
