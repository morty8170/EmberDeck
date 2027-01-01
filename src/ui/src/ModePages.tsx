// Fixed pages for every view except Start. They are designed for their purpose instead of being a widget grid;
// "Layout anpassen" applies to Start only. Each is a part of its own that loads with the first look at it (or shortly after the start,
// App.tsx); a phone or tablet has its own (remote/DeviceViews.tsx).
import { inCard, lazyPart } from "./lazyPart";
import { notOnPhone } from "./notOnPhone";
import type { Mode } from "./types";

export type PanelOpener = (panel: string) => void;

/** The frame rate on the horizon of its game, the hardware, the call and the last game (gaming/). */
const GamingPage = lazyPart(notOnPhone("gaming/GamingPage.tsx", () => import("./gaming/GamingPage").then((m) => m.GamingPage)));
/** The media view: loaded when it is first shown. A device has the same player in its own view (remote/DeviceViews.tsx). */
const MediaPage = lazyPart(notOnPhone("media/MediaPage.tsx", () => import("./media/MediaPage").then((m) => m.MediaPage)), inCard);
/** The people of a call on their columns, the channels and the mixer (discord/PanelPage.tsx), loaded with the first look at it. */
const DiscordPage = lazyPart(notOnPhone("discord/PanelPage.tsx", () => import("./discord/PanelPage").then((m) => m.PanelDiscordPage)));
/** What the agents do right now and the last hour (development/). */
const DevelopmentPage = lazyPart(notOnPhone("development/DevelopmentPage.tsx", () => import("./development/DevelopmentPage").then((m) => m.DevelopmentPage)));

export function ModePage({ mode, onOpen }: { mode: Mode; onOpen: PanelOpener }) {
  switch (mode) {
    case "gaming": return <GamingPage onOpen={onOpen} />;
    case "media": return <MediaPage onOpen={onOpen} />;
    case "discord": return <DiscordPage onOpen={onOpen} />;
    case "development": return <DevelopmentPage />;
    // Standby is a part of its own (standby/PanelStandby.tsx).
    default: return null;
  }
}
