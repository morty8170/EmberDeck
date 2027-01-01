// The Discord page on a phone or tablet: the same page as on the PC (discord/DiscordPage.tsx) with what this device may see and
// do. Its rights and data areas decide, each checked by the host for every command: without "Discord-Sprachkanal" the call's
// place names the way to it, without "Medien" there is no volume and no player, without "PC-Steuerung" no key beside them, and without
// "Discord bedienen" the page only shows – no channels to go to, no leaving, and a touch on a key or a person says where that is
// allowed. Text messages and streams stay on the PC. Loaded when the view first shows.
import { useRef, useState, type ReactNode, type RefObject } from "react";
import { Bell, BellOff, Camera, Check, History, TriangleAlert } from "lucide-react";
import { spokenKey } from "../capture/captureSpoken";
import { captureWords } from "../capture/captureWords";
import { useDeviceTaps } from "../capture/useDeviceTaps";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { DiscordPage, type Desk } from "../discord/DiscordPage";
import { Key } from "../discord/Keys";
import { Levels } from "../discord/Levels";
import { mayControlDiscord } from "../discord/ownVoice";
import { useDemand } from "../featureHooks";
import { t } from "../i18n";
import "../locales/en-capture";
import { pageSize } from "../pageSize";
import type { Widget } from "../types";
import { deviceArgs, useRefusal, WidgetFrame, WidgetIdContext } from "../widgetContext";
import { WidgetContent } from "../widgets";
import { useDirectGuard } from "../widgets/pcDirect";
import { useChannels, useDevicePlaces, useFavorites, useServers } from "./deviceDiscord";
import { DiscordSheet } from "./DiscordSheet";
import { widgetShown } from "./grants";
import { RemotePlaceholder } from "./RemoteWidgets";
import { useLinkState } from "./useLink";

const CLIP = 30, keysHere = [`clip:${CLIP}`, "screen:main"], none: string[] = [];
/** "Nicht stören" of the PC and, as on the Gaming page, the last seconds as a clip where the PC keeps them, else a screenshot. They ask in
 * the name of the cards the PC knows them by (RemoteDashboard.Views.cs). A phone has no place for them, so it asks nothing. */
function useQuickKeys(live: boolean): { keys: ReactNode[]; sheet: ReactNode } {
  const { run } = useDeckActions(), screen = pageSize(), may = useDirectGuard().may("pcControl") && live && Math.min(screen.width, screen.height) >= 560, saved = useProfile().settings.dnd, [asked, setAsked] = useState<{ on: boolean; from: boolean } | null>(null), taps = useDeviceTaps(may ? keysHere : none);
  const on = asked?.from === saved ? asked.on : saved, replay = taps.read?.state.replay, clips = !!replay && replay.state !== "off" && replay.holds >= CLIP, key = taps.keys.find(({ at }) => !!at.seconds === clips);
  if (!may) return { keys: [], sheet: null };
  const keys = [<Key key="dnd" kind="quiet" icon={on ? BellOff : Bell} word={t("Nicht stören")} label={t("Nicht stören")} pressed={on}
    onTap={() => { setAsked({ on: !on, from: saved }); void run("dnd.set", deviceArgs("view-dnd", { on: !on }, ["on"])).then((done) => { if (done !== true) setAsked(null); }); }} />];
  if (key && (clips || taps.read!.state.shots === "ok")) {
    const { at, face, tap } = key, [word] = clips ? captureWords.clip(CLIP) : captureWords.shot();
    keys.push(<Key key="capture" kind="plain" icon={face.tone === "wrong" ? TriangleAlert : face.done ? Check : clips ? History : Camera} word={word} label={spokenKey(at, word, "", face.words?.[0])} onTap={tap} />);
  }
  return { keys, sheet: taps.sheet };
}

interface PageProps { /** The cards as the PC knows them (DeviceViews.tsx), each through the gate like every card. */ widget: Widget; mixer: Widget; media: Widget }
function Page({ widget, mixer, media }: PageProps) {
  const link = useLinkState(), refusal = useRefusal(widget.id), gate = widgetShown(widget, link, refusal), live = gate.kind === "live", sounds = widgetShown(mixer, link, null).kind === "live";
  useDemand("discord", live);
  const discord = useSnapshot((s) => s.discord), may = live && mayControlDiscord(link), wanted = may && !!discord?.ready, quick = useQuickKeys(live);
  const [open, setOpen] = useState(false), opener = useRef<HTMLElement | null>(null);
  // (A turned phone has another way to the servers than the one that was tapped.)
  const back = useRef<RefObject<HTMLElement | null>>({ get current() { return opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>(".discord-page :is(.dc-all, [role=tab])"); } });
  const favorites = useFavorites(wanted), servers = useServers(wanted), { places, join, joining } = useDevicePlaces(favorites, servers.guilds), { channels, again } = useChannels(wanted && discord.voice?.id ? discord.voice.guild?.id : undefined, favorites.stale);
  const show = (card: Widget) => sounds ? <WidgetFrame widget={card}><WidgetContent widget={card} /></WidgetFrame> : undefined;
  const desk: Desk = {
    discord, joining, join: (place) => void join(place), places: may ? places : undefined, again: favorites.again, channels, channelsAgain: again,
    openServers: may ? () => { opener.current = document.activeElement as HTMLElement | null; favorites.read(); servers.again(); setOpen(true); } : undefined,
    closed: live ? undefined : <RemotePlaceholder shown={gate} widget={widget} />,
    mixer: show(mixer), media: show(media), quick: quick.keys, levels: sounds ? (most) => <Levels widget={mixer} most={most} /> : undefined,
    card: (kind) => ({ className: "device-view-card", "data-widget-kind": kind }) as object,
  };
  return <>
    <DiscordPage desk={desk} />{quick.sheet}
    {open && wanted && <DiscordSheet discord={discord} favorites={favorites} servers={servers} returnFocus={back.current} onClose={() => setOpen(false)} />}
  </>;
}
// (The capture keys ask in the name of their card, useDeviceTaps.)
export const DeviceDiscordPage = (props: PageProps) => <WidgetIdContext.Provider value="view-capture"><Page {...props} /></WidgetIdContext.Provider>;
