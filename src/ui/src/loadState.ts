// When the dashboard may write the shown profile over the saved one. The autosave replaces profile.json, so it only
// runs once loading really worked: not while the saved profile is unreadable (loadError) and not after "init" itself
// failed (initError) – then the interface shows the default profile, and saving it would overwrite the real one.
export interface LoadState { ready: boolean; loadError: string; initError: string }

export function autosaveAllowed(state: LoadState): boolean {
  return state.ready && !state.loadError && !state.initError;
}

/** Start ("init"): each attempt may take 15 s, and two more follow by themselves before the start error shows (until
 * 0.25 one attempt waited the general 90 s, with nothing to say what was going on). */
export const INIT_ATTEMPTS = 3;
export const INIT_TIMEOUT_MS = 15_000;

/** Runs `attempt` up to `times` times, each with its own time limit; throws the last error. Stops early when the
 * result is no longer wanted (`wanted`, e.g. the interface was closed). */
export async function withRetries<T>(attempt: () => Promise<T>, times: number, timeoutMs: number, timeoutMessage: string, wanted: () => boolean = () => true): Promise<T> {
  let last: unknown = new Error(timeoutMessage);
  for (let i = 0; i < times && wanted(); i++) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        attempt(),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs); }),
      ]);
    } catch (error) { last = error; }
    finally { clearTimeout(timer); }
  }
  throw last;
}
