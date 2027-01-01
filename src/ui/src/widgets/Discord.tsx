// Discord on the PC: what the start needs of it. The card of a page (DiscordPanel.tsx) and the window (discord/DiscordWindow.tsx)
// load when they first show; a phone or tablet has a card of its own (remote/DiscordCard.tsx). What all of them are made of –
// the faces, the keys, the channels – is in discord/.
import { useSnapshot } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { inCard, lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";

/** The card of a page on the PC, loaded with the first one. */
export const DiscordWidget = lazyPart<{ onOpen?: () => void }>(notOnPhone("widgets/DiscordPanel.tsx", () => import("./DiscordPanel").then((m) => m.DiscordPanel)), inCard);

/** A server's logo. */
export function GuildBadge({ name, icon, large = false }: { name: string; icon?: string | null; large?: boolean }) {
  // Server logo; servers without one show the Discord logo (as Discord does), not letters.
  return <span className={`server-initials ${large ? "" : "small"}${icon ? "" : " stock"}`} title={name}>{icon ? <img src={icon} alt="" draggable={false}/> : <DiscordLogo size={large ? 26 : 16}/>}</span>;
}
/** Logo of the server whose voice channel you are in (the PC sends it with the call); the Discord logo outside a call, for a call of no
 * server and for a server without a logo. */
export function DiscordServerIcon({ size = 24 }: { size?: number }) {
  const icon = useSnapshot((s) => s.discord?.ready ? s.discord.voice?.guild?.icon : undefined);
  return icon ? <img className="server-logo" src={icon} alt="" width={size} height={size} draggable={false} /> : <DiscordLogo size={size} />;
}
