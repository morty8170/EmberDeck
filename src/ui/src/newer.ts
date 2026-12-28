// Values a later version may have saved: a kind, field, tile or action this version does not know. Such a value costs only
// itself. The profile check lets it through (so it stays in the file), nothing shows, runs or registers it, and where it
// stands a calm sentence says why. What is known but wrong is still repaired or refused as before. The host has the same
// rule for what it starts and sends (Services/NewerValues.cs).
import { stepKinds } from "./actions/stepCheck";
import { msg } from "./i18n";
import { controlTiles, defaultControlTiles, type ControlTile } from "./types";

/** Said wherever such a value stands; the host answers a tap on such a shortcut with the same sentence. */
export const needsNewer = msg("Braucht ein neueres EmberDeck.");

/** Shaped like a name of EmberDeck's own ("powerplan", "micMute"). Every known name is, and one of a later version has to be. */
export const nameLike = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z][\w.:-]{0,39}$/.test(value);
export const unknownName = (value: unknown, known: readonly string[]) => nameLike(value) && !known.includes(value);

/** At most this many tiles of a card and hotkeys with a binding, known or not (the host registers 64 at most). */
export const tileLimit = 40, bindingLimit = 64;

/** Kinds of a shortcut and of a step (the host's StepTable.cs). "system" is no step and "wait" no shortcut: known, so there they are
 * wrong, not new. */
export const actionKinds: readonly string[] = [...stepKinds, "system"];
/** A shortcut of an unknown kind or with a step of one: its tile stays, and nothing of it starts. */
export const newerShortcut = ({ type, steps }: { type: string; steps?: readonly { type: string }[] }) =>
  [type, ...(steps ?? []).map((step) => step.type)].some((kind) => unknownName(kind, actionKinds));

/** The tiles of the PC controls this version can show. */
export const shownTiles = (config: { controlTiles?: ControlTile[] }): ControlTile[] =>
  config.controlTiles?.filter((tile) => controlTiles.includes(tile)) ?? defaultControlTiles;
