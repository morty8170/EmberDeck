import {afterEach,describe,it,expect} from "vitest";
import {rate} from "./network";
import {setLanguage} from "./i18n";
// Rates arrive in bytes per second; the widget shows Mbit/s like the internet contract does.
const mbit=(value:number)=>value*1_000_000/8;
afterEach(()=>setLanguage("de"));
describe("network rate",()=>{
  it("always uses Mbit/s with readable precision",()=>{
    expect(rate(mbit(250))).toBe("250");
    expect(rate(mbit(42.36))).toBe("42");
    expect(rate(mbit(3.46))).toBe("3,5");
    expect(rate(mbit(0.04))).toBe("0,04");
    expect(rate(mbit(0.004))).toBe("< 0,01");
    expect(rate(0)).toBe("0");
    expect(rate(null)).toBe("—");
  });
  it("uses the English decimal point in English, also for the smallest rates",()=>{
    setLanguage("en");
    expect(rate(mbit(3.46))).toBe("3.5");
    expect(rate(mbit(0.004))).toBe("< 0.01");
  });
});
