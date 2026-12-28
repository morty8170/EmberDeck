// Pairing input of the phone page: the short code typed on an iPhone home-screen app (Crockford base32, the 10 bytes
// of the pairing secret) and the QR code's fragment, which is read once and removed from the address at once.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { b64u, fromB64u } from "./protocol";
import { codeCaret, decodeManualCode, formatManualCode, socketUrl, takePairSecret } from "./pairing";

const vector = JSON.parse(readFileSync(join(__dirname, "protocol-vector-v1.json"), "utf8")) as { manualCode: string; manualCodeBytes: string; secretS: string };

describe("manual code", () => {
  it("decodes the code of protocol vector v1 to its 10 bytes", () => {
    const bytes = decodeManualCode(vector.manualCode);
    expect(bytes && b64u(bytes)).toBe(vector.manualCodeBytes);
    expect(bytes?.length).toBe(10);
  });

  it("forgives lower case, spaces, missing dashes and the look-alikes I, L and O", () => {
    const plain = vector.manualCode.replace(/-/g, "");
    expect(b64u(decodeManualCode(plain.toLowerCase())!)).toBe(vector.manualCodeBytes);
    expect(b64u(decodeManualCode(` ${vector.manualCode.slice(0, 9)} ${vector.manualCode.slice(9)} `)!)).toBe(vector.manualCodeBytes);
    // 0 and 1 typed as O and I/L.
    const zeros = decodeManualCode("OOOO-OOOO-OOOO-OOOO"), ones = decodeManualCode("ilIL-1111-1111-1111");
    expect(zeros && [...zeros]).toEqual(new Array(10).fill(0));
    expect(ones && b64u(ones)).toBe(b64u(decodeManualCode("1111-1111-1111-1111")!));
  });

  it("refuses codes of the wrong length or with letters Crockford leaves out", () => {
    expect(decodeManualCode("")).toBeNull();
    expect(decodeManualCode(vector.manualCode.slice(0, -1))).toBeNull();
    expect(decodeManualCode(`${vector.manualCode}0`)).toBeNull();
    expect(decodeManualCode("UUUU-0000-0000-0000")).toBeNull();
    expect(decodeManualCode("60RK-4CSM-6MV3-EE1*")).toBeNull();
  });

  it("formats what is typed in groups of four", () => {
    expect(formatManualCode("60rk4csm6m")).toBe("60RK-4CSM-6M");
    expect(formatManualCode("60RK-4CSM-6MV3-EE1S-XX")).toBe("60RK-4CSM-6MV3-EE1S");
  });
});

describe("the cursor in the code", () => {
  it("stays behind the character that was typed or before the one that was removed, whatever dashes come and go", () => {
    const code = "60RK-4CSM-6MV3-EE1S";
    // After n characters: at the end of a group before its dash.
    expect([0, 1, 4, 5, 8, 9, 16].map((n) => codeCaret(code, n))).toEqual([0, 1, 4, 6, 9, 11, 19]);
    expect(codeCaret("60R", 3)).toBe(3);
    expect(codeCaret("60R", 9)).toBe(3);
  });
});

describe("QR code fragment", () => {
  const page = (hash: string) => {
    const replaceState = vi.fn();
    return { location: { hash, pathname: "/remote.html", search: "" }, history: { replaceState }, replaceState };
  };

  it("pair fragment is removed from the url", () => {
    const p = page(`#pair=${vector.secretS}`);
    expect(takePairSecret(p)).toBe(vector.secretS);
    expect(fromB64u(vector.secretS)).toHaveLength(16);
    expect(p.replaceState).toHaveBeenCalledWith(null, "", "/remote.html");
  });

  it("removes a broken pair fragment as well, without using it", () => {
    for (const hash of ["#pair=", "#pair=abc", "#pair=!!!!", `#pair=${vector.secretS}&x=1`]) {
      const p = page(hash);
      expect(takePairSecret(p)).toBeNull();
      expect(p.replaceState).toHaveBeenCalledTimes(1);
    }
  });

  it("leaves other addresses alone", () => {
    const p = page("");
    expect(takePairSecret(p)).toBeNull();
    expect(p.replaceState).not.toHaveBeenCalled();
  });

  it("builds the socket address from the page's own host", () => {
    expect(socketUrl({ protocol: "http:", host: "192.0.2.10:47823" })).toBe("ws://192.0.2.10:47823/ws");
    expect(socketUrl({ protocol: "https:", host: "192.0.2.10:47823" })).toBe("wss://192.0.2.10:47823/ws");
  });
});
