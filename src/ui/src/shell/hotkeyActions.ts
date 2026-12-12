// What a global hotkey does. The host registers the bindings and only reports the action's name; buttons from the
// widget builder and long presses run the same actions (useHotkeys.ts).
import type { DeckActions } from "../DeckContext";
import { t } from "../i18n";
import { micMuteCalls, microphones } from "../mixer";
import { oledTarget } from "../oled";
import { modes, type Mode, type Profile, type Snapshot } from "../types";

export type HotkeyContext = {
  /** The live data at the moment of the press. */
  snapshot: Snapshot;
  profile: Profile;
  mode: Mode;
  run: DeckActions["run"];
  toast: DeckActions["toast"];
  update: DeckActions["update"];
  selectMode: (mode: Mode) => void;
};

const views: Record<string, Mode> = { viewStandard: "standard", viewGaming: "gaming", viewMedia: "media", viewDiscord: "discord", viewDevelopment: "development", viewStandby: "standby" };

/** Runs the action `action` (unknown names do nothing). */
export function runHotkeyAction(action: string, { snapshot, profile, mode, run, toast, update, selectMode }: HotkeyContext): void {
  const send = (method: string, args?: unknown) => void run(method, args);
  if (views[action]) return selectMode(views[action]);
  switch (action) {
    case "micMute": {
      // Default and call microphone together (mixer.ts), like the tile.
      const mics = microphones(snapshot.audio?.devices);
      if (mics.devices.length) for (const args of micMuteCalls(mics.devices, !mics.muted)) send("audio.set", args);
      else toast(t("Kein Mikrofon gefunden."));
      return;
    }
    case "dnd": return update((p) => { p.settings.dnd = !p.settings.dnd; });
    case "oled": {
      // Same target as the OLED tile: the configured monitor, otherwise the only other one.
      const { target, tile } = oledTarget(profile, snapshot);
      if (!snapshot.oledActive && !target) return toast(t("OLED-Schutz: kein Zielmonitor."));
      return send("oled.toggle", { id: target?.id, key: tile?.config.hotkey ?? 79, exitOnInput: tile?.config.exitOnInput ?? false });
    }
    case "mediaToggle": return send("media.control", { action: "toggle" });
    case "mediaNext": return send("media.control", { action: "next" });
    case "mediaPrevious": return send("media.control", { action: "previous" });
    case "discordMute": return send("discord.action", { action: "mute" });
    case "discordDeafen": return send("discord.action", { action: "deafen" });
    case "nextView": return selectMode(modes[(modes.indexOf(mode) + 1) % modes.length]);
    case "toggleWindow": return send("window.toggle");
    case "lock": return send("power.action", { action: "lock" });
    case "displayOff": return send("power.action", { action: "displayoff" });
    case "sleepTimer":
      if (snapshot.sleepTimer?.active) { send("sleep.cancel"); toast(t("Sleep-Timer beendet.")); }
      else void run("sleep.start", { mode: "time", minutes: 30, fade: 60 }).then((r) => { if (r) toast(t("Die Musik stoppt in {n} Minuten.", { n: 30 })); });
      return;
    case "powerPlanNext":
      void run<{ active: string | null; plans: { id: string; name: string }[] }>("power.plans").then((state) => {
        if (!state?.plans.length) return toast(t("Keine Energiepläne"));
        const next = state.plans[(state.plans.findIndex((p) => p.id === state.active) + 1) % state.plans.length];
        void run("power.setPlan", { id: next.id }).then((r) => { if (r) toast(t("Energiesparplan: {name}", { name: next.name })); });
      });
      return;
  }
}
