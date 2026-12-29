// What the shortcut editor knows of this PC: its programs, games, devices and what is set up. Read when the editor opens; the open
// programs again whenever the apps come into view. `needed`: not before something is shown that asks for it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { captureState } from "../../capture/captureTypes";
import type { InstalledGame, InstalledProgram } from "../../commands";
import { useDeckActions, useProfile, useSnapshotOf } from "../../DeckContext";
import type { PowerPlanState } from "../../featureConfig";
import { useHaCatalog } from "../../haInterest";
import type { Can } from "./deeds";
import type { Known } from "./steps";

export type ReadState = "waiting" | "ready" | "failed";
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Read anew once for every editor that opens: a program installed since is there without a restart. */
export function useKnown(needed = true): { known: Known; can: Can; state: ReadState; read: (renew?: boolean) => void } {
  const { run } = useDeckActions(), { settings } = useProfile(), snapshot = useSnapshotOf("audio", "monitors", "haStatus", "discord", "claude", "codex", "capture"), ha = useHaCatalog(), there = useRef(true);
  const [programs, setPrograms] = useState<{ list: readonly InstalledProgram[]; state: ReadState }>({ list: [], state: "waiting" });
  const [games, setGames] = useState<readonly InstalledGame[]>([]), [powerPlan, setPlans] = useState<PowerPlanState | undefined>(), [spotify, setSpotify] = useState(false);
  const fresh = useRef(false);
  const read = useCallback((again = false) => {
    if (again) setPrograms((old) => ({ ...old, state: "waiting" }));
    const ask = (renew: boolean) => run("programs.list", renew ? { renew } : {}, { quiet: true }).then((answer) => {
      if (!there.current) return;
      const list = answer?.programs;
      // What was read before stays, also when it cannot be read again.
      setPrograms((old) => (Array.isArray(list) ? (old.state === "ready" && same(old.list, list) ? old : { list, state: "ready" }) : old.list.length ? { ...old, state: "ready" } : { list: [], state: "failed" }));
    });
    // First what EmberDeck knows already, then what is there now; the list only changes where something did.
    void ask(again).then(() => { if (again || fresh.current || !there.current) return; fresh.current = true; void ask(true); });
  }, [run]);
  useEffect(() => {
    there.current = true;
    if (!needed) return;
    void run("games.library", {}, { quiet: true }).then((list) => { if (there.current && Array.isArray(list)) setGames(list); });
    void run("power.plans", {}, { quiet: true }).then((state) => { if (there.current && Array.isArray(state?.plans)) setPlans(state); });
    void run("integrations.status", {}, { quiet: true }).then((state) => { if (there.current) setSpotify(!!state?.spotify?.connected); });
    return () => { there.current = false; };
  }, [run, needed]);
  // Names decide what is offered; a volume that changes does not draw the shelf anew.
  const key = JSON.stringify([snapshot.audio?.devices.map((d) => [d.id, d.name, d.flow]), snapshot.monitors?.map((m) => [m.id, m.deviceName]), captureState(snapshot.capture)?.screens, snapshot.haStatus, !!snapshot.discord?.ready, !!snapshot.claude?.installed, !!snapshot.codex?.installed,
    ha.map((c) => [c.id, c.name]), settings.audioProfiles, settings.themes?.map((theme) => [theme.id, theme.name]), settings.discordFavorites]);
  return useMemo(() => ({
    known: { snapshot: { audio: snapshot.audio, monitors: snapshot.monitors, capture: snapshot.capture, powerPlan }, settings, programs: programs.list, games, ha },
    can: { discord: !!snapshot.discord?.ready, home: snapshot.haStatus === "Verbunden" && ha.length > 0, spotify, claude: !!snapshot.claude?.installed, codex: !!snapshot.codex?.installed },
    state: programs.state, read,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [key, programs, games, powerPlan, spotify, read]);
}
