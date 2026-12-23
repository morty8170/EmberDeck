// The Discord card on a page of the PC: its head line, the people of a call or the channels to join, and its switches, placed
// and sized for the card (discordDeck.ts). Nothing scrolls. The Discord window is in Discord.tsx, the card of a phone or
// tablet in remote/DiscordCard.tsx.
import { useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { BookOpen, HeadphoneOff, Headphones, LayoutGrid, Mic, MicOff, PhoneOff } from "lucide-react";
import type { DiscordVoiceAction } from "../commands";
import { DiscordLogo } from "../DeckIcons";
import { t } from "../i18n";
import { emWidth } from "../textWidth";
import { channelTiles, deckMessage, discordDeck, speakerLine } from "./discordDeck";
import { px, usePanelRoom } from "./panelRoom";

export interface DeckChannel { id: string; name: string; guildName: string; favorite: boolean; picture: ReactNode; join: () => void }

export function DiscordPanel({ ready, picture, name, note, talking, message, people, channels, audio, busy, act, onPick, onGuide, onOpenApp }: {
  /** Connected to Discord on this PC; without it the card leads to its setup, `message` says how far that is. */
  ready: boolean; message: string;
  /** The head line: the server's logo or the own picture, the call's or the own name, and who speaks (`talking`: the names
   * alone, empty: nobody). */
  picture: ReactNode; name: string; note: string; talking: string;
  /** The people of the call, null: none. */
  people: ReactNode; channels: DeckChannel[];
  audio: { mute: boolean; deaf: boolean } | undefined; busy: boolean;
  act: (action: DiscordVoiceAction) => void; onPick?: () => void; onGuide: () => void; onOpenApp: () => void;
}) {
  const root = useRef<HTMLDivElement>(null), room = usePanelRoom(root), em = useMemo(() => emWidth(600, 16), []), call = people !== null;
  const words = ready ? [t("Mikro stumm"), t("Ton aus"), ...(call ? [t("Gespräch verlassen")] : [])] : [t("Anleitung und Einrichtung"), t("Discord öffnen")];
  const plan = discordDeck(room, ready ? call ? "call" : "idle" : "setup", words, em), { keys, middle } = plan;
  const grid = ready && !call && middle ? channelTiles(middle, channels.map((channel) => channel.name), room.finger, em, t("Kanal wählen")) : null;
  const says = !ready && middle && middle.height >= 20 ? deckMessage(middle, message, emWidth(400, 15)) : null;
  const below = grid && !grid.head ? t("Kein Gespräch aktiv") : note, silent = keys.words ? undefined : words, rest = grid ? channels.length - grid.shown : 0, all = `${t("Kanal wählen")}${rest ? ` +${rest}` : ""}`;
  return <div ref={root} className={`discord-deck${call ? " in-call" : ""}`} data-look={plan.look} data-words={keys.words ?? undefined}
    style={{ "--gap": px(plan.gap), "--head": px(plan.head), "--face": px(plan.face), "--name": px(plan.name), "--note": px(plan.note), "--box": px(plan.box),
      "--wide": px((middle?.width ?? 0) + 2 * plan.box), "--high": px((middle?.height ?? 0) + 2 * plan.box),
      "--keys": keys.cols, "--space": px(keys.space), "--key-wide": px(keys.width), "--key": px(keys.height), "--icon": px(keys.icon), "--word": px(keys.font) } as CSSProperties}>
    {plan.name > 0 && <div className={`discord-profile${call ? " discord-call-head" : ""}`} data-inline={plan.inline || undefined}>
      {plan.face > 0 && picture}
      <div><strong title={name}>{name}</strong>
        <span className={talking ? "talking" : ""} title={below}>{plan.inline ? speakerLine(room.width, plan, name, below, talking, em) : below}</span></div></div>}
    {!ready ? says && <p className="deck-message" title={message} style={{ "--say": px(says.font), "--lines": says.lines } as CSSProperties}><span>{message}</span></p>
      : call ? middle && <div className="discord-room" data-frame={plan.box > 0 || undefined}>{people}</div>
      : grid && <div className="deck-channels" style={{ "--cols": grid.cols, "--tile": px(grid.high), "--font": px(grid.font), "--lines": grid.lines, "--last": grid.last,
          ...(grid.head ? { "--label": px(grid.head.label), "--line": px(grid.head.line) } : {}) } as CSSProperties}>
        {grid.head && <div className="deck-silence"><small>{t("Sprachkanal")}</small><strong>{t("Kein Gespräch aktiv")}</strong></div>}
        <div className="discord-quick">
          {channels.slice(0, grid.shown).map((channel) => <button key={channel.id} disabled={busy} className={channel.favorite ? "favorite" : ""} onClick={channel.join}
            title={`${channel.name} · ${channel.guildName}`} aria-label={t("{name} auf {guildName} beitreten", { name: channel.name, guildName: channel.guildName })}>
            {channel.picture}<span className="deck-channel"><span>{channel.name}</span>{grid.server && <small>{channel.guildName}</small>}</span></button>)}
          <button className="discord-pick" onClick={onPick} aria-label={all} title={grid.pick?.text === all ? undefined : all}
            style={{ "--font": px(grid.pick?.font ?? 15), "--lines": 2 } as CSSProperties}><LayoutGrid />{grid.pick && <span className="deck-channel"><span>{grid.pick.text}</span></span>}</button>
        </div>
      </div>}
    <div className={ready ? "deck-keys discord-switches" : "deck-keys deck-setup"}>
      {ready ? <>
        <button disabled={busy || !audio} aria-pressed={audio?.mute ?? false} title={silent?.[0]} onClick={() => act("mute")}>{audio?.mute ? <MicOff /> : <Mic />}<span>{words[0]}</span></button>
        <button disabled={busy || !audio} aria-pressed={audio?.deaf ?? false} title={silent?.[1]} onClick={() => act("deafen")}>{audio?.deaf ? <HeadphoneOff /> : <Headphones />}<span>{words[1]}</span></button>
        {call && <button disabled={busy} title={silent?.[2]} onClick={() => act("leave")}><PhoneOff /><span>{words[2]}</span></button>}
      </> : <>
        <button className="primary-button setup-cta" onClick={onGuide}><BookOpen /><span>{words[0]}</span></button>
        {(keys.cols > 1 || middle) && <button className="secondary-button" onClick={onOpenApp}><DiscordLogo size={18} /><span>{words[1]}</span></button>}
      </>}
    </div>
  </div>;
}
