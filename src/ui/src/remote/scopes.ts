// Data areas of a phone or tablet (RemoteScopes in the host, here in camelCase). The host cuts everything of an area
// that is off before it leaves the PC; the page uses the list only to say so instead of showing an empty widget.
export const scopeNames = ["system", "media", "weather", "games", "homeAssistant", "agents", "calendar", "notes", "photos", "notifications", "discordVoice", "friends", "windows"] as const;
export type Scope = (typeof scopeNames)[number];

/** Flag values of RemoteScopes. */
const bits: Record<Scope, number> = {
  system: 1, media: 2, weather: 4, games: 8, homeAssistant: 16, agents: 32, calendar: 64, notes: 128, photos: 256, notifications: 512, discordVoice: 1024,
  friends: 2048, windows: 4096,
};
/** What a newly paired device sees without device defaults (RemoteScopes.Default, RemoteDefaults.Conservative). */
export const defaultScopes: readonly Scope[] = ["system", "media", "weather", "games", "homeAssistant", "agents"];
const all = scopeNames.reduce((sum, scope) => sum | bits[scope], 0);

function byName(name: string): Scope[] | undefined {
  const lower = name.trim().toLowerCase();
  if (lower === "none") return [];
  if (lower === "default") return [...defaultScopes];
  if (lower === "all") return [...scopeNames];
  const scope = scopeNames.find((s) => s.toLowerCase() === lower);
  return scope ? [scope] : undefined;
}

/** The areas as the host sends them (flag number, "System, Media" or a list of names); null when it cannot be read. */
export function parseScopes(value: unknown): Scope[] | null {
  let found: Scope[];
  if (typeof value === "number") {
    if (!Number.isInteger(value) || value < 0 || (value & ~all) !== 0) return null;
    found = scopeNames.filter((scope) => (value & bits[scope]) !== 0);
  } else if (typeof value === "string") found = value.split(/[\s,|]+/).filter(Boolean).flatMap((name) => byName(name) ?? []);
  else if (Array.isArray(value)) found = value.flatMap((name) => (typeof name === "string" ? byName(name) ?? [] : []));
  else return null;
  return scopeNames.filter((scope) => found.includes(scope));
}
