// Game covers and Gaming-page artwork, kept for the session (the host caches pictures on disk and remembers games
// without artwork for a day). A miss is only kept for ten minutes here, so a short network outage does not leave the
// covers empty until the next start; "Neu einlesen" in the library clears everything.

export class ArtworkCache {
  private readonly items = new Map<string, { value: string | null; at: number }>();
  /** Changes with every clear, so mounted covers can load again. */
  generation = 0;
  constructor(private readonly missKeptMs = 10 * 60_000, private readonly now: () => number = () => Date.now()) {}

  has(id: string): boolean {
    const entry = this.items.get(id);
    if (!entry) return false;
    if (entry.value === null && this.now() - entry.at > this.missKeptMs) { this.items.delete(id); return false; }
    return true;
  }
  get(id: string): string | null | undefined { return this.has(id) ? this.items.get(id)!.value : undefined; }
  set(id: string, value: string | null) { this.items.set(id, { value, at: this.now() }); }
  clear() { this.items.clear(); this.generation++; }
}

export const coverCache = new ArtworkCache();
export const heroCache = new ArtworkCache();
export function clearArtworkCaches() { coverCache.clear(); heroCache.clear(); }
