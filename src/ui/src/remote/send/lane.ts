// What sending a photo or file needs from the phone page's link to the PC: the commands files.* with their three outcomes and
// the session that signs (httpTransport.ts DeviceTransport), and the pieces themselves, which go over HTTP to the page's own
// address whatever carries the commands. remoteLink.ts puts it together; tests use a PC of their own (testPc.ts).
import type { Asked, FetchLike } from "../httpTransport";
import type { LinkSession } from "../protocol";

export type FilesCommand = "files.begin" | "files.status" | "files.end" | "files.cancel";

export interface FileLane {
  ask(method: FilesCommand, args: Record<string, unknown>): Promise<Asked>;
  /** The session in charge, also while the page only checks its link; null without one. */
  session(): LinkSession | null;
  /** The link may be used right now. */
  open(): boolean;
  /** It goes to the PC's VPN address, where this page cannot send files (contract, section 3). */
  onRoad(): boolean;
  /** Looks right now whether the PC is there at home again. */
  lookHome(): void;
  /** Tells every change of the above; returns the function that stops it. */
  onChange(fn: () => void): () => void;
  /** Tells when this device is not paired any more: forgotten here by the person, or refused by the PC. */
  onForgotten(fn: (byPerson: boolean) => void): () => void;
  post(headers: Record<string, string>, body: Uint8Array<ArrayBuffer>, signal: AbortSignal): Promise<PieceAnswer>;
}
/** What the page's link itself offers for it (RemoteLink.files); how pieces are posted loads with the part that sends them.
 * `base`: the page's own address, "http://host:port". */
export type FileLink = Omit<FileLane, "post"> & { readonly base: string };

/** The PC's answer to a piece. Besides its own words: "stored"; "notNow" (the same piece again in a moment); "lost" (no answer
 * that says anything); "failed" (everything else). `next`: how many bytes the PC has without a gap. */
export type PieceAnswer = { word: "stored" | "offset"; next: number } | { word: PlainWord };
const plainWords = ["header", "length", "unknown", "session", "mac", "rights", "space", "write"] as const;
type PlainWord = (typeof plainWords)[number] | "notNow" | "lost" | "failed";

const isPlain = (word: unknown): word is (typeof plainWords)[number] => (plainWords as readonly unknown[]).includes(word);

/** The word first; only an answer without one goes by its status. An empty 500 is a fault of the moment, never "write". */
export function pieceAnswer(status: number, text: string): PieceAnswer {
  let said: { error?: unknown; next?: unknown } | null;
  try { said = JSON.parse(text) as typeof said; } catch { said = null; } // empty, or not from EmberDeck
  const next = Number.isSafeInteger(said?.next) && (said!.next as number) >= 0 ? said!.next as number : null;
  if (isPlain(said?.error)) return { word: said.error };
  if (said?.error === "offset") return next === null ? { word: "lost" } : { word: "offset", next };
  if (status === 200) return next === null ? { word: "lost" } : { word: "stored", next };
  if (status === 401) return { word: "session" };
  if (status === 404) return { word: "unknown" };
  if (status === 503 || status === 429) return { word: "notNow" };
  return { word: status === 408 || status >= 500 || (status > 200 && status < 300) ? "lost" : "failed" };
}

/** A piece may take this long (the PC itself gives its body 30 s). */
export const PIECE_TIMEOUT_MS = 40_000;

/** Sends one piece to `base`, the page's own address. The options are those of the page's other requests (httpTransport.ts): the
 * PC takes it only with this page's Origin. */
export const postPiece = (base: string, fetchImpl: FetchLike): FileLane["post"] => async (headers, body, signal) => {
  if (signal.aborted) return { word: "lost" };
  const controller = new AbortController(), stop = () => controller.abort();
  const timer = setTimeout(stop, PIECE_TIMEOUT_MS);
  signal.addEventListener("abort", stop);
  try {
    const answer = await fetchImpl(`${base}/api/upload`, {
      method: "POST", headers: { ...headers, "Content-Type": "application/octet-stream" }, body, signal: controller.signal,
      cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "origin",
    });
    return pieceAnswer(answer.status, await answer.text());
  } catch {
    return { word: "lost" }; // no PC, given up, or cut off
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
};
