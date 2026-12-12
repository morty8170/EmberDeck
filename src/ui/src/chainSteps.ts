// Action chains of a shortcut (pure logic, no React). The shortcut editor keeps a chain as JSON text; these helpers
// add the step "Audioprofil" (a saved audio profile by its id; the host applies it like "audio.profile") and name the
// audio steps, whose JSON only holds the id.
import { msg } from "./i18n";
import type { ShortcutStep } from "./types";

/** Same limit as the profile check and the host (LauncherService). */
export const chainLimit = 12;

/** The steps from the editor text: [] for an empty text, null when the text is not a JSON list. */
export function parseChain(text: string): ShortcutStep[] | null {
  if (!text.trim()) return [];
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value as ShortcutStep[] : null;
  } catch {
    return null;
  }
}

/** The chain with an audio profile step at the end, or the reason it cannot be added (a text key, translated where shown). */
export function addAudioStep(text: string, profileId: string): { chain: string } | { error: string } {
  const steps = parseChain(text);
  if (!steps) return { error: msg("Die Aktionskette ist kein gültiges JSON. Bitte zuerst korrigieren.") };
  if (steps.length >= chainLimit) return { error: msg("Die Aktionskette hat schon 12 Schritte.") };
  const step: ShortcutStep = { type: "audio", target: profileId };
  return { chain: JSON.stringify([...steps, step], null, 2) };
}

/** The audio profile steps of a chain: position (from 1), the profile's id and its name (undefined: deleted). */
export function audioSteps(text: string, profiles: readonly { id: string; name: string }[]): { position: number; id: string; name?: string }[] {
  return (parseChain(text) ?? []).flatMap((step, i) => !!step && typeof step === "object" && step.type === "audio"
    ? [{ position: i + 1, id: String(step.target ?? ""), name: profiles.find((p) => p.id === step.target)?.name }]
    : []);
}
