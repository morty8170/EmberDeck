// Whether this phone or tablet says "… wird gestartet" after a tap that worked (widgets/deviceStart.ts). The person switches it
// off in the device's menu (StartNoticeRow.tsx): the one setting a device keeps itself, in its own local storage (per address:
// the cable, home and the road each have one). Errors, refusals and "am PC gespeichert" are always said.
const KEY = "emberdeck.remote.quietStart";
/** What was chosen in this visit, for a browser that keeps nothing. */
let chosen: boolean | null = null;

export function saysStart(): boolean {
  if (chosen !== null) return chosen;
  try { return localStorage.getItem(KEY) !== "1"; } catch { return true; }
}

export function setSaysStart(on: boolean): void {
  chosen = on;
  try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, "1"); } catch { /* storage unavailable: for this visit */ }
}

/** Tests only: as after loading the page anew. */
export function forgetStartNoticeForTests() { chosen = null; }
