// Protocol v1 against the fixed vector shared with the host tests (RemoteAuthTests: Protocol_vector_v1). The vector
// pins which parts are signed and how; a change here must change the host in the same commit.
import { describe, expect, it } from "vitest";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import vector from "./protocol-vector-v1.json";
import { authMac, b64u, closeMac, commandMac, compareCode, deviceKey, fromB64u, handoverToken, hmacParts, pairProof, readyMac, redeemProof, sameMac, sessionKey,
  unwrapHandover, vpnMac } from "./protocol";

const S = fromB64u(vector.secretS);

describe("protocol vector v1", () => {
  it("hmac matches rfc4231 case 2", () => {
    const enc = new TextEncoder();
    const mac = hmac(sha256, enc.encode(vector.rfc4231Case2.key), enc.encode(vector.rfc4231Case2.data));
    expect(Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("")).toBe(vector.rfc4231Case2.hmacHex);
  });

  it("joins the parts with one LF", () => {
    const enc = new TextEncoder();
    const expected = hmac(sha256, S, enc.encode("a\nb\n1"));
    expect(b64u(hmacParts(S, "a", "b", 1))).toBe(b64u(expected));
  });

  it("pair proof, device key and compare code match", () => {
    expect(pairProof(S, vector.nonceS, vector.nonceC, vector.name)).toBe(vector.pairProof);
    expect(b64u(deviceKey(S, vector.nonceS, vector.nonceC))).toBe(vector.deviceKey);
    expect(compareCode(S, vector.nonceS, vector.nonceC)).toBe(vector.compareCode);
  });

  it("mac matches protocol vector v1", () => {
    const K = fromB64u(vector.deviceKey);
    expect(authMac(K, vector.nonceS, vector.nonceC)).toBe(vector.authMac);
    // The host's ready frame answers the sign-in with Hmac(K, "ready", nonceS, nonceC) (integration B13).
    expect(readyMac(K, vector.nonceS, vector.nonceC)).toBe(vector.readyMac);
    const Ks = sessionKey(K, vector.nonceS, vector.nonceC);
    expect(b64u(Ks)).toBe(vector.sessionKey);
    expect(commandMac(Ks, vector.seq, vector.method, vector.args)).toBe(vector.commandMac);
  });

  it("the remote access's vpn frame and handover match protocol vector v1 (RemoteHandoverTests)", () => {
    const K = fromB64u(vector.deviceKey);
    const Ks = fromB64u(vector.sessionKey);
    expect(vpnMac(Ks, vector.vpnOrigin, null)).toBe(vector.vpnFrameMac);
    expect(vpnMac(Ks, null, null)).not.toBe(vpnMac(Ks, vector.vpnOrigin, null));
    const token = handoverToken(K, vector.handoverNonce);
    expect(b64u(token)).toBe(vector.handoverToken);
    expect(redeemProof(token, vector.nonceS, vector.nonceC)).toBe(vector.handoverProof);
    const unwrapped = unwrapHandover(token, vector.nonceS, vector.nonceC, vector.handedOverKey, vector.handedOverMac);
    expect(unwrapped && b64u(unwrapped)).toBe(vector.vpnKey);
    // Another token, another connection or a wrong MAC unwrap nothing.
    expect(unwrapHandover(handoverToken(K, vector.nonceS), vector.nonceS, vector.nonceC, vector.handedOverKey, vector.handedOverMac)).toBeNull();
    expect(unwrapHandover(token, vector.nonceC, vector.nonceS, vector.handedOverKey, vector.handedOverMac)).toBeNull();
    expect(unwrapHandover(token, vector.nonceS, vector.nonceC, vector.handedOverKey, vector.handoverProof)).toBeNull();
    expect(unwrapHandover(token, vector.nonceS, vector.nonceC, 5, vector.handedOverMac)).toBeNull();
  });

  it("base64url round-trips without padding", () => {
    for (const n of [0, 1, 2, 3, 16, 33]) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + 250) & 255);
      const text = b64u(bytes);
      expect(text).not.toMatch(/[+/=]/);
      expect(Array.from(fromB64u(text))).toEqual(Array.from(bytes));
    }
  });

  it("signs the HTTP stream's close with the session key and the code (review M-1)", () => {
    const Ks = sessionKey(fromB64u(vector.deviceKey), vector.nonceS, vector.nonceC);
    expect(closeMac(Ks, 4403)).toBe(b64u(hmacParts(Ks, "close", "4403")));
    expect(closeMac(Ks, 4403)).not.toBe(closeMac(Ks, 4401));
  });

  it("compares MACs whole, never as anything but two texts of one length (review M-2)", () => {
    const mac = readyMac(fromB64u(vector.deviceKey), vector.nonceS, vector.nonceC);
    expect(sameMac(mac, vector.readyMac)).toBe(true);
    // One character off at the start, in the middle or at the end; another length; not a text; nothing expected.
    for (const at of [0, 21, 42]) expect(sameMac(mac.slice(0, at) + (mac[at] === "A" ? "B" : "A") + mac.slice(at + 1), mac)).toBe(false);
    expect(sameMac(mac + "A", mac)).toBe(false);
    expect(sameMac(mac.slice(1), mac)).toBe(false);
    for (const given of [undefined, null, 5, [mac], { mac }]) expect(sameMac(given, mac)).toBe(false);
    expect(sameMac(mac, null)).toBe(false);
    expect(sameMac("", "")).toBe(true);
  });
});
