// The text channels (DiscordText.tsx), loaded with the first place that shows them: the page's chat and the Discord
// window, both on the PC after opting in.
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";

export const DiscordTextCard = lazyPart(notOnPhone("DiscordText.tsx", () => import("../DiscordText").then((m) => m.DiscordTextCard)));
