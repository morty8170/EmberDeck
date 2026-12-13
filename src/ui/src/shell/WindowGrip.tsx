// The strip at the top edge that moves the borderless full-screen window with the mouse ("window.drag"; touch never
// moves it). A normal window has the Windows title bar for that (host snapshot "titleBar", R32), so the strip is not
// there then. A host that does not say keeps the strip as before.
import { useDeckActions, useSnapshot } from "../DeckContext";
import { t } from "../i18n";

export function WindowGrip() {
  const { run } = useDeckActions();
  const titleBar = useSnapshot((s) => s.titleBar === true);
  if (titleBar) return null;
  return <div className="window-grip" title={t("Fenster verschieben")}
    onPointerDown={(event) => { if (event.button === 0 && event.pointerType === "mouse") void run("window.drag"); }} />;
}
