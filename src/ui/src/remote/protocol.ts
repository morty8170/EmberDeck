// Remote display protocol v1 (client side). Every proof is HMAC-SHA256 over its parts joined with a single LF and
// UTF-8 encoded; keys and proofs travel as base64url without padding. The host side is RemoteAuth/RemotePairing; the
// shared vector (protocol-vector-v1.json) pins both.
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";

export const PROTOCOL_VERSION = 1;

/** Close codes of the host (see the protocol). */
export const CloseCode = {
  Paired: 4000,
  BadAuth: 4401,
  Revoked: 4403,
  NoAuthInTime: 4408,
  PairingClosed: 4409,
  TooManyTries: 4429,
  HostStopping: 4503,
  TooBig: 1009,
} as const;

const enc = new TextEncoder();

export function b64u(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64u(text: string): Uint8Array {
  const std = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(std + "=".repeat((4 - (std.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function hmacParts(key: Uint8Array, ...parts: (string | number)[]): Uint8Array {
  return hmac(sha256, key, enc.encode(parts.join("\n")));
}

export const pairProof = (S: Uint8Array, nonceS: string, nonceC: string, name: string) => b64u(hmacParts(S, "pair", nonceS, nonceC, name));
export const deviceKey = (S: Uint8Array, nonceS: string, nonceC: string) => hmacParts(S, "key", nonceS, nonceC);
export const authMac = (K: Uint8Array, nonceS: string, nonceC: string) => b64u(hmacParts(K, "auth", nonceS, nonceC));
/** The host's answer to the sign-in (its ready frame's `mac`): only a host that holds the device's key can give it, so a
 * program that took the cable's port, or anything else that answers, cannot pass for the PC (integration I1, B13). */
export const readyMac = (K: Uint8Array, nonceS: string, nonceC: string) => b64u(hmacParts(K, "ready", nonceS, nonceC));

/** Whether a MAC the host sent (`given`, any JSON value) is the expected one: base64url texts compared in a time that does
 * not depend on where they differ (only a different length ends early; the length of a MAC is no secret). Anything that
 * is not a text, and no expected MAC, is no match. */
export function sameMac(given: unknown, expected: string | null | undefined): boolean {
  if (typeof given !== "string" || typeof expected !== "string" || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
export const sessionKey = (K: Uint8Array, nonceS: string, nonceC: string) => hmacParts(K, "sess", nonceS, nonceC);
export const commandMac = (Ks: Uint8Array, seq: number, method: string, a: string) => b64u(hmacParts(Ks, seq, method, a));
/** The key of one upload (photos and files for the PC, remote/send): Hmac(Ks, "upload", its id). */
export const uploadKey = (Ks: Uint8Array, upload: string) => hmacParts(Ks, "upload", upload);
/** A signed-in session as the rest of the page may use it: all it gives away of its key are the keys of uploads. The same
 * object as long as the session lives, so comparing two tells whether it is still the same one. */
export interface LinkSession { uploadKey(upload: string): Uint8Array }
/** What the transport keeps of it. `end`: the session is over and its key is wiped, whoever still holds `link`. From then on that
 * gives out random keys that fit nothing: one made of the wiped key would be known to everybody, and with it somebody else could
 * say "saved". */
export interface KeptSession { link: LinkSession; end(): void }
export function linkSession(Ks: Uint8Array): KeptSession {
  let over = false;
  return { link: { uploadKey: (upload) => (over ? randomBytes(32) : uploadKey(Ks, upload)) }, end() { over = true; Ks.fill(0); } };
}
/** The host's close frame on the HTTP stream, signed with the session key (RemoteServer.Http.cs CloseMac): only such a
 * close may let the device forget its key (integration review M-1). */
export const closeMac = (Ks: Uint8Array, code: number) => b64u(hmacParts(Ks, "close", code));

/** The remote access's address as the PC's signed-in session names it ({"t":"vpn"}, RemoteServer.VpnFrame): only a frame
 * with this MAC over both addresses (null as "") counts, so nothing on the network can point the device elsewhere. */
export const vpnMac = (Ks: Uint8Array, origin: string | null, named: string | null) => b64u(hmacParts(Ks, "vpn", origin ?? "", named ?? ""));
/** The handover token of a nonce (RemoteHandover.Token): Hmac(K, "handover", nonce) with the key this page signed in with. */
export const handoverToken = (K: Uint8Array, nonce: string) => hmacParts(K, "handover", nonce);
/** The proof a page on the VPN address sends with its handover (RemoteHandover.Redeem). */
export const redeemProof = (token: Uint8Array, nonceS: string, nonceC: string) => b64u(hmacParts(token, "redeem", nonceS, nonceC));
/** The device's VPN key out of the PC's {"t":"handedOver"} answer: `key` XOR Hmac(t,"wrap",nonceS,nonceC), checked with
 * its `mac` = Hmac(VpnKey,"handedOver",nonceS,nonceC). Null for anything else. */
export function unwrapHandover(token: Uint8Array, nonceS: string, nonceC: string, wrapped: unknown, mac: unknown): Uint8Array | null {
  if (typeof wrapped !== "string") return null;
  let bytes: Uint8Array;
  try { bytes = fromB64u(wrapped); } catch { return null; }
  if (bytes.length !== 32) return null;
  const wrap = hmacParts(token, "wrap", nonceS, nonceC);
  const key = bytes.map((b, i) => b ^ wrap[i]);
  return sameMac(mac, b64u(hmacParts(key, "handedOver", nonceS, nonceC))) ? key : null;
}

/** The six digits both screens show while pairing: first 4 bytes of Hmac(S,"cmp",nonceS,nonceC), big-endian, mod 10^6. */
export function compareCode(S: Uint8Array, nonceS: string, nonceC: string): string {
  const m = hmacParts(S, "cmp", nonceS, nonceC);
  const n = ((m[0] << 24) | (m[1] << 16) | (m[2] << 8) | m[3]) >>> 0;
  return String(n % 1_000_000).padStart(6, "0");
}

export function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}
