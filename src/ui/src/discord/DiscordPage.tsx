// The Discord page, one for the PC, a phone and a tablet, arranged as Discord itself: the channels with the people in them (Tree.tsx), the
// call with its round faces (Stage.tsx), and beside it on the PC the chat; without one the mixer, what plays and two keys. Outside a call
// large tiles lead into one, without a connection the way to it stands there. What is different on the PC and on a device – where the
// channels come from, what may be opened, which rights there are – is the desk's (PanelPage.tsx, remote/DeviceDiscordPage.tsx); a part
// that is missing there leaves its room to the others. Where everything stands comes from the page's size (pageGrid.ts, discordPage.css).
import { useRef, useState, type HTMLAttributes, type ReactNode } from "react";
import { LayoutGrid, Star } from "lucide-react";
import { useProfile } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { WidgetBoundary } from "../ErrorBoundary";
import { useElementSize } from "../featureHooks";
import { GlassSurface } from "../GlassSurface";
import { t } from "../i18n";
import type { DiscordState } from "../types";
import { callName, useLeave } from "./calls";
import { CallHead, Connect } from "./CallHead";
import { Failed, JoinTile, Waiting, type Go, type Place } from "./Channels";
import { Keys, LeaveDot, LeaveKey, MuteKey, SoundKey } from "./Keys";
import { useOwnVoice } from "./ownVoice";
import { formOf, gridOf, hasTabs, leavesInHead } from "./pageGrid";
import { useSitting, type Rooms } from "./sitting";
import { Stage } from "./Stage";
import { Tabs } from "./Tabs";
import { AllServers, Tree } from "./Tree";
import { askedOf, treeOf, type TreePlace } from "./treePlan";
import "../locales/en-direct-l9d";
import "../locales/en-discord37";
import "./discord.css";
import "./discordPage.css";

export interface Desk {
  discord: DiscordState | undefined;
  /** The favourites and the channels used last, the most wanted first; null: not known yet, "failed": the PC did not name them (`again`
   * asks once more). undefined: this device may not go anywhere, so it is shown none. */
  places: TreePlace[] | "failed" | null | undefined; again?: () => void;
  /** The voice channels of the call's server in Discord's order, in the same way. */
  channels: readonly { id: string; name: string }[] | "failed" | null; channelsAgain?: () => void;
  join: (place: Place) => void; joining: string | null;
  /** The menu or window with every server and the stars. */
  openServers?: () => void;
  /** The PC: the key for a stream on its panel, the text messages (`on`: the person switched them on), and the mixer's own line. */
  stream?: ReactNode; chat?: { on: boolean; part: ReactNode }; mixerHead?: ReactNode;
  /** The mixer, what plays, and the keys beside them; missing where this device may not have them. */
  mixer?: ReactNode; media?: ReactNode; quick?: ReactNode[];
  /** So many programs lying below the faces, where the mixer is not on the page. */
  levels?: (most: number) => ReactNode;
  /** The ways to a connection; a device has none, the PC sets it up. */
  ways?: ReactNode;
  /** In place of everything about Discord: this device is not shown it, and where that is changed. */
  closed?: ReactNode;
  /** What the cards of a device say about themselves. */
  card?: (kind: "discord" | "mixer" | "media") => HTMLAttributes<HTMLDivElement>;
}

function Pane({ place, label, children, className = "", ...rest }: { place: string; label?: string } & HTMLAttributes<HTMLDivElement>) {
  return <GlassSurface className={`widget mode-card dp-${place} ${className}`} role={label ? "region" : undefined} aria-label={label} {...rest}><div className="widget-body mode-card-body"><WidgetBoundary>{children}</WidgetBoundary></div></GlassSurface>;
}

/** Outside a call: as many channels as have room, large, with who sits in them. All of them stand in the list beside it. */
const HIGH = 58, SPACE = 8;
function Lobby({ desk, rooms, go }: { desk: Desk; rooms: Rooms; go: Go }) {
  const { places } = desk, { fontScale } = useProfile().settings, box = useRef<HTMLUListElement>(null), { width, height } = useElementSize(box);
  if (places === undefined) return <div className="dc-calm"><DiscordLogo size={40} /><h2>{t("Du bist in keinem Gespräch")}</h2><p>{t("Tritt am PC in Discord einem Sprachkanal bei – dann siehst du hier, wer im Gespräch ist.")}</p></div>;
  const servers = desk.openServers && <button type="button" className="primary-button" aria-haspopup="dialog" onClick={desk.openServers}><LayoutGrid size={20} aria-hidden="true" />{t("Alle Server")}</button>;
  if (Array.isArray(places) && !places.length) return <div className="dc-calm"><Star size={36} aria-hidden="true" /><h2>{t("Du bist in keinem Gespräch")}</h2><p>{t("Noch keine Favoriten. Öffne einen Server und tippe beim Sprachkanal auf den Stern.")}</p>
    {servers}</div>;
  const cols = width >= 820 ? 2 : 1, rows = height ? Math.max(1, Math.floor((height + SPACE) / (HIGH * Math.max(1, .3 + .7 * fontScale) + SPACE))) : 4;
  return <>
    <header className="dc-lobby-head"><h2>{t("Du bist in keinem Gespräch")}</h2><p>{t("Tippe auf einen Kanal, um beizutreten.")}</p></header>
    {!Array.isArray(places) ? <div className="dc-calm"><Told places={places} again={desk.again} />{places && servers}</div>
      : <ul ref={box} className="dc-joins" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>{places.slice(0, cols * rows).map((place, i) => <JoinTile key={place.id} place={place} rooms={rooms} go={go} first={!i} />)}</ul>}
  </>;
}
const Told = ({ places, again }: { places: "failed" | null; again?: () => void }) => places === null ? <Waiting text={t("Wird geladen …")} /> : <Failed text={t("Favoriten nicht geladen")} again={again} />;

/** The page at 1280 × 800, until it is measured (tests lay nothing out). */
const USUAL = { width: 1256, height: 712 };
type Tab = "call" | "channels" | "chat";

export function DiscordPage({ desk }: { desk: Desk }) {
  const root = useRef<HTMLDivElement>(null), measured = useElementSize(root), size = measured.width ? measured : USUAL, { fontScale } = useProfile().settings, form = formOf(size.width, size.height, fontScale);
  const { discord, closed, card, places, channels } = desk, ready = !closed && !!discord?.ready, call = ready && discord.voice?.id ? discord.voice : null;
  const voice = useOwnVoice(closed ? undefined : discord), leave = useLeave(call), [picked, pick] = useState<Tab>("call");
  const saved = Array.isArray(places) ? places : [], servers = treeOf(saved, call && { id: call.id, name: callName(call), guild: call.guild }, Array.isArray(channels) ? channels : null);
  // (Outside a call without one channel to go to, the lobby says so alone.)
  const tree = ready && places !== undefined && servers.length > 0, seen = useRef<() => readonly string[]>(() => []), rooms = useSitting(tree ? askedOf(servers, saved, call?.id) : [], call, seen);
  const go: Go = { inCall: !!call, joining: desk.joining, join: desk.join, refusal: voice.refusal };
  const inHead = leavesInHead(form), state = !ready ? "off" : call ? "call" : "free", mayLeave = !!call && !voice.refusal;

  // One part at a time where the screen is narrow; where it is low the channels share their place with the chat.
  const chat = ready ? desk.chat : undefined, tabs: [Tab, string, number?][] = !hasTabs(form) ? [] : [
    ...(form === "phone" ? [["call", t("Gespräch")] as [Tab, string]] : []),
    ...(tree ? [["channels", t("Kanäle"), servers.reduce((sum, { channels: all }) => sum + all.reduce((n, { id }) => n + (id === call?.id ? 0 : rooms[id]?.count ?? 0), 0), 0)] as [Tab, string, number]] : []),
    ...(chat ? [["chat", t("Chat")] as [Tab, string]] : [])];
  const tab = tabs.some(([id]) => id === picked) ? picked : tabs[0]?.[0], tabbed = tabs.length > 1 && <Tabs all={tabs} tab={tab} onTab={pick} />;
  const talks = form !== "phone" || tab === "call", lists = tree && (!hasTabs(form) || tab === "channels"), reads = hasTabs(form) ? tab === "chat" && !!chat : !!chat?.on && form !== "across";
  const stack = !hasTabs(form) && form !== "across" && !reads && !!(desk.mixer || desk.media), levels = stack || form === "low" && !ready ? null : desk.levels, quick = (stack || !hasTabs(form) && form !== "across" && !reads ? desk.quick : undefined) ?? [];
  // (A low screen needs its height for the way to a connection. How many lie there: two rows of two, or one where the height is the faces'.)
  const most = form === "low" || form === "across" || form === "phone" && size.height < 560 ? 2 : 4;
  return <div ref={root} className="mode-page discord-page" data-form={form} data-state={state} data-large={fontScale > 1.1 || undefined} style={{ gridTemplate: gridOf(form, { tree: tree || form === "low" && !!chat, side: reads && !hasTabs(form) ? "chat" : stack ? "stack" : null, text: fontScale }) }}>
    {form === "phone" && (tabbed ? <div className="dp-tabs">{tabbed}</div> : null)}
    {(lists || form === "low" && reads) && <Pane place="tree" label={lists ? t("Kanäle") : t("Chat")} {...card?.("discord")}>
      <div className="dc-side-head discord-page-actions">{form === "low" && tabbed ? tabbed : <h2>{t("Kanäle")}</h2>}{lists && desk.openServers && <AllServers onOpen={desk.openServers} short={form === "low" && !!tabbed || form === "across" && size.width < 800} />}</div>
      {!lists ? <div className="dc-texts">{chat!.part}</div> : <Tree servers={servers} rooms={rooms} go={go} call={call} self={discord!.user?.id} seen={seen}>
        {call && channels === "failed" && <Failed text={t("Discord hat die Kanäle gerade nicht geliefert.")} again={desk.channelsAgain} />}
        {places === "failed" && <Told places={places} again={desk.again} />}
      </Tree>}
    </Pane>}
    {talks && <Pane place="call" label={call ? t("Sprachkanal") : t("Discord")} {...card?.("discord")}>
      {closed ?? (!ready ? <Connect message={discord?.message ? t(discord.message) : undefined} ways={desk.ways} />
        : !call ? <Lobby desk={desk} rooms={rooms} go={go} />
        : <><CallHead call={call}>{desk.stream}{inHead && mayLeave && <LeaveDot onLeave={() => void leave()} />}</CallHead><Stage discord={discord} call={call} voice={voice} /></>)}
      {levels && form !== "across" && levels(most)}
    </Pane>}
    {levels && form === "across" && <div className="dp-levels">{levels(2)}</div>}
    {reads && (form === "phone" || !hasTabs(form)) && <Pane place="side" className="dp-chat" label={t("Chat")}><div className="dc-texts">{chat!.part}</div></Pane>}
    {stack && <div className="dp-side dp-stack" data-quick={quick.length || undefined}>
      {desk.mixer && <Pane place="mix" label={t("Audiomixer")} {...card?.("mixer")}><div className="dc-side-head"><h2>{t("Audiomixer")}</h2>{desk.mixerHead}</div>{desk.mixer}</Pane>}
      {desk.media && <Pane place="media" label={t("Medien")} {...card?.("media")}>{desk.media}</Pane>}
      {quick.length > 0 && <Keys className="dp-keys dp-quick">{quick.map((key, i) => <Pane key={i} place="key-quick">{key}</Pane>)}</Keys>}
    </div>}
    <Keys className="dp-keys">
      <Pane place="key-mic"><MuteKey voice={voice} /></Pane>
      {ready && <Pane place="key-sound"><SoundKey voice={voice} ready={!!discord.audio} /></Pane>}
      {mayLeave && !inHead && <Pane place="key-leave"><LeaveKey onLeave={() => void leave()} /></Pane>}
      {!stack && quick.map((key, i) => <Pane key={i} place="key-quick">{key}</Pane>)}
    </Keys>
  </div>;
}
