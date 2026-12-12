// The interface knows the host's size limits: oversized messages and profiles are reported before anything is sent.
import { describe, expect, it } from "vitest";
import { defaultProfile } from "./profile";
import { hostJsonBytes, maxMessageLength, messageTooLarge, profileTooLarge } from "./sizeLimits";

const icon = (chars: number) => "data:image/png;base64," + "A+".repeat(chars / 2);

describe("size limits", () => {
  it("counts like the host's JSON writer (escaped +, quotes and non-ASCII take six bytes)", () => {
    expect(hostJsonBytes(JSON.stringify({ a: "b" }))).toBe(9);
    expect(hostJsonBytes(JSON.stringify("+"))).toBe(8);
    expect(hostJsonBytes(JSON.stringify("ü"))).toBe(8);
    expect(hostJsonBytes(JSON.stringify('"'))).toBe(8);
    expect(hostJsonBytes(JSON.stringify("a\nb"))).toBe(6);
  });
  it("refuses a profile with four icons near the old 500 KB limit before saving", () => {
    const p = defaultProfile();
    expect(profileTooLarge(p)).toBe(false);
    // Four icons of about 495 KB each (≈ 660,000 base64 characters): accepted by the profile check, refused by the host.
    p.shortcuts = [1, 2, 3, 4].map((n) => ({ id: `s${n}`, label: `S${n}`, type: "app" as const, target: "", icon: icon(660_000) }));
    expect(profileTooLarge(p)).toBe(true);
  });
  it("knows when a message is too large for the host", () => {
    expect(messageTooLarge({ id: "x", method: "profile.save", args: { text: "a".repeat(1000) } })).toBe(false);
    expect(messageTooLarge({ id: "x", method: "profile.save", args: { text: "a".repeat(maxMessageLength) } })).toBe(true);
  });
});
