// What a photo or file is on its way to the PC: pieces of 256 KB, each with its checksum and a MAC made with the upload's key
// (protocol.ts uploadKey), and at the end the PC's own proof that the whole file is saved. The home network's plain HTTP has no
// crypto.subtle, so all of it is the page's own SHA-256, in slices short enough that the dashboard never waits for them. The
// numbers and texts are fixed together with the host (RemoteUploadKey.cs) and the app; the shared vectors hold all three
// together (pieces.test.ts).
import { sha256 } from "@noble/hashes/sha2.js";
import { b64u, hmacParts } from "../protocol";

/** Every piece has this many bytes; only the last one of a file may be shorter. */
export const PIECE = 262_144;
/** The largest file the PC takes. */
export const MAX_FILE = 4_294_967_296;

/** The MAC of a piece: its place, the number of the request and its checksum, exactly as in the headers. */
export const pieceMac = (key: Uint8Array, offset: number, attempt: number, sum: string) => b64u(hmacParts(key, "piece", offset, attempt, sum));
/** The PC's proof that it has the whole file under `name`. People delete a photo once they read that it has arrived. */
export const savedProof = (key: Uint8Array, sha256: string, name: string) => b64u(hmacParts(key, "saved", sha256, name));

const NAME_UNITS = 1024;
/** The name as the PC may read it: the last 1024 units of a longer one (the ending counts), and never half a character, which
 * the PC's reader refuses. (String.toWellFormed is missing in Safari before 16.4.) */
export function sentName(name: string): string {
  let kept = name.slice(-NAME_UNITS);
  if (kept.length < name.length) kept = kept.replace(/^[\uDC00-\uDFFF]/, "");
  return kept.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (part) => (part.length === 2 ? part : "\uFFFD")) || "Datei";
}

/** Hashing on the page's own thread: this long in one go at most, so a drag or an animation never misses a picture. */
const SLICE_MS = 4;
const STEP = 16_384;
export interface Clock { now: () => number; turn: () => Promise<void> }
/** Lets the page draw and answer touches first. (A message comes sooner than a timer, which browsers hold back.) */
const pageClock: Clock = {
  now: () => performance.now(),
  turn: () => new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { port1.close(); resolve(); };
    port2.postMessage(null);
  }),
};

/** Adds `bytes` to each of the hashes. */
export async function feed(bytes: Uint8Array, hashes: readonly { update(part: Uint8Array): unknown }[], own: Partial<Clock> = {}): Promise<void> {
  const clock = { ...pageClock, ...own };
  let until = clock.now() + SLICE_MS;
  for (let at = 0; at < bytes.length; at += STEP) {
    if (at && clock.now() >= until) { await clock.turn(); until = clock.now() + SLICE_MS; }
    const part = bytes.subarray(at, at + STEP);
    for (const hash of hashes) hash.update(part);
  }
}

/** The checksum of a whole file, read piece by piece; null when this phone cannot read it. */
export async function sumOf(file: Pick<File, "size" | "slice">, clock?: Partial<Clock>): Promise<string | null> {
  const hash = sha256.create();
  try {
    for (let at = 0; at < file.size; at += PIECE) await feed(new Uint8Array(await file.slice(at, at + PIECE).arrayBuffer()), [hash], clock);
  } catch { return null; } // deleted, changed, or still in a cloud
  return b64u(hash.digest());
}
