// One piece over POST /api/upload: what goes out (contract-upload 5.1) and what each answer means (5.2) – first the PC's word,
// and only without one the status.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FetchLike } from "../httpTransport";
import { PIECE_TIMEOUT_MS, pieceAnswer, postPiece } from "./lane";

describe("what the PC's answer means", () => {
  it.each([
    [200, '{"next":262144}', { word: "stored", next: 262144 }],
    [400, '{"error":"header"}', { word: "header" }],
    [400, '{"error":"length"}', { word: "length" }],
    [411, '{"error":"length"}', { word: "length" }],
    [413, '{"error":"length"}', { word: "length" }],
    [404, '{"error":"unknown"}', { word: "unknown" }],
    [401, '{"error":"session"}', { word: "session" }],
    [403, '{"error":"mac"}', { word: "mac" }],
    [403, '{"error":"rights"}', { word: "rights" }],
    [409, '{"error":"offset","next":524288}', { word: "offset", next: 524288 }],
    [507, '{"error":"space"}', { word: "space" }],
    [500, '{"error":"write"}', { word: "write" }],
    // The word counts, whatever the status.
    [500, '{"error":"unknown"}', { word: "unknown" }],
  ])("%i %s", (status, text, answer) => { expect(pieceAnswer(status, text)).toEqual(answer); });

  it.each([
    [401, "session"], [404, "unknown"], [503, "notNow"], [429, "notNow"], [408, "lost"], [502, "lost"], [504, "lost"], [202, "lost"], [204, "lost"], [200, "lost"],
    [400, "failed"], [403, "failed"], [405, "failed"], [413, "failed"], [415, "failed"], [421, "failed"], [302, "failed"],
  ])("without a word %i counts as %s", (status, word) => {
    for (const text of ["", "null", "5", "<html>", "{}", '{"error":null}', '{"error":"banana"}']) expect(pieceAnswer(status, text)).toEqual({ word });
  });

  it("an empty 500 never means that the file could not be written: nothing starts over", () => {
    expect(pieceAnswer(500, "")).toEqual({ word: "lost" });
  });

  it("a place that is no whole number is no answer", () => {
    for (const next of ["-1", "1.5", '"5"', "null", "1e400"]) {
      expect(pieceAnswer(200, `{"next":${next}}`)).toEqual({ word: "lost" });
      expect(pieceAnswer(409, `{"error":"offset","next":${next}}`)).toEqual({ word: "lost" });
    }
  });
});

describe("the request", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const headers = { "X-ED-Upload": "QEFCQ0RFRkdISUpLTE1OTw", "X-ED-Offset": "0", "X-ED-Try": "1", "X-ED-Sum": "s", "X-ED-Mac": "m" };
  const body = new Uint8Array([1, 2, 3]);

  it("goes to the page's own address as raw bytes, with its origin and nothing the browser keeps", async () => {
    const fetchImpl = vi.fn<FetchLike>(async () => ({ status: 200, text: async () => '{"next":3}', body: null }));
    expect(await postPiece("http://192.0.2.10:47823", fetchImpl)(headers, body, new AbortController().signal)).toEqual({ word: "stored", next: 3 });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("http://192.0.2.10:47823/api/upload");
    expect(init).toMatchObject({ method: "POST", cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "origin", headers: { ...headers, "Content-Type": "application/octet-stream" } });
    expect(Object.keys(init.headers as object)).toHaveLength(6);
    expect(init.body).toBe(body);
  });

  it("is given up after 40 s, and when the caller gives it up: no answer", async () => {
    const hanging: FetchLike = (_, init) => new Promise((_resolve, reject) => { init.signal!.addEventListener("abort", () => reject(new DOMException("", "AbortError"))); });
    let answer: unknown = null;
    void postPiece("http://192.0.2.10", hanging)(headers, body, new AbortController().signal).then((a) => { answer = a; });
    await vi.advanceTimersByTimeAsync(PIECE_TIMEOUT_MS - 1);
    expect(answer).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toEqual({ word: "lost" });
    expect(PIECE_TIMEOUT_MS).toBe(40_000);
    const caller = new AbortController();
    const second = postPiece("http://192.0.2.10", hanging)(headers, body, caller.signal);
    caller.abort();
    expect(await second).toEqual({ word: "lost" });
    // Given up before it began: nothing goes out.
    const never = vi.fn(hanging);
    expect(await postPiece("http://192.0.2.10", never)(headers, body, caller.signal)).toEqual({ word: "lost" });
    expect(never).not.toHaveBeenCalled();
  });

  it("also an answer whose text never ends", async () => {
    const half: FetchLike = async (_, init) => ({ status: 200, body: null, text: () => new Promise((_resolve, reject) => { init.signal!.addEventListener("abort", () => reject(new DOMException("", "AbortError"))); }) });
    const answer = postPiece("http://192.0.2.10", half)(headers, body, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(PIECE_TIMEOUT_MS);
    expect(await answer).toEqual({ word: "lost" });
  });
});
