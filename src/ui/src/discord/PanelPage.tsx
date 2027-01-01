// The Discord page on the PC (DiscordPage.tsx): its channels come from the profile and the PC's Discord, beside the call stands the chat or,
// until that is switched on, the PC's mixer with the choice of the mixer card, the media card and two keys, and it leads to the PC's
// windows – every server, the stream on the panel, the large mixer, the player. Loaded when the view first shows, never on a phone or
// tablet (bundleBudget.ts).
import { useMemo } from "react";
import { useProfile, useSnapshot } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { useDemand } from "../featureHooks";
import { mixerSelection } from "../mixer";
import type { Widget, WidgetConfig } from "../types";
import { MixerWidget } from "../widgets/Audio";
import { MediaCard } from "../widgets/Media";
import { DiscordPage, type Desk } from "./DiscordPage";
import { Levels } from "./Levels";
import { ChatKey, SetupWays, StreamKey, useQuickKeys } from "./PanelParts";
import { useGuilds, usePlaces, useServerChannels, wishServer } from "./panelDiscord";
import { DiscordTextCard } from "./textPart";

const card = (kind: "mixer" | "media", config: WidgetConfig): Widget => ({ id: `page-${kind}`, kind, x: 0, y: 0, w: 2, h: 2, config });

export function PanelDiscordPage({ onOpen }: { onOpen: (panel: string) => void }) {
  // While the page shows the host looks at Discord's voice state every 30 s besides its events.
  useDemand("discord");
  const profile = useProfile(), discord = useSnapshot((s) => s.discord), ready = !!discord?.ready, call = ready ? discord.voice : undefined;
  const { guilds } = useGuilds(ready), { places, join, joining } = usePlaces(guilds), { channels, again } = useServerChannels(call?.id ? call.guild?.id ?? call.guild_id : undefined), quick = useQuickKeys();
  // The programs chosen on the mixer card count here, too, and the look of the media card.
  const [mixer, media] = useMemo(() => {
    const widgets = allPages(profile).flatMap((page) => page.widgets), { mixerMode, mixerPinned, mixerHidden } = mixerSelection(widgets, [], null)?.config ?? {};
    return [card("mixer", { mixerMode, mixerPinned, mixerHidden }), card("media", { ...widgets.find((one) => one.kind === "media")?.config, idleWeather: false })];
  }, [profile]);
  const desk: Desk = {
    discord, places, channels, channelsAgain: again, joining, join: (place) => void join(place),
    openServers: () => { wishServer(); onOpen("discord"); }, stream: <StreamKey onOpen={() => onOpen("discord-stream")} />,
    chat: { on: !!profile.settings.discordText, part: <DiscordTextCard /> }, mixerHead: ready && <ChatKey />,
    mixer: <MixerWidget untitled widget={mixer} onOpen={() => onOpen("audio")} />, media: <MediaCard widget={media} onOpen={() => onOpen("media")} />, quick: quick.keys,
    levels: (most) => <Levels widget={mixer} most={most} />, ways: <SetupWays />,
  };
  return <><DiscordPage desk={desk} />{quick.layer}</>;
}
