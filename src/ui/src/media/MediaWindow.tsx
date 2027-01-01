// The PC's window "Mediensteuerung" behind "⋯" of a media card: the media page's player in a window, over the same soft cover.
import { CoverRoom } from "./MediaRoom";
import { Stage } from "./Stage";

export function MediaWindow({ hidden, onMixer }: { hidden?: readonly string[]; onMixer?: () => void }) {
  return <div className="mp-window"><CoverRoom /><Stage hidden={hidden} onMixer={onMixer} /></div>;
}
