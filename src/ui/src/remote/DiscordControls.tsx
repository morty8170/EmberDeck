// The Discord buttons of a phone or tablet with the right "Discord bedienen" (Android app plan E10, lane L8b; ruling R4):
// the PC's microphone and sound, leaving the call, and joining one of the voice channels the PC saved as favourites. The
// host allows exactly these (a fixed list, RemoteCommands.Launch.cs) and shows a notice on the PC for each – they can
// switch the PC's microphone on, which is what this right allows. Without the right (or below "Bedienen") nothing shows:
// the card stays read-only (RemoteWidgets.tsx, DiscordIdle.tsx). A refusal is said by the deck's run with the way to the
// right (DeckContext.tsx, R43). Buttons a finger can hit (44 px; Safari on iPhone and iPad too). The device centre's
// preview shows the switches but never sends and has no favourites.
import { useEffect, useState } from "react";
import { HeadphoneOff, Headphones, Mic, MicOff, PhoneOff, Star } from "lucide-react";
import type { DiscordFavorite } from "../commands";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { hostRole } from "../transport";
import type { DiscordState } from "../types";
import "../locales/en-direct-l9d";
import "./discordControls.css";
import { useLinkState } from "./useLink";

/** At most this many favourites to join (one row on a phone's card). */
const shownFavorites = 3;

export function DiscordControls({ discord }: { discord: DiscordState | undefined }) {
  const link = useLinkState();
  const allowed = link?.discordControl === true && (link.tier === "control" || link.tier === "launch");
  const ready = !!discord?.ready;
  const inCall = ready && !!discord?.voice?.id;
  const { run } = useDeckActions();
  const [busy, setBusy] = useState(false);
  // "failed": the PC did not answer – said as such, never as "no favourites" (a tap reads them again).
  const [favorites, setFavorites] = useState<DiscordFavorite[] | null | "failed">(null);
  const [attempt, setAttempt] = useState(0);
  // Flipped at once, the pushed Discord state confirms or corrects it (as on the PC).
  const [optimistic, setOptimistic] = useState<{ mute?: boolean; deaf?: boolean } | null>(null);
  useEffect(() => { setOptimistic(null); }, [discord?.audio?.mute, discord?.audio?.deaf]);
  useEffect(() => {
    if (!allowed || !ready || inCall || hostRole() !== "remote") return;
    let live = true;
    void run("discord.action", { action: "favorites" }, { quiet: true })
      .then((answer) => { if (live) setFavorites(Array.isArray(answer?.channels) ? answer.channels : "failed"); });
    return () => { live = false; };
  }, [allowed, ready, inCall, run, attempt]);
  if (!allowed || !ready) return null;
  const audio = discord?.audio && { ...discord.audio, ...optimistic };
  const act = async (action: "mute" | "deafen" | "leave" | "join", id?: string) => {
    if (hostRole() !== "remote" || busy) return;
    if (action === "mute" && audio) setOptimistic((o) => ({ ...o, mute: !audio.mute }));
    if (action === "deafen" && audio) setOptimistic((o) => ({ ...o, deaf: !audio.deaf }));
    setBusy(true);
    try { if ((await run("discord.action", id ? { action, id } : { action })) === undefined) setOptimistic(null); }
    finally { setBusy(false); }
  };
  return <div className="discord-controls" role="group" aria-label={t("Discord am PC bedienen")}>
    <div className="discord-controls-switches">
      {/* The name also as aria-label and title: a narrow switch shows its symbol alone (discordControls.css). */}
      <button disabled={busy || !audio} aria-pressed={audio?.mute ?? false} aria-label={t("Mikro stumm")} title={t("Mikro stumm")} onClick={() => void act("mute")}>
        {audio?.mute ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}<span>{t("Mikro stumm")}</span></button>
      <button disabled={busy || !audio} aria-pressed={audio?.deaf ?? false} aria-label={t("Ton aus")} title={t("Ton aus")} onClick={() => void act("deafen")}>
        {audio?.deaf ? <HeadphoneOff aria-hidden="true" /> : <Headphones aria-hidden="true" />}<span>{t("Ton aus")}</span></button>
      {inCall && <button disabled={busy} aria-label={t("Gespräch verlassen")} title={t("Gespräch verlassen")} onClick={() => void act("leave")}>
        <PhoneOff aria-hidden="true" /><span>{t("Gespräch verlassen")}</span></button>}
    </div>
    {!inCall && favorites === "failed" && <div className="discord-controls-join">
      <button onClick={() => { setFavorites(null); setAttempt((n) => n + 1); }}><span>{t("Favoriten nicht geladen – erneut versuchen")}</span></button>
    </div>}
    {!inCall && Array.isArray(favorites) && <div className="discord-controls-join">
      {favorites.length ? favorites.slice(0, shownFavorites).map((channel) => <button key={channel.id} disabled={busy}
        aria-label={t("{name} auf {guildName} beitreten", { name: channel.name, guildName: channel.guildName })} onClick={() => void act("join", channel.id)}>
        <Star size={16} fill="currentColor" aria-hidden="true" /><span>{channel.name}</span></button>)
        : <small>{t("Favoriten zum Beitreten merkst du am PC im Discord-Widget (lange auf einen Sprachkanal drücken).")}</small>}
    </div>}
  </div>;
}
