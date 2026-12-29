// Tests only: a PC that takes files as the real one does (Services/Remote/RemoteUploads.cs, contract-upload sections 4 to 6) –
// it checks number, place, checksum and signature of every piece itself, so a client that goes on in a wrong way is found by
// what arrives. `twist` lets a test bend a single answer.
import { sha256 } from "@noble/hashes/sha2.js";
import type { Asked } from "../httpTransport";
import { b64u, linkSession, uploadKey, type LinkSession } from "../protocol";
import type { FileLane, PieceAnswer } from "./lane";
import { PIECE, pieceMac, savedProof } from "./pieces";

interface Upload { id: string; once: string; name: string; size: number; bytes: Uint8Array[]; next: number; bound: LinkSession | null; newest: number; saved?: { name: string; sha256: string } }

/** What a test can make of an answer: another one; "lost" (it never arrived at the PC); "lostAfter" (the PC did it, its answer
 * never arrived); "dropped" (the PC had too many commands and says so). */
export type Twist = { result: unknown } | { refused: true } | { piece: PieceAnswer } | "lost" | "lostAfter" | "dropped" | undefined;
export interface Seen { what: "files.begin" | "files.status" | "files.end" | "files.cancel" | "piece"; at: number; args?: Record<string, unknown>; offset?: number; attempt?: number; session?: LinkSession | null }

const text = (seed: number) => b64u(new Uint8Array(16).fill(seed));

export class TestPc implements FileLane {
  uploads = new Map<string, Upload>();
  saved: { name: string; bytes: Uint8Array }[] = [];
  seen: Seen[] = [];
  /** Bends the answer to what was just asked (`count`: how often this was asked so far, from 1). */
  twist: (seen: Seen, count: number) => Twist = () => undefined;
  folder: string | null = "EmberDeck";
  /** Names the PC gives another ending (RemoteUploadName.cs). */
  kept = (name: string) => (name === "AGENTS.md" ? `${name}.download` : name);
  isOpen = true;
  road = false;
  looks: number[] = [];
  private current: LinkSession | null = null;
  /** Ends the session in charge as the transport does: whoever still holds it gets no key of it. */
  private over = () => undefined as void;
  private keys = new Map<LinkSession, Uint8Array>();
  private made = 0;
  private listeners = new Set<() => void>();
  constructor(private now: () => number = () => Date.now()) { this.signIn(); }

  // ---- the link ----
  signIn() {
    this.over();
    const Ks = new Uint8Array(32).fill(100 + ++this.made), { link, end } = linkSession(Ks.slice());
    this.current = link;
    this.over = end;
    this.keys.set(link, Ks);
    this.isOpen = true;
    this.changed();
  }
  goAway() { this.over(); this.isOpen = false; this.current = null; this.changed(); }
  /** Back in front: the page checks the link, its session still lives. */
  check(open: boolean) { this.isOpen = open; this.changed(); }
  /** The link moves to the VPN address, or back home (each time a new session). */
  move(road: boolean) { this.road = road; this.signIn(); }
  changed() { for (const fn of [...this.listeners]) fn(); }
  session() { return this.current; }
  open() { return this.isOpen && !!this.current; }
  onRoad() { return this.road; }
  lookHome() { this.looks.push(this.now()); }
  onChange(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private forgotten = new Set<(byPerson: boolean) => void>();
  onForgotten(fn: (byPerson: boolean) => void) { this.forgotten.add(fn); return () => { this.forgotten.delete(fn); }; }
  /** The pairing ends: by the person here, or at the PC. */
  forget(byPerson: boolean) { for (const fn of [...this.forgotten]) fn(byPerson); this.goAway(); }

  // ---- what it was asked ----
  asked(what: Seen["what"]) { return this.seen.filter((s) => s.what === what); }
  /** Everything in order, short: "begin", "0#1" (the piece at place 0, request 1), "status", "end", "cancel". */
  get story() { return this.seen.map((s) => (s.what === "piece" ? `${s.offset! / PIECE}#${s.attempt}` : s.what.slice(6))).join(" "); }

  async ask(method: Exclude<Seen["what"], "piece">, args: Record<string, unknown>): Promise<Asked> {
    const session = this.current;
    if (!this.open() || !session) return { outcome: "lost" };
    const seen: Seen = { what: method, at: this.now(), args: { ...args }, session };
    this.seen.push(seen);
    const twist = this.twist(seen, this.asked(method).length);
    if (twist === "lost" || twist === "dropped") return { outcome: twist };
    if (typeof twist === "object" && "refused" in twist) return { outcome: "refused" };
    if (typeof twist === "object" && "result" in twist) return { outcome: "answered", result: twist.result, session };
    const result = this.road && method !== "files.cancel" ? { error: "road" } : this.run(method, args, session);
    if (twist === "lostAfter") return { outcome: "lost" };
    return { outcome: "answered", result, session };
  }

  private run(method: string, args: Record<string, unknown>, session: LinkSession): Record<string, unknown> {
    if (method === "files.begin") {
      let upload = [...this.uploads.values()].find((u) => u.once === args.once);
      if (!upload) {
        upload = { id: text(this.uploads.size + 1), once: args.once as string, name: this.kept(args.name as string), size: args.size as number, bytes: [], next: 0, bound: null, newest: 0 };
        this.uploads.set(upload.id, upload);
      }
      upload.bound = session;
      return { upload: upload.id, piece: PIECE, next: upload.next };
    }
    const upload = this.uploads.get(args.upload as string);
    if (method === "files.cancel") { if (upload && !upload.saved) this.uploads.delete(upload.id); return {}; }
    if (!upload) return { error: "unknown" };
    if (method === "files.status") { upload.bound = session; return { next: upload.next }; }
    if (!upload.saved) {
      if (upload.next < upload.size) return { error: "incomplete", next: upload.next };
      const hash = sha256.create();
      for (const part of upload.bytes) hash.update(part);
      if (b64u(hash.digest()) !== args.sha256) { this.uploads.delete(upload.id); return { error: "sum" }; }
      const name = this.saved.some((file) => file.name === upload.name) ? `${upload.name} (2)` : upload.name;
      upload.saved = { name, sha256: args.sha256 as string };
      const bytes = new Uint8Array(upload.size);
      let at = 0;
      for (const part of upload.bytes) { bytes.set(part, at); at += part.length; }
      this.saved.push({ name, bytes });
    }
    const { name, sha256: sum } = upload.saved;
    return { name, folder: this.folder, proof: savedProof(uploadKey(this.keys.get(session)!, upload.id), sum, name) };
  }

  /** While a test holds the answers back: call one to send it. */
  held: (() => void)[] = [];
  hold = false;
  aborted = 0;
  async post(headers: Record<string, string>, body: Uint8Array, signal: AbortSignal): Promise<PieceAnswer> {
    const seen: Seen = { what: "piece", at: this.now(), offset: Number(headers["X-ED-Offset"]), attempt: Number(headers["X-ED-Try"]), args: headers };
    this.seen.push(seen);
    const twist = this.twist(seen, this.asked("piece").length);
    const answer = twist === "lost" ? { word: "lost" as const } : typeof twist === "object" && "piece" in twist ? twist.piece : this.take(headers, body);
    if (this.hold) {
      const cut = await new Promise<boolean>((resolve) => { this.held.push(() => resolve(false)); signal.addEventListener("abort", () => { this.aborted++; resolve(true); }); });
      if (cut) return { word: "lost" };
    }
    return twist === "lostAfter" ? { word: "lost" } : answer;
  }

  private take(headers: Record<string, string>, body: Uint8Array): PieceAnswer {
    const upload = this.uploads.get(headers["X-ED-Upload"]);
    if (!upload) return { word: "unknown" };
    if (!upload.bound || !this.keys.has(upload.bound)) return { word: "session" };
    const offset = Number(headers["X-ED-Offset"]), attempt = Number(headers["X-ED-Try"]), sum = headers["X-ED-Sum"];
    if (headers["X-ED-Mac"] !== pieceMac(uploadKey(this.keys.get(upload.bound)!, upload.id), offset, attempt, sum)) return { word: "mac" };
    if (attempt <= upload.newest) return { word: "offset", next: upload.next };
    upload.newest = attempt;
    if (offset !== upload.next) return { word: "offset", next: upload.next };
    if (body.length !== Math.min(PIECE, upload.size - offset)) return { word: "length" };
    if (b64u(sha256(body)) !== sum) return { word: "mac" };
    upload.bytes.push(body.slice());
    upload.next += body.length;
    return { word: "stored", next: upload.next };
  }
}

/** A file as the page has it from the phone. `log`: which parts were read, in pieces. */
export function testFile(size: number, more: { name?: string; type?: string; seed?: number } = {}) {
  const bytes = Uint8Array.from({ length: size }, (_, p) => (p + Math.floor(p / 251) + (more.seed ?? 1)) % 256);
  const reads: number[] = [];
  return {
    name: more.name ?? "IMG_0001.jpg", type: more.type ?? "image/jpeg", size, bytes, reads,
    slice(from = 0, to = size) { reads.push(from / PIECE); return { arrayBuffer: async () => bytes.slice(from, to).buffer } as Blob; },
  };
}
