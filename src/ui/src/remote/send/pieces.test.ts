// Keys, checksums and names of a file on its way to the PC, against the vectors shared with the host and the app
// (tests/EmberDeck.Tests/Fixtures/upload-vectors.json; made and checked by RemoteUploadKeyTests). A change here must change
// the host and the app in the same release.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sha256 } from "@noble/hashes/sha2.js";
import { authMac, b64u, commandMac, fromB64u, readyMac, sessionKey, uploadKey } from "../protocol";
import { feed, MAX_FILE, PIECE, pieceMac, savedProof, sentName } from "./pieces";

interface Name { head: string; a: number; tail: string }
interface PieceCase { case: string; upload: string; seed: number; offset: number; length: number; try: number; sum: string; mac: string }
interface FileCase { case: string; upload: string; seed: number; size: number; pieces: number; sha256: string; name: string; proof: string }
const vectors = JSON.parse(readFileSync(join(__dirname, "../../../../../tests/EmberDeck.Tests/Fixtures/upload-vectors.json"), "utf8")) as {
  pieceSize: number; maxFileSize: number;
  session: { deviceKey: string; nonceS: string; nonceC: string; authMac: string; readyMac: string; sessionKey: string };
  command: { seq: number; method: string; a: string; mac: string };
  uploads: { upload: string; uploadKey: string }[];
  names: { case: string; name: Name; sent: Name }[];
  pieces: PieceCase[]; files: FileCase[]; refused: (PieceCase & { at: string })[];
};

/** The vectors' test file: byte p, counted from the start of the file, is (p + floor(p / 251) + seed) mod 256. */
const content = (seed: number, offset: number, length: number) =>
  Uint8Array.from({ length }, (_, i) => { const p = offset + i; return (p + Math.floor(p / 251) + seed) % 256; });
const spelled = ({ head, a, tail }: Name) =>
  String.fromCharCode(...(head.match(/.{4}/g) ?? []).map((unit) => parseInt(unit, 16))) + "a".repeat(a) + String.fromCharCode(...(tail.match(/.{4}/g) ?? []).map((unit) => parseInt(unit, 16)));
const sessionOf = () => sessionKey(fromB64u(vectors.session.deviceKey), vectors.session.nonceS, vectors.session.nonceC);
const keyOf = (upload: string) => uploadKey(sessionOf(), upload);

describe("the shared upload vectors", () => {
  it("has the same fixed numbers", () => {
    expect(PIECE).toBe(vectors.pieceSize);
    expect(MAX_FILE).toBe(vectors.maxFileSize);
  });

  it("signs in and signs the command that begins an upload", () => {
    const K = fromB64u(vectors.session.deviceKey), { nonceS, nonceC } = vectors.session;
    expect(authMac(K, nonceS, nonceC)).toBe(vectors.session.authMac);
    expect(readyMac(K, nonceS, nonceC)).toBe(vectors.session.readyMac);
    expect(b64u(sessionOf())).toBe(vectors.session.sessionKey);
    const { seq, method, a, mac } = vectors.command;
    expect(commandMac(sessionOf(), seq, method, a)).toBe(mac);
  });

  it.each(vectors.uploads)("works out the key of upload $upload", ({ upload, uploadKey: key }) => {
    expect(b64u(keyOf(upload))).toBe(key);
  });

  it.each(vectors.names)("sends the name as the contract says: $case", ({ name, sent }) => {
    expect(sentName(spelled(name))).toBe(spelled(sent));
  });

  it.each(vectors.pieces)("signs a piece: $case", ({ upload, seed, offset, length, try: attempt, sum, mac }) => {
    const made = b64u(sha256(content(seed, offset, length)));
    expect(made).toBe(sum);
    expect(pieceMac(keyOf(upload), offset, attempt, made)).toBe(mac);
  });

  it.each(vectors.files)("knows the PC's proof that the file is saved: $case", async ({ upload, seed, size, pieces, sha256: whole, name, proof }) => {
    const hash = sha256.create();
    let count = 0;
    for (let at = 0; at < size; at += PIECE, count++) await feed(content(seed, at, Math.min(PIECE, size - at)), [hash]);
    expect(count).toBe(pieces);
    const made = b64u(hash.digest());
    expect(made).toBe(whole);
    expect(savedProof(keyOf(upload), made, name)).toBe(proof);
  });

  it.each(vectors.refused)("never signs as in: $case", ({ upload, seed, offset, length, try: attempt, mac }) => {
    expect(pieceMac(keyOf(upload), offset, attempt, b64u(sha256(content(seed, offset, length))))).not.toBe(mac);
  });
});

describe("hashing in slices", () => {
  const bytes = content(3, 0, PIECE);

  it("gives every hash the same bytes, however often it pauses", async () => {
    let turns = 0, now = 0;
    // A clock on which every look costs 3 ms: two steps fit a slice.
    const slow = { now: () => (now += 3), turn: async () => { turns++; } };
    const one = sha256.create(), running = sha256.create().update(new Uint8Array([1, 2, 3]));
    await feed(bytes, [one, running], slow);
    expect(b64u(one.digest())).toBe(b64u(sha256(bytes)));
    expect(b64u(running.digest())).toBe(b64u(sha256(Uint8Array.from([1, 2, 3, ...bytes]))));
    expect(turns).toBeGreaterThan(4);
  });

  it("lets the page draw as soon as a slice has used up its time, and not before", async () => {
    let now = 0;
    const seen: number[] = [];
    const clock = { now: () => now, turn: async () => { seen.push(now); now += 100; } };
    // Each step of the hash moves the clock by 1 ms.
    const counted = { update() { now += 1; return this; } };
    await feed(bytes, [counted], clock);
    expect(seen.length).toBeGreaterThan(1);
    // Never more than 4 ms in one go (React's own slices have 5).
    let from = 0;
    for (const at of seen) { expect(at - from).toBeLessThanOrEqual(4); from = at + 100; }
  });

  it("does not pause where a phone is quick enough", async () => {
    let turns = 0;
    await feed(bytes, [sha256.create()], { now: () => 0, turn: async () => { turns++; } });
    expect(turns).toBe(0);
  });
});
