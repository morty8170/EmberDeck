// 2.2 on the phone: failed starts are kept on the device (code, stage, time; never more) and go to the PC as "diag"
// frames after the next sign-in, then they are gone; "ready" once per page load. 3.3: why a pairing was refused.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import vector from "./protocol-vector-v1.json";
import { BOOT_CODES } from "./bootCodes";
import { BOOT_LOG_KEY, BOOT_LOG_MAX, bootLogFrames, forgetSlowStart, noteBootFailure, openDiagnosis, readBootLog, sendBootLog, stageOf } from "./bootLog";
import { saveCredentials } from "./credentials";
import { fromB64u, readyMac } from "./protocol";
import { PHONE_REPORT_MAX_AGE_S, REMOTE_PHONE_STAGES } from "./diagnostics";
import type { FetchLike } from "./httpTransport";
import { createSocketLink, pairReasonOf } from "./remoteLink";
import type { SocketLike } from "./socketTransport";

class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;
  sent: Record<string, unknown>[] = [];
  constructor(public url: string) { FakeSocket.all.push(this); }
  send(data: string) { this.sent.push(JSON.parse(data) as Record<string, unknown>); }
  close() { /* the server side decides */ }
  serverSend(frame: unknown) {
    const f = frame as Record<string, unknown>;
    if (f && f.t === "ready" && !("mac" in f)) {
      const auth = [...this.sent].reverse().find((x) => x.t === "auth");
      if (auth) frame = { ...f, mac: readyMac(fromB64u(vector.deviceKey), vector.nonceS, auth.nonceC as string) };
    }
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
  serverClose(code: number) { this.onclose?.({ code }); }
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
const last = () => FakeSocket.all.at(-1)!;
const noHttp: FetchLike = () => Promise.reject(new TypeError("Failed to fetch"));
const NOW = 1_800_000_000_000;
const options = { url: "ws://192.0.2.10:47823/ws", form: "phone" as const, WebSocketImpl: FakeSocket, fetchImpl: noHttp, backoff: () => 1000, pageVersion: "9.9.9", now: () => NOW };
const READY = { t: "ready", tier: "view", scopes: "System", secure: false, layout: null, appVersion: "9.9.9" };

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); }, clear: () => data.clear(), key: () => null, get length() { return data.size; } };
}

beforeEach(() => {
  FakeSocket.all = [];
  vi.useFakeTimers();
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("location", { origin: "http://192.0.2.10:47823", hostname: "192.0.2.10" });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("boot log", () => {
  it("keeps only code, stage and time, at most BOOT_LOG_MAX, the same code within a minute once", () => {
    noteBootFailure(BOOT_CODES.loadFailed, NOW - 120_000);
    noteBootFailure(BOOT_CODES.loadFailed, NOW - 100_000);
    expect(readBootLog(NOW)).toHaveLength(1);
    for (let i = 0; i < 8; i++) noteBootFailure(i % 2 ? BOOT_CODES.initTimeout : BOOT_CODES.bootError, NOW - 60_000 + i * 1000);
    const log = readBootLog(NOW);
    expect(log).toHaveLength(BOOT_LOG_MAX);
    for (const entry of JSON.parse(localStorage.getItem(BOOT_LOG_KEY)!) as object[]) expect(Object.keys(entry).sort()).toEqual(["at", "code", "stage"]);
    expect(stageOf(BOOT_CODES.initTimeout)).toBe("init");
    expect(stageOf(BOOT_CODES.loadTimeout)).toBe("load");
    expect(stageOf(BOOT_CODES.browserOld)).toBe("boot");
    for (const { stage } of log) expect(REMOTE_PHONE_STAGES).toContain(stage);
  });

  it("reads only well-formed, recent entries (the stored value is the device's own)", () => {
    localStorage.setItem(BOOT_LOG_KEY, JSON.stringify([
      { code: "E-NOPE", at: NOW }, { code: BOOT_CODES.bootError, at: "x" }, null, "E-BOOT-ERROR",
      { code: BOOT_CODES.bootError, at: NOW - (PHONE_REPORT_MAX_AGE_S + 10) * 1000 },
      { code: BOOT_CODES.bootError, at: NOW + 3_600_000 },
      { code: BOOT_CODES.loadTimeout, stage: "ready", at: NOW - 30_000, url: "http://x/#pair=secret" },
    ]));
    expect(readBootLog(NOW)).toEqual([{ code: BOOT_CODES.loadTimeout, stage: "load", at: NOW - 30_000 }]);
    localStorage.setItem(BOOT_LOG_KEY, "{not json");
    expect(readBootLog(NOW)).toEqual([]);
    expect(bootLogFrames([{ code: BOOT_CODES.loadTimeout, stage: "load", at: NOW - 30_500 }], NOW))
      .toEqual([{ t: "diag", stage: "load", code: "E-LOAD-TIMEOUT", ago: 30 }]);
  });

  it("never throws when storage is blocked, and keeps nothing at the panel's origin", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
    expect(() => noteBootFailure(BOOT_CODES.bootError, NOW, blocked)).not.toThrow();
    expect(readBootLog(NOW, blocked)).toEqual([]);
    vi.stubGlobal("location", { origin: "https://emberdeck.local", hostname: "emberdeck.local" });
    noteBootFailure(BOOT_CODES.bootError, NOW);
    expect(localStorage.getItem(BOOT_LOG_KEY)).toBeNull();
  });

  it("is cleared only once every frame went out", () => {
    noteBootFailure(BOOT_CODES.initTimeout, NOW - 5000);
    sendBootLog(() => false, NOW);
    expect(readBootLog(NOW)).toHaveLength(1);
    const sent: unknown[] = [];
    sendBootLog((frame) => { sent.push(frame); return true; }, NOW);
    expect(sent).toEqual([{ t: "diag", stage: "init", code: "E-INIT-TIMEOUT", ago: 5 }]);
    expect(localStorage.getItem(BOOT_LOG_KEY)).toBeNull();
  });

  it("reports a slow start only when the page did not start after all (E-BOOT-TIMEOUT, E-LOAD-TIMEOUT)", () => {
    vi.setSystemTime(NOW);
    const pageStart = NOW - 40_000;
    noteBootFailure(BOOT_CODES.loadTimeout, NOW - 3_600_000); // an earlier page load that never got through
    noteBootFailure(BOOT_CODES.bootError, NOW - 30_000); // a real failure of this load
    noteBootFailure(BOOT_CODES.bootTimeout, NOW - 25_000); // this load: only slow so far
    noteBootFailure(BOOT_CODES.loadTimeout, NOW - 10_000);
    // Signed in before the interface is there: this load's "takes long" codes wait, the rest goes out.
    const sent: { code: string | null }[] = [];
    sendBootLog((frame) => { sent.push(frame); return true; }, NOW, undefined, pageStart);
    expect(sent.map((f) => f.code)).toEqual(["E-LOAD-TIMEOUT", "E-BOOT-ERROR"]);
    expect(readBootLog(NOW).map((e) => e.code)).toEqual(["E-BOOT-TIMEOUT", "E-LOAD-TIMEOUT"]);
    // The page started after all: they were no failure and are gone, never reported.
    forgetSlowStart(pageStart);
    expect(localStorage.getItem(BOOT_LOG_KEY)).toBeNull();

    // A load that never starts keeps them; the next load (a later start) sends them.
    noteBootFailure(BOOT_CODES.loadTimeout, NOW - 10_000);
    forgetSlowStart(NOW);
    expect(readBootLog(NOW)).toHaveLength(1);
    sent.length = 0;
    sendBootLog((frame) => { sent.push(frame); return true; }, NOW, undefined, NOW);
    expect(sent.map((f) => f.code)).toEqual(["E-LOAD-TIMEOUT"]);
    expect(localStorage.getItem(BOOT_LOG_KEY)).toBeNull();
  });

  it("opens the diagnosis view with #diag and a reload", () => {
    const where = { hash: "", reload: vi.fn() };
    openDiagnosis(where);
    expect(where.hash).toBe("diag");
    expect(where.reload).toHaveBeenCalledTimes(1);
  });
});

describe("reports to the PC", () => {
  it("sends the kept failures right after sign-in, clears them, and ready once per page load", async () => {
    noteBootFailure(BOOT_CODES.loadFailed, NOW - 60_000);
    noteBootFailure(BOOT_CODES.initTimeout, NOW - 20_000);
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const link = createSocketLink(options);
    // Not open yet: nothing goes, nothing is lost.
    link.reportReady?.();
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    expect(last().sent.some((f) => f.t === "diag")).toBe(false);
    last().serverSend(READY);
    const diag = () => last().sent.filter((f) => f.t === "diag");
    expect(diag()).toEqual([
      { t: "diag", stage: "load", code: "E-LOAD-FAILED", ago: 60 },
      { t: "diag", stage: "init", code: "E-INIT-TIMEOUT", ago: 20 },
    ]);
    // Control frames without MAC, after the sign-in (auth came first).
    const order = last().sent.map((f) => f.t);
    expect(order.indexOf("auth")).toBeLessThan(order.indexOf("diag"));
    expect(diag().every((f) => !("mac" in f) && !("device" in f))).toBe(true);
    expect(localStorage.getItem(BOOT_LOG_KEY)).toBeNull();
    link.reportReady?.();
    link.reportReady?.();
    expect(diag().filter((f) => f.stage === "ready")).toEqual([{ t: "diag", stage: "ready", code: null }]);
    // A new session sends nothing again.
    last().serverClose(1006);
    vi.advanceTimersByTime(1000);
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend(READY);
    link.reportReady?.();
    expect(last().sent.filter((f) => f.t === "diag")).toEqual([]);
  });
});

describe("refused pairing", () => {
  it("says why, from the close code and whether the comparison code was shown", () => {
    expect(pairReasonOf(4409, false)).toBe("closed");
    expect(pairReasonOf(4409, true)).toBe("declined");
    expect(pairReasonOf(4429, false)).toBe("locked");
    expect(pairReasonOf(4401, false)).toBe("wrong");
    expect(pairReasonOf(undefined, false)).toBe("wrong");
  });

  it("stops after a pairing locked for too many tries instead of trying the same secret again", async () => {
    const link = createSocketLink(options);
    link.pair(vector.secretS, "Testgerät");
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverClose(4429);
    expect(link.get()).toMatchObject({ state: "unpaired", problem: "refused", pairReason: "locked" });
    const sockets = FakeSocket.all.length;
    vi.advanceTimersByTime(30_000);
    expect(FakeSocket.all.length).toBe(sockets);
  });

  it("tells a declined pairing from a closed code", async () => {
    const link = createSocketLink(options);
    link.pair(vector.secretS, "Testgerät");
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverClose(4409);
    expect(link.get().pairReason).toBe("closed");

    link.pair(vector.secretS, "Testgerät");
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    const pair = last().sent.find((f) => f.t === "pair")!;
    const { compareCode, fromB64u } = await import("./protocol");
    last().serverSend({ t: "pairWait", compare: compareCode(fromB64u(vector.secretS), vector.nonceS, pair.nonceC as string) });
    last().serverClose(4409);
    expect(link.get()).toMatchObject({ problem: "refused", pairReason: "declined" });
  });
});
