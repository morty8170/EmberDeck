// Quick options of the widget library (0.34): one or two choices per widget kind that change what a widget looks like
// or is for right away, shown under the live preview. The preview applies a choice at once; "Hinzufügen" stores it in
// the new widget's configuration, the same fields the widget's settings write. Everything else stays in the settings.
//
// To add one: a QuickOption in `quickOptions` below (or registerQuickOption from another module, e.g. the clock designs),
// with German labels marked by msg() and their English in a locales/en-*.ts catalog; `value` reads the field (with the
// widget's own default), `apply` returns the configuration with the choice. At most two per kind are shown, as chips
// (ChoiceChips) that wrap to the width of the library's column, or drawn by the option itself (`render`, the clock's
// designs as small still clocks).
import type { ReactNode } from "react";
import { powerActions } from "../PowerWidget";
import type { PowerAction } from "../power";
import { msg, t } from "../i18n";
import type { WidgetConfig, WidgetKind } from "../types";
import { clockDesignOption } from "../clock/clockQuickOption";

export interface QuickOption {
  /** Unique within its kind. */
  id: string;
  /** German label (msg()), shown through t(). */
  label: string;
  /** Value and label of each choice: German (msg()) or a name, read when shown (labels translate there). */
  choices: () => readonly (readonly [string, string])[];
  /** The value the configuration has now (with the widget's own default when the field is missing). */
  value: (config: WidgetConfig) => string;
  /** The configuration with `value` chosen (a copy; the given one stays as it is). */
  apply: (config: WidgetConfig, value: string) => WidgetConfig;
  /** Draws the choice itself instead of text chips (the clock: small still clocks); it must offer the same choices as
   * one accessible radio group named `label`, and call `choose` with a value of `choices`. */
  render?: (view: QuickOptionView) => ReactNode;
}
/** What a quick option's own drawing gets: its label (translated), the value now, the configuration as the preview
 * shows it, and the way to choose. */
export interface QuickOptionView { label: string; value: string; config: WidgetConfig; choose: (value: string) => void }

/** Reads `key` (missing = `fallback`) and sets it, or removes it for `fallback`, the widget's default (as its settings
 * store it). */
const field = <K extends keyof WidgetConfig>(key: K, fallback: string) => ({
  value: (config: WidgetConfig) => String(config[key] ?? fallback),
  apply: (config: WidgetConfig, value: string): WidgetConfig => {
    const next = { ...config };
    if (value === fallback) delete next[key]; else next[key] = value as WidgetConfig[K];
    return next;
  },
});

export const quickOptions: Partial<Record<WidgetKind, QuickOption[]>> = {
  // Hardware: values with bars, plain numbers or the history graph (widget settings "Darstellung"; default bars).
  sensors: [{ id: "display", label: msg("Darstellung"),
    choices: () => [["bars", msg("Werte & Balken")], ["numbers", msg("Zahlenwerte")], ["graph", msg("Verlauf")]],
    value: (config) => config.display ?? "bars",
    apply: (config, value) => ({ ...config, display: value as NonNullable<WidgetConfig["display"]> }) }],
  // Timer: the kitchen timer or the music sleep timer – nearly two widgets in one.
  timer: [{ id: "mode", label: msg("Art"),
    choices: () => [["timer", msg("Kurzzeitwecker")], ["sleep", msg("Musik-Sleep-Timer")]], ...field("timerMode", "timer") }],
  // AI Center: which agent the card follows.
  agents: [{ id: "agent", label: msg("Agent"),
    choices: () => [["codex", "Codex"], ["claude", "Claude Code"]], ...field("agent", "codex") }],
  // Usage limits: both accounts or one.
  limits: [{ id: "agent", label: msg("Anzeigen"),
    choices: () => [["both", msg("Codex und Claude")], ["codex", msg("Nur Codex")], ["claude", msg("Nur Claude")]], ...field("limitsAgent", "both") }],
  // PC actions: the whole group or one action as a single tile.
  power: [{ id: "action", label: msg("Aktion"),
    choices: () => [["group", msg("Alle als Gruppe")], ...(Object.keys(powerActions) as PowerAction[]).map((id) => [id, powerActions[id].title] as const)],
    ...field("powerAction", "group") }],
  // Clock: the design, as small still clocks (clock/clockQuickOption.tsx).
  clock: [clockDesignOption],
  // Audio mixer: only the apps people adjust, or every app.
  mixer: [{ id: "apps", label: msg("Apps im Mixer"),
    choices: () => [["smart", msg("Nur Wichtiges")], ["all", msg("Alle Apps")]], ...field("mixerMode", "smart") }],
};

/** Adds a quick option to a kind (e.g. the clock designs from their own module); one with the same id is replaced. */
export function registerQuickOption(kind: WidgetKind, option: QuickOption) {
  const list = (quickOptions[kind] ?? []).filter((existing) => existing.id !== option.id);
  quickOptions[kind] = [...list, option];
}

/** The quick options shown for a kind (at most two). */
export const quickOptionsFor = (kind: WidgetKind): QuickOption[] => (quickOptions[kind] ?? []).slice(0, 2);

/** The configuration with the chosen values (option id → value) applied over `config`. */
export function withQuickOptions(kind: WidgetKind, config: WidgetConfig, chosen: Readonly<Record<string, string>> = {}): WidgetConfig {
  return quickOptionsFor(kind).reduce((next, option) => chosen[option.id] === undefined ? next : option.apply(next, chosen[option.id]), config);
}

/** The label of a choice in the interface language (choices hold German source texts or names). */
export const choiceLabel = (label: string) => t(label);
