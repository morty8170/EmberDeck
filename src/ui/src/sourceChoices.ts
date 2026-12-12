/** Labels for the players of the playback source choice (MediaSources.tsx); the same app twice gets a number
 * ("Browser 2"). Empty with fewer than two players: then there is nothing to choose. */
export function sourceChoices(sessions: string[] | undefined, label: (source: string) => string): { source: string; label: string }[] {
  const unique = [...new Set(sessions ?? [])];
  if (unique.length < 2) return [];
  const seen = new Map<string, number>();
  return unique.map((source) => {
    const name = label(source) || source;
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return { source, label: count > 1 ? `${name} ${count}` : name };
  });
}
