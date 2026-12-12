// How often the hardware card shows new values ("Anzeige alle …"). The host measures with every update while the card
// is shown (every 2 s, 5 s on battery); the setting only thins out what the card shows and never changes the measuring.
// Only multiples of the 2-second update are offered; older stored values (3 s, 60 s) count as the nearest step.
export const sensorDisplaySteps = [2, 4, 6, 10] as const;

/** The display interval in seconds for a stored `pollSeconds` (the nearest offered step; 2 s without a setting). */
export function sensorDisplaySeconds(pollSeconds: number | undefined): number {
  if (pollSeconds === undefined || !Number.isFinite(pollSeconds)) return sensorDisplaySteps[0];
  return sensorDisplaySteps.reduce<number>((best, step) => Math.abs(step - pollSeconds) < Math.abs(best - pollSeconds) ? step : best, sensorDisplaySteps[0]);
}

/** True when the card takes the values of this update. Updates arrive about, not exactly, every 2 s, so half a second of
 * tolerance keeps "4 s" at every second update instead of every third. */
export function sensorDisplayDue(elapsedMs: number, pollSeconds: number | undefined): boolean {
  return elapsedMs >= sensorDisplaySeconds(pollSeconds) * 1000 - 500;
}
