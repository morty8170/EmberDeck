// The step a button or long press of a built widget, or a keyboard shortcut, runs as. The host has the same table
// (src/EmberDeck/Services/Steps/WidgetAction.cs); both are tested with the "actions" of tests/step-cases.json. Without texts and
// symbols, so the start may load it.
import type { Action } from "../custom";
import type { HotkeyAction } from "../hotkeys";
import type { StepFields } from "./stepCheck";

const deck: Record<HotkeyAction, StepFields> = {
  micMute: { type: "mic", target: "default", value: "toggle" }, dnd: { type: "dnd", target: "deck", value: "toggle" }, oled: { type: "oled", target: "auto", value: "toggle" },
  mediaToggle: { type: "media", target: "toggle" }, mediaNext: { type: "media", target: "next" }, mediaPrevious: { type: "media", target: "previous" },
  discordMute: { type: "discord", target: "mute" }, discordDeafen: { type: "discord", target: "deafen" }, nextView: { type: "view", target: "next" },
  viewStandard: { type: "view", target: "standard" }, viewGaming: { type: "view", target: "gaming" }, viewMedia: { type: "view", target: "media" }, viewDiscord: { type: "view", target: "discord" },
  viewDevelopment: { type: "view", target: "development" }, viewStandby: { type: "view", target: "standby" }, toggleWindow: { type: "emberdeck", target: "toggle" },
  lock: { type: "power", target: "lock" }, displayOff: { type: "power", target: "displayoff" }, sleepTimer: { type: "sleeptimer", target: "toggle", value: 30 }, powerPlanNext: { type: "powerplan", target: "next" },
  captureShot: { type: "capture", target: "screenshot" }, captureClip: { type: "capture", target: "replay" },
};
/** The step that does what a keyboard shortcut action does (hotkeys.ts). */
export const fromDeckAction = (action: HotkeyAction): StepFields => deck[action];

function plainStep(action: Action): StepFields | undefined {
  switch (action.kind) {
    case "deck": return fromDeckAction(action.action);
    case "power": return { type: "power", target: action.action };
    case "audio": return { type: "audio", target: action.profile };
    case "url": return { type: "url", target: action.url };
    // Scripts and scenes can only be started.
    case "ha": return { type: "ha", target: action.entity, value: /^(script|scene)\./.test(action.entity) ? "on" : "toggle" };
    default: return undefined;
  }
}

/** The step that does what a button or long press of a built widget does, with its marks (asking.ts); undefined for a shortcut,
 * which has its own. */
export function fromAction(action: Action): StepFields | undefined {
  const step = plainStep(action);
  return step && { ...step, ...(action.confirm === undefined ? {} : { confirm: action.confirm }), ...(action.imported === undefined ? {} : { imported: action.imported }) };
}
