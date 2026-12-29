// The page of send-server.spec.ts: the phone page's link and its sending part as they are, without the interface around them.
/// <reference path="../src/vite-env.d.ts" />
import { saveCredentials } from "../src/remote/credentials";
import type { FetchLike } from "../src/remote/httpTransport";
import { createSocketLink } from "../src/remote/remoteLink";
import { postPiece } from "../src/remote/send/lane";
import { sendQueue } from "../src/remote/send/sendQueue";

saveCredentials(JSON.parse(document.getElementById("key")!.textContent!));
const link = createSocketLink({ url: `${location.origin.replace("http", "ws")}/ws`, form: "phone", pageVersion: "", backoff: () => 300 });
/** Every piece that went out: its place and the answer's status (0: none). */
const pieces: { offset: number; status: number }[] = [];
/** (Handed on as a Blob: the test tool listens to the network and writes out every body it can see, on the page's own thread. At a
 * sixth of the speed that alone made 130 gaps in 40 MB, where the same page without a listener had one. A Blob it only names.) */
const counted: FetchLike = async (url, init) => {
  const piece = { offset: Number((init.headers as Record<string, string>)["X-ED-Offset"]), status: 0 };
  pieces.push(piece);
  const answer = await fetch(url, { ...init, body: new Blob([init.body as Uint8Array<ArrayBuffer>]) });
  piece.status = answer.status;
  return answer;
};
/** Every command and what became of it. */
const asked: { method: string; ms: number; outcome: string }[] = [];
const ask: NonNullable<typeof link.files>["ask"] = async (method, args) => {
  const from = performance.now(), answer = await link.files!.ask(method, args);
  asked.push({ method, ms: Math.round(performance.now() - from), outcome: answer.outcome });
  return answer;
};
const queue = sendQueue({ ...link.files!, ask, post: postPiece(link.files!.base, counted) });
queue.recover();
const picker = document.querySelector("input")!;
picker.addEventListener("change", () => queue.add(picker.files!));

/** How calm the page stays meanwhile: the longest time between two pictures, and how many came late. */
const frames = { longest: 0, late: 0 };
let last = performance.now();
const frame = (now: number) => { const gap = now - last; last = now; frames.longest = Math.max(frames.longest, gap); if (gap > 50) frames.late++; requestAnimationFrame(frame); };
requestAnimationFrame(frame);

const bench = { link, queue, pieces, asked, frames };
export type Bench = typeof bench;
Object.assign(window, { bench });
