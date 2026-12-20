// The Standby view's stage (0.34): around the classic page or the Standby grid. Without the slow drift it takes no
// room of its own (display: contents), so both sit in the dashboard exactly as before; with the drift (settings.standby,
// shell/display.ts standbyDrift) the content leaves a little room around itself and glides there over each minute. The
// pixel shift of the whole dashboard (panels.css) stays on top of it.
import type { CSSProperties, ReactNode } from "react";
import "./standbyStage.css";

export function StandbyStage({ drift, children }: { drift?: CSSProperties; children: ReactNode }) {
  return <div className="standby-stage" data-drift={drift ? "" : undefined} style={drift}>{children}</div>;
}
