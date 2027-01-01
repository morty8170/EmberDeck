// The media view of the PC: the player as a whole page (Stage.tsx), over the soft cover that App lays behind everything
// (MediaRoom.tsx). A phone or tablet shows the same player as its view "Medien" (remote/DeviceViews.tsx).
import { useProfile } from "../DeckContext";
import { Stage } from "./Stage";

export function MediaPage({ onOpen }: { onOpen: (panel: string) => void }) {
  return <div className="mode-page mp-page"><Stage hidden={useProfile().settings.musicAppsHidden} onMixer={() => onOpen("audio")} /></div>;
}
