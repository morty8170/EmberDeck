// The Standby view's stage (0.34): around the page "Klassisch" or the Standby grid. Without the slow drift it takes no
// room of its own (display: contents), so both sit in the dashboard exactly as before; with the drift (settings.standby,
// shell/display.ts standbyDrift) the content leaves a little room around itself and glides there over each minute. The
// pixel shift of the whole dashboard (panels.css) stays on top of it. On its own background (black, gradient, photos)
// the cards get their calm Standby surface (standbyStage.css, standbySurface).
import type { CSSProperties, ReactNode } from "react";
import { standbySurface, type StandbyBackground } from "./standbyDesign";
import "./standbyStage.css";

export function StandbyStage({ drift, background = "theme", children }: { drift?: CSSProperties; background?: StandbyBackground; children: ReactNode }) {
  const surface = standbySurface(background);
  return <div className={surface ? `standby-stage ${surface}` : "standby-stage"} data-drift={drift ? "" : undefined} style={drift}>{children}</div>;
}
