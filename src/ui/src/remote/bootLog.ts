// The phone page's failed starts, kept on this device until the PC can hear of them (decision 2.3: no report without
// sign-in). A notice with a start code (bootCodes.ts) notes it here; after the next sign-in remoteLink.ts sends each one
// as a "diag" frame (phoneReportFrame, with its age) and clears the list. public/assets/boot.js writes the same key for
// the codes it shows itself (E-BOOT-*, E-BROWSER-OLD). Only the code, the stage and the time: never an address, the
// pairing secret, a name or an error message. The diagnosis view (#diag, diagView.ts) shows the list.
// Small and without imports of the interface: part of the entry chunk.
import { BOOT_CODES, type BootCode } from "./bootCodes";
import { PHONE_REPORT_MAX_AGE_S, phoneReportFrame, type RemotePhoneReportFrame, type RemotePhoneStage } from "./diagnostics";

/** The key in local storage (the same in boot.js). */
export const BOOT_LOG_KEY = "emberdeck.remote.bootlog";
/** Entries kept at most (the newest); the PC takes at most 8 reports per session (RemoteSession.MaxPhoneReports). */
export const BOOT_LOG_MAX = 5;

export interface BootLogEntry { code: BootCode; stage: RemotePhoneStage; at: number }

const codes: readonly string[] = Object.values(BOOT_CODES);

/** How far the page got when it showed the code. */
export function stageOf(code: BootCode): RemotePhoneStage {
  if (code === BOOT_CODES.initTimeout) return "init";
  if (code === BOOT_CODES.loadTimeout || code === BOOT_CODES.loadFailed) return "load";
  return "boot";
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
function localStore(): Store | undefined { try { return globalThis.localStorage; } catch { return undefined; } }
/** The device centre's preview (the panel's own origin) never keeps or sends anything: its storage is the panel's. */
const onPanel = () => { try { return globalThis.location?.hostname === "emberdeck.local"; } catch { return true; } };

/** The kept entries, checked one by one (the stored value is this device's own and could be anything); older than
 * PHONE_REPORT_MAX_AGE_S or from the future count as gone. */
export function readBootLog(now: number, storage: Store | undefined = localStore()): BootLogEntry[] {
  let raw: unknown;
  try { raw = JSON.parse(storage?.getItem(BOOT_LOG_KEY) ?? "[]"); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  return raw.filter((e): e is BootLogEntry => !!e && typeof e === "object" && codes.includes((e as BootLogEntry).code)
    && typeof (e as BootLogEntry).at === "number" && (e as BootLogEntry).at <= now + 60_000 && now - (e as BootLogEntry).at <= PHONE_REPORT_MAX_AGE_S * 1000)
    .map((e) => ({ code: e.code, stage: stageOf(e.code), at: e.at })).slice(-BOOT_LOG_MAX);
}

/** Keeps a code the page showed (the same code again within a minute counts once). Never throws. */
export function noteBootFailure(code: BootCode, now: number, storage: Store | undefined = localStore()) {
  if (onPanel() || !storage) return;
  const log = readBootLog(now, storage);
  const last = log[log.length - 1];
  if (last && last.code === code && now - last.at < 60_000) return;
  log.push({ code, stage: stageOf(code), at: now });
  try { storage.setItem(BOOT_LOG_KEY, JSON.stringify(log.slice(-BOOT_LOG_MAX))); } catch { /* storage full or blocked: not kept */ }
}

export function clearBootLog(storage: Store | undefined = localStore()) {
  try { storage?.removeItem(BOOT_LOG_KEY); } catch { /* blocked: nothing to clear */ }
}

/** The kept failures as "diag" frames, oldest first, each with its age. */
export const bootLogFrames = (log: readonly BootLogEntry[], now: number): RemotePhoneReportFrame[] =>
  log.map((e) => phoneReportFrame(e.stage, e.code, (now - e.at) / 1000));

/** Opens the diagnosis view (boot.js, the address with #diag): the page loads anew without the interface. */
export function openDiagnosis(loc: Pick<Location, "hash" | "reload"> = location) {
  loc.hash = "diag";
  loc.reload();
}

/** After a sign-in: sends the kept failures over `control` and clears them once they went out. */
export function sendBootLog(control: (frame: RemotePhoneReportFrame) => boolean, now: number, storage: Store | undefined = localStore()) {
  if (onPanel()) return;
  const log = readBootLog(now, storage);
  if (!log.length) return;
  for (const frame of bootLogFrames(log, now)) if (!control(frame)) return;
  clearBootLog(storage);
}
