// Game covers and Gaming-page artwork, kept for the session (the host caches pictures on disk and remembers games
// without artwork for a day). A miss is only kept for ten minutes here, so a short network outage does not leave the
// covers empty until the next start; "Neu einlesen" in the library clears everything. Covers arrive as short addresses
// (https://games.emberdeck.local/…, the browser caches the picture), so the cache holds a few bytes per game.

export class ArtworkCache {
  private readonly items = new Map<string, { value: string | null; at: number }>();
  private readonly pending = new Map<string, Promise<string | null>>();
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
  clear() { this.items.clear(); this.pending.clear(); this.generation++; }

  /** The picture of `id`: from the cache, or asked for once, also when the widget and the library dialog want it at the
   * same moment (both wait for the same answer). A failed request counts as a miss (kept ten minutes), never as a
   * picture. An answer that arrives after a clear is not kept. */
  load(id: string, fetch: () => Promise<string | null | undefined>): Promise<string | null> {
    if (this.has(id)) return Promise.resolve(this.items.get(id)!.value);
    const running = this.pending.get(id);
    if (running) return running;
    const generation = this.generation;
    const request: Promise<string | null> = fetch().then((value) => value ?? null, () => null).then((value) => {
      if (this.pending.get(id) === request) this.pending.delete(id);
      if (this.generation === generation) this.set(id, value);
      return value;
    });
    this.pending.set(id, request);
    return request;
  }
}

/** How wide a cover is by its height, as its picture said once it was there: covers stand side by side in their own proportions (gaming/shelfPlan.ts), and
 * one that comes back stands right at once. A usual cover (2 : 3) says nothing new. */
const shapes = new Map<string, number>(), needs = new Map<string, number>(), hearing = new Set<() => void>();
let changes = 0;
const changed = () => { changes++; hearing.forEach((hear) => hear()); };
export const coverShapes = {
  get: (id: string) => shapes.get(id),
  tell(id: string, shape: number) {
    const before = shapes.get(id);
    shapes.set(id, shape);
    if (needs.delete(id) || Math.abs((before ?? 2 / 3) - shape) >= .005) changed();
  },
  /** A game without a cover shows its name: the px its longest word needs. */
  need: (id: string) => needs.get(id),
  plate(id: string, px: number) { if (needs.get(id) !== px) { shapes.delete(id); needs.set(id, px); changed(); } },
  subscribe(hear: () => void) { hearing.add(hear); return () => { hearing.delete(hear); }; },
  changes: () => changes,
};

export const coverCache = new ArtworkCache();
export const heroCache = new ArtworkCache();
export function clearArtworkCaches() { coverCache.clear(); heroCache.clear(); }
