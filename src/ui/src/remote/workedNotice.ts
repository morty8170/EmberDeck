// Whether this phone or tablet shows that a tap worked ("… wird gestartet", "„…“ am PC nach vorne geholt."): everything a card says
// through `worked` (DeckContext). The person switches it off in the device's menu (WorkedRow.tsx): the one setting a device keeps
// itself, in its own local storage (per address: the cable, home and the road each have one). Errors, refusals, messages with a
// button and what the person needs to know ("am PC gespeichert") go through `toast` and are always shown.
/** The name is from 0.36.1, when the switch was about starts only: who switched it off then has it off now. */
const KEY = "emberdeck.remote.quietStart";
/** What was chosen in this visit, for a browser that keeps nothing. */
let chosen: boolean | null = null;

export function saysWorked(): boolean {
  if (chosen !== null) return chosen;
  try { return localStorage.getItem(KEY) !== "1"; } catch { return true; }
}

export function setSaysWorked(on: boolean): void {
  chosen = on;
  try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, "1"); } catch { /* storage unavailable: for this visit */ }
}

/** Tests only: as after loading the page anew. */
export function forgetWorkedForTests() { chosen = null; }
