// When the dashboard may write the shown profile over the saved one. The autosave replaces profile.json, so it only
// runs once loading really worked: not while the saved profile is unreadable (loadError) and not after "init" itself
// failed (initError) – then the interface shows the default profile, and saving it would overwrite the real one.
export interface LoadState { ready: boolean; loadError: string; initError: string }

export function autosaveAllowed(state: LoadState): boolean {
  return state.ready && !state.loadError && !state.initError;
}
